import type { InvitePreview } from '@fan/contracts'
import type { Sql } from '../../db.ts'

const invitationSource = `JOIN plan_invite_tags t ON t.plan_id=p.id AND t.tag=$2
    JOIN plan_members source ON source.plan_id=t.plan_id AND source.user_id=t.user_id
    AND source.response='accepted'
    WHERE p.invite_id=$1 AND p.outcome IS NULL`

export async function shareTags(sql: Sql, id: string, user: string) {
    // A separate SELECT sees tags created by a concurrent first share after it commits.
    await sql.query(
        `INSERT INTO plan_invite_tags(plan_id,user_id,method) VALUES ($1,$2,'link'),($1,$2,'qr')
         ON CONFLICT (plan_id,user_id,method) DO NOTHING`,
        [id, user],
    )
    const { rows } = await sql.query(
        `SELECT p.invite_id,l.tag AS link_tag,q.tag AS qr_tag
         FROM plans p
         JOIN plan_invite_tags l ON l.plan_id=p.id AND l.user_id=$2 AND l.method='link'
         JOIN plan_invite_tags q ON q.plan_id=p.id AND q.user_id=$2 AND q.method='qr'
         WHERE p.id=$1`,
        [id, user],
    )
    const row = rows[0]!
    return { id: String(row.invite_id), linkTag: String(row.link_tag), qrTag: String(row.qr_tag) }
}

export async function resetLink(sql: Sql, id: string) {
    await sql.query('UPDATE plans SET invite_id=gen_random_uuid() WHERE id=$1', [id])
}

export async function preview(sql: Sql, token: [string, string]) {
    // Project only public fields, independently of any viewer's membership.
    const { rows } = await sql.query(
        `SELECT p.title, p.status, p.meal_at AS "mealAt", p.meeting_at AS "meetingAt", p.time_zone AS "timeZone",
             CASE WHEN p.meeting_place IS NOT NULL THEN json_build_object(
                 'placeName',p.meeting_place->>'placeName','address',p.meeting_place->>'address'
             ) END AS "meetingPlace",
             CASE WHEN o.id IS NOT NULL THEN json_build_object(
                 'placeName', o.place_name, 'address', o.address
             ) END AS "mealPlace",
             (SELECT count(*)::int FROM plan_members m
              WHERE m.plan_id=p.id AND m.response='accepted') AS "participantCount"
         FROM plans p
         LEFT JOIN plan_options o ON o.plan_id=p.id AND o.id=p.selected_option_id
         ${invitationSource}`,
        token,
    )
    return rows[0] as unknown as InvitePreview | undefined
}

export async function lockInvitation(sql: Sql, token: [string, string]) {
    const { rows } = await sql.query(
        `SELECT p.id,p.version,source.user_id AS inviter,t.method
         FROM plans p ${invitationSource} FOR UPDATE OF p`,
        token,
    )
    const row = rows[0]
    if (!row) return
    return {
        id: String(row.id),
        version: Number(row.version),
        inviter: String(row.inviter),
        method: row.method as 'link' | 'qr',
    }
}
