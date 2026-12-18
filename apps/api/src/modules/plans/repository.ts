import type {
    PlanPhoto,
    CreatePlan,
    Place,
    PlanDetail,
    PlanSummary,
    PlanAction,
} from '@fan/contracts'
import type { Sql } from '../../db.ts'
import { avatarUrl, optionalAvatar } from '../../shared/optional-avatar.ts'

const columns = `id,title,status,version,meal_at AS "mealAt",meeting_at AS "meetingAt",
    meeting_place AS "meetingPlace",time_zone AS "timeZone",selected_option_id AS "selectedOptionId",outcome,
    CASE WHEN meeting_place IS NOT NULL THEN meeting_place_id ELSE selected_option_id END AS "travelDestinationId",
    (SELECT json_strip_nulls(json_build_object(
        'placeName',o.place_name,'address',o.address,
        'reference',CASE WHEN o.place_provider IS NOT NULL THEN json_build_object('provider',o.place_provider,'id',o.external_id) END,
        'coordinates',CASE WHEN o.longitude IS NOT NULL THEN json_build_object('longitude',o.longitude,'latitude',o.latitude) END
    )) FROM plan_options o WHERE o.plan_id=p.id AND o.id=p.selected_option_id) AS "mealPlace"`
const visible =
    "(owner_id=$1 OR EXISTS (SELECT FROM plan_members WHERE plan_id=p.id AND user_id=$1 AND (response='accepted' OR (response='invited' AND p.status IN ('draft','discussing','confirmed')))))"

type MemberPlan = PlanSummary & Pick<PlanDetail, 'ownerId' | 'response'>

export async function findVisiblePlan(sql: Sql, user: string, id: string, lock: 'read' | 'write') {
    // Recheck membership on a fresh snapshot after waiting for a concurrent action.
    const locked = await sql.query(
        `SELECT id FROM plans p WHERE id=$2 AND ${visible} ${lock === 'write' ? 'FOR UPDATE' : 'FOR SHARE'}`,
        [user, id],
    )
    if (!locked.rows.length) return
    const { rows } = await sql.query(
        `SELECT ${columns},owner_id AS "ownerId",
        (SELECT response FROM plan_members WHERE plan_id=p.id AND user_id=$1) AS response
        FROM plans p WHERE id=$2 AND ${visible}`,
        [user, id],
    )
    return rows[0] as unknown as MemberPlan | undefined
}

export async function insertPlan(sql: Sql, user: string, input: CreatePlan) {
    const { rows } = await sql.query(
        `INSERT INTO plans AS p(owner_id,title,time_zone,meal_at,meeting_at,meeting_place) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${columns}`,
        [
            user,
            input.title,
            input.timeZone ?? 'Asia/Shanghai',
            input.mealAt ?? null,
            input.meetingAt ?? null,
            input.meetingPlace ? JSON.stringify(input.meetingPlace) : null,
        ],
    )
    const id = String(rows[0]!.id)
    await sql.query(
        "INSERT INTO plan_members(plan_id,user_id,response,invited_at,responded_at) VALUES ($1,$2,'accepted',now(),now())",
        [id, user],
    )
    return rows[0] as unknown as PlanSummary
}

export async function selectInitialOption(sql: Sql, id: string, selected: string) {
    const updated = await sql.query(
        `UPDATE plans AS p SET status=CASE WHEN meal_at IS NULL THEN 'draft' ELSE 'confirmed' END,selected_option_id=$2 WHERE id=$1 RETURNING ${columns}`,
        [id, selected],
    )
    return updated.rows[0] as unknown as PlanSummary
}

export async function addOption(sql: Sql, id: string, user: string, option: Place) {
    const ref = option.reference
    const { rows } = await sql.query(
        `INSERT INTO plan_options(plan_id,proposed_by,place_name,address,place_provider,external_id,longitude,latitude)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (plan_id,place_provider,external_id) WHERE external_id IS NOT NULL
        DO NOTHING RETURNING id`,
        [
            id,
            user,
            option.placeName,
            option.address ?? null,
            ref?.provider ?? null,
            ref?.id ?? null,
            option.coordinates?.longitude ?? null,
            option.coordinates?.latitude ?? null,
        ],
    )
    if (rows.length) return String(rows[0]!.id)
    // Keep the first proposal, including its snapshot, votes and destination ID.
    const existing = await sql.query(
        'SELECT id FROM plan_options WHERE plan_id=$1 AND place_provider=$2 AND external_id=$3',
        [id, ref!.provider, ref!.id],
    )
    return String(existing.rows[0]!.id)
}

export async function insertInvitees(sql: Sql, id: string, inviter: string, invitees: string[]) {
    const { rows } = await sql.query(
        `INSERT INTO plan_members(plan_id,user_id,inviter_id,invite_method)
        SELECT $1,friend_id,user_id,'friend' FROM friendships
        WHERE user_id=$3 AND friend_id=ANY($2::uuid[]) ON CONFLICT DO NOTHING RETURNING user_id`,
        [id, invitees, inviter],
    )
    return rows.length
}

const participantsColumn = `,
    CASE WHEN m.response='accepted' THEN (
        SELECT json_agg(json_build_array(u.display_name,u.avatar_path,u.avatar_url) ORDER BY a.responded_at, u.id)
        FROM plan_members a JOIN users u ON u.id=a.user_id
        WHERE a.plan_id=p.id AND a.response='accepted'
    ) END AS participants`

type ListedPlan = PlanSummary & { owned: boolean; pending: boolean }

export async function listPlans(sql: Sql, user: string, includeParticipants: boolean) {
    const { rows } = await sql.query(
        `SELECT ${columns}, p.owner_id=$1 AS owned, m.response='invited' AS pending
            ${includeParticipants ? participantsColumn : ''}
         FROM plan_members m JOIN plans p ON p.id=m.plan_id
         WHERE m.user_id=$1 AND (
            (m.response='invited' AND p.outcome IS NULL)
            OR (m.response='accepted' AND (
                p.owner_id=$1 OR p.outcome IS DISTINCT FROM 'cancelled'
                OR EXISTS (SELECT FROM plan_photos WHERE plan_id=p.id AND has_previews)
            ))
         )
         ORDER BY p.updated_at DESC,p.id`,
        [user],
    )
    return rows.map((row) => {
        if (Array.isArray(row.participants)) {
            const people = row.participants as [string, string | null, string | null][]
            row.participants = people.map(([name]) => name)
            const avatars = people.map(([, path, url]) => avatarUrl(path, url) ?? null)
            if (avatars.some(Boolean)) row.participantAvatarUrls = avatars
        }
        return row as unknown as ListedPlan
    })
}

export async function optionsFor(sql: Sql, id: string, user: string) {
    const { rows } = await sql.query(
        `SELECT id,proposed_by AS "proposedBy",place_name AS "placeName",address,
            CASE WHEN place_provider IS NOT NULL THEN json_build_object('provider',place_provider,'id',external_id) END AS reference,
            CASE WHEN longitude IS NOT NULL THEN json_build_object('longitude',longitude,'latitude',latitude) END AS coordinates,
            (SELECT count(*)::int FROM votes WHERE plan_id=$1 AND option_id=o.id) AS votes,
            EXISTS(SELECT FROM votes WHERE plan_id=$1 AND option_id=o.id AND user_id=$2) AS supported
            FROM plan_options o WHERE plan_id=$1 ORDER BY id`,
        [id, user],
    )
    return rows
}

export async function membersFor(sql: Sql, id: string) {
    const { rows } = await sql.query(
        `SELECT m.user_id AS "userId",m.response,m.inviter_id AS "inviterId",
                m.invite_method AS "inviteMethod",u.display_name AS "displayName",
                CASE WHEN m.response='accepted' THEN u.avatar_path END AS "avatarPath",
                CASE WHEN m.response='accepted' THEN u.avatar_url END AS "avatarUrl"
         FROM plan_members m JOIN users u ON u.id=m.user_id
         WHERE m.plan_id=$1`,
        [id],
    )
    return rows.map(optionalAvatar)
}

type PhotoRecord = Pick<PlanPhoto, 'id' | 'userId' | 'createdAt'>
type PhotoRow = PhotoRecord & { extension: string }

export async function photosFor(sql: Sql, id: string) {
    const { rows } = await sql.query(
        `SELECT id,extension,user_id AS "userId",created_at AS "createdAt"
         FROM plan_photos WHERE plan_id=$1 AND has_previews ORDER BY created_at DESC,id`,
        [id],
    )
    return rows as unknown as PhotoRow[]
}

export async function insertPhoto(
    sql: Sql,
    id: string,
    user: string,
    photoId: string,
    extension: string,
) {
    const { rows } = await sql.query(
        `INSERT INTO plan_photos(id,plan_id,user_id,extension,has_previews) VALUES ($1,$2,$3,$4,true)
         RETURNING id,user_id AS "userId",created_at AS "createdAt"`,
        [photoId, id, user, extension],
    )
    return rows[0] as unknown as PhotoRecord
}

export async function historyFor(sql: Sql, id: string) {
    const { rows } = await sql.query(
        'SELECT version,kind,actor_id AS "actorId",created_at AS "createdAt",payload FROM plan_events WHERE plan_id=$1 ORDER BY version',
        [id],
    )
    return rows
}

export async function optionExists(sql: Sql, id: string, optionId: string) {
    const option = await sql.query('SELECT id FROM plan_options WHERE plan_id=$1 AND id=$2', [
        id,
        optionId,
    ])
    return option.rows.length > 0
}

export async function respond(
    sql: Sql,
    id: string,
    user: string,
    response: 'accepted' | 'declined',
) {
    const { rows } = await sql.query(
        'UPDATE plan_members SET response=$3, responded_at=now() WHERE plan_id=$1 AND user_id=$2 RETURNING inviter_id',
        [id, user, response],
    )
    return String(rows[0]!.inviter_id)
}

export async function vote(sql: Sql, id: string, user: string, optionId: string, support: boolean) {
    await sql.query(
        support
            ? 'INSERT INTO votes(plan_id,option_id,user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING'
            : 'DELETE FROM votes WHERE plan_id=$1 AND option_id=$2 AND user_id=$3',
        [id, optionId, user],
    )
}

type PlanUpdate = Pick<
    PlanSummary,
    'status' | 'selectedOptionId' | 'mealAt' | 'meetingAt' | 'meetingPlace' | 'timeZone'
>

export async function updatePlan(sql: Sql, id: string, update: PlanUpdate) {
    const { status, selectedOptionId, mealAt, meetingAt, meetingPlace, timeZone } = update
    const { rows } = await sql.query(
        `UPDATE plans AS p SET status=$2,selected_option_id=$3,meal_at=$4,meeting_at=$5,
            meeting_place_id=CASE WHEN meeting_place IS DISTINCT FROM $6::jsonb THEN gen_random_uuid() ELSE meeting_place_id END,
            meeting_place=$6,time_zone=$7,version=version+1,updated_at=clock_timestamp(),
            outcome=CASE WHEN $2 IN ('completed','cancelled') THEN $2 ELSE outcome END WHERE id=$1 RETURNING ${columns}`,
        [
            id,
            status,
            selectedOptionId,
            mealAt,
            meetingAt,
            meetingPlace ? JSON.stringify(meetingPlace) : null,
            timeZone,
        ],
    )
    return rows[0] as unknown as PlanSummary
}

export async function acceptInvitation(
    sql: Sql,
    id: string,
    user: string,
    inviter: string,
    method: 'link' | 'qr',
) {
    const joined = await sql.query(
        `INSERT INTO plan_members(plan_id,user_id,response,responded_at,inviter_id,invite_method)
         SELECT $1,$2,'accepted',now(),$3,$4 WHERE $2::uuid<>$3::uuid
         ON CONFLICT(plan_id,user_id) DO UPDATE SET response='accepted',responded_at=now(),
             inviter_id=excluded.inviter_id,invite_method=excluded.invite_method
         WHERE plan_members.response<>'accepted' RETURNING user_id`,
        [id, user, inviter, method],
    )
    return joined.rows.length > 0
}

export async function advanceVersion(sql: Sql, id: string, next: number) {
    await sql.query('UPDATE plans SET version=$2,updated_at=clock_timestamp() WHERE id=$1', [
        id,
        next,
    ])
}

export async function appendEvent(
    sql: Sql,
    id: string,
    version: number,
    user: string,
    kind: PlanAction['kind'] | 'created' | 'joined',
    payload: unknown,
) {
    await sql.query(
        'INSERT INTO plan_events(plan_id,version,actor_id,kind,payload) VALUES ($1,$2,$3,$4,$5)',
        [id, version, user, kind, JSON.stringify(payload)],
    )
}

export async function clearTravelTimes(sql: Sql, id: string) {
    await sql.query('DELETE FROM plan_travel_times WHERE plan_id=$1', [id])
}
