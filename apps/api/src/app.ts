import {
    coordinates,
    queries,
    createEnvironment,
    EnvironmentUnavailable,
} from './environment/service.ts'
import { createWeatherCache } from '@fan/core'
import Fastify from 'fastify'
import QRCode from 'qrcode'
import type { InviteLink, InvitePreview } from '@fan/contracts'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { routeModes, transitions } from '@fan/contracts'
import type { Place, CreatePlan, MyPlans, PlanSummary, PlanStatus } from '@fan/contracts'
import { digest } from './db.ts'
import type { Database, Sql } from './db.ts'

const dateTime = z.iso.datetime({ offset: true })
const invitation = z.strictObject({
    token: z
        .string()
        .transform((value) => value.split('.'))
        .pipe(z.tuple([z.uuid(), z.uuid()])),
})
const invitationSource = `JOIN plan_members source ON source.plan_id=p.id
    AND source.response='accepted' AND $2 IN (source.link_tag,source.qr_tag)
    WHERE p.invite_id=$1 AND p.outcome IS NULL`
const place = z.strictObject({
    placeName: z.string().trim().min(1).max(160),
    address: z.string().max(300).optional(),
    reference: z
        .strictObject({
            provider: z.string().regex(/^[a-z0-9-]{1,64}$/),
            id: z.string().trim().min(1).max(100),
        })
        .optional(),
    coordinates: coordinates.optional(),
})
const timeZone = z
    .string()
    .max(80)
    .refine((zone) => {
        try {
            new Intl.DateTimeFormat('en', { timeZone: zone })
            return true
        } catch {
            return false
        }
    })
const createPlan = z
    .strictObject({
        title: z.string().trim().min(1).max(100),
        timeZone: timeZone.optional(),
        meetingAt: dateTime.optional(),
        meetingPlace: place.optional(),
        mealAt: dateTime.optional(),
        mealPlace: place.optional(),
        options: z.array(place).max(20).optional(),
        inviteeIds: z.array(z.uuid()).optional(),
    })
    .refine((input) => !input.mealPlace || !input.options?.length) satisfies z.ZodType<CreatePlan>

const version = z.int().positive()
const actionSchema = z.discriminatedUnion('kind', [
    z
        .strictObject({
            kind: z.literal('invite'),
            version,
            userId: z.uuid().optional(),
            inviteeIds: z.array(z.uuid()).min(1).optional(),
        })
        .refine((input) => Boolean(input.userId) !== Boolean(input.inviteeIds)),
    z.strictObject({
        kind: z.literal('respond'),
        version,
        response: z.enum(['accepted', 'declined']),
    }),
    z.strictObject({ kind: z.literal('vote'), version, optionId: z.uuid(), support: z.boolean() }),
    z.strictObject({
        kind: z.literal('transition'),
        version,
        status: z.enum(['discussing', 'completed', 'cancelled', 'archived']),
    }),
    z.strictObject({ kind: z.literal('propose'), version, places: z.array(place).min(1).max(20) }),
    z
        .strictObject({
            kind: z.literal('setSchedule'),
            version,
            timeZone: timeZone.optional(),
            mealAt: dateTime.optional(),
            mealPlace: place.optional(),
            optionId: z.uuid().optional(),
            meetingAt: dateTime.nullable().optional(),
            meetingPlace: place.nullable().optional(),
        })
        .refine((value) => !value.mealPlace || !value.optionId)
        .refine(
            (value) =>
                value.timeZone !== undefined ||
                value.mealAt !== undefined ||
                value.mealPlace !== undefined ||
                value.optionId !== undefined ||
                value.meetingAt !== undefined ||
                value.meetingPlace !== undefined,
        ),
    z
        .strictObject({
            kind: z.literal('confirm'),
            version,
            optionId: z.uuid().optional(),
            mealPlace: place.optional(),
        })
        .refine((input) => Boolean(input.optionId) !== Boolean(input.mealPlace)),
])
class Failure extends Error {
    statusCode: number
    constructor(status: number, message: string) {
        super(message)
        this.statusCode = status
    }
}
function validateSchedule(meetingAt: string | null | undefined, mealAt: string | null | undefined) {
    if (meetingAt && mealAt && new Date(meetingAt).getTime() > new Date(mealAt).getTime())
        throw new Failure(400, 'meeting_after_meal')
}
const columns = `id,title,status,version,meal_at AS "mealAt",meeting_at AS "meetingAt",
    meeting_place AS "meetingPlace",time_zone AS "timeZone",selected_option_id AS "selectedOptionId",outcome,
    (SELECT json_strip_nulls(json_build_object(
        'placeName',o.place_name,'address',o.address,
        'reference',CASE WHEN o.place_provider IS NOT NULL THEN json_build_object('provider',o.place_provider,'id',o.external_id) END,
        'coordinates',CASE WHEN o.longitude IS NOT NULL THEN json_build_object('longitude',o.longitude,'latitude',o.latitude) END
    )) FROM plan_options o WHERE o.plan_id=p.id AND o.id=p.selected_option_id) AS "mealPlace"`
const visible =
    "(owner_id=$1 OR EXISTS (SELECT FROM plan_members WHERE plan_id=p.id AND user_id=$1 AND (response='accepted' OR (response='invited' AND p.status IN ('draft','discussing','confirmed')))))"

async function planFor(sql: Sql, user: string, req: FastifyRequest, lock = false) {
    const { id } = z.object({ id: z.uuid() }).parse(req.params)
    // Recheck membership on a fresh snapshot after waiting for a concurrent action.
    const locked = await sql.query(
        `SELECT id FROM plans p WHERE id=$2 AND ${visible} ${lock ? 'FOR UPDATE' : 'FOR SHARE'}`,
        [user, id],
    )
    if (!locked.rows.length) throw new Failure(404, 'plan_not_found')
    const { rows } = await sql.query(
        `SELECT ${columns},owner_id AS "ownerId",
        (SELECT response FROM plan_members WHERE plan_id=p.id AND user_id=$1) AS response
        FROM plans p WHERE id=$2 AND ${visible}`,
        [user, id],
    )
    if (!rows.length) throw new Failure(404, 'plan_not_found')
    return rows[0] as unknown as PlanSummary & { ownerId: string; response: string }
}

async function travelPlan(sql: Sql, user: string, req: FastifyRequest) {
    const { optionId } = z.object({ optionId: z.uuid() }).parse(req.params)
    const plan = await planFor(sql, user, req)
    if (plan.response !== 'accepted') throw new Failure(403, 'accept_first')
    if (plan.outcome) throw new Failure(409, 'plan_ended')
    if (!plan.mealPlace || plan.selectedOptionId !== optionId)
        throw new Failure(409, 'destination_changed')
    return { id: plan.id, destination: plan.mealPlace.coordinates }
}

async function travelTimes(sql: Sql, id: string) {
    const { rows } = await sql.query(
        `SELECT t.user_id AS "userId", u.display_name AS "displayName", t.mode,
                t.duration_seconds AS "durationSeconds", t.updated_at AS "updatedAt"
         FROM plan_travel_times t JOIN users u ON u.id=t.user_id
         WHERE t.plan_id=$1 ORDER BY t.updated_at DESC, t.user_id`,
        [id],
    )
    return rows
}

async function addOption(sql: Sql, id: string, user: string, option: Place) {
    const ref = option.reference
    const { rows } = await sql.query(
        `INSERT INTO plan_options(plan_id,proposed_by,place_name,address,place_provider,external_id,longitude,latitude)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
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
    return String(rows[0]!.id)
}

async function invite(sql: Sql, id: string, inviter: string, invitees: string[], version: number) {
    if (!invitees.length) return
    const { rows } = await sql.query(
        `INSERT INTO plan_members(plan_id,user_id,inviter_id,invite_method)
        SELECT $1,friend_id,user_id,'friend' FROM friendships
        WHERE user_id=$3 AND friend_id=ANY($2::uuid[]) ON CONFLICT DO NOTHING RETURNING user_id`,
        [id, invitees, inviter],
    )
    if (rows.length !== invitees.length) throw new Failure(409, 'invite_unavailable')
    await sql.query(
        `INSERT INTO notifications(user_id,plan_id,event_version,kind,due_at)
        SELECT user_id,plan_id,$3,'invite',now() FROM plan_members WHERE plan_id=$1 AND user_id=ANY($2::uuid[])`,
        [id, invitees, version],
    )
}

async function schedule(sql: Sql, id: string, version: number, member?: string) {
    await sql.query(
        `INSERT INTO notifications(user_id,plan_id,event_version,kind,due_at)
        SELECT m.user_id,p.id,$2,'reminder',greatest(now(),(CASE WHEN p.meeting_at>now() THEN p.meeting_at ELSE p.meal_at END)-interval '1 hour')
        FROM plan_members m JOIN plans p ON m.plan_id=p.id
        WHERE p.id=$1 AND p.status='confirmed' AND p.meal_at>now() AND m.response='accepted'
        AND ($3::uuid IS NULL OR m.user_id=$3)`,
        [id, version, member ?? null],
    )
}

export function buildApp(
    db: Database,
    publicUrl = process.env.PUBLIC_URL ?? 'http://127.0.0.1:5173',
    environment = createEnvironment(),
) {
    const origin = z.url({ protocol: /^https?$/ }).parse(publicUrl)
    const app = Fastify()
    app.setErrorHandler((error: Error & { statusCode?: number }, _, reply) => {
        if (error instanceof EnvironmentUnavailable)
            return reply.code(503).send({ error: 'environment_unavailable' })
        if (error instanceof Failure)
            return reply.code(error.statusCode).send({ error: error.message })
        if (error instanceof z.ZodError || (error.statusCode && error.statusCode < 500))
            return reply.code(400).send({ error: 'invalid_request' })
        console.error(error.message)
        return reply.code(500).send({ error: 'internal_error' })
    })
    function authenticated<T>(
        req: FastifyRequest,
        handler: (sql: Sql, user: string) => Promise<T>,
    ) {
        const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1]
        if (!token) throw new Failure(401, 'unauthorized')
        return db.transaction(async (sql) => {
            const { rows } = await sql.query(
                'SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()',
                [digest(token)],
            )
            if (!rows.length) throw new Failure(401, 'unauthorized')
            return handler(sql, String(rows[0]!.user_id))
        })
    }
    // Release the authentication transaction before contacting an external provider.
    async function checkSession(req: FastifyRequest) {
        await authenticated(req, async () => undefined)
    }
    app.post('/v1/environment/map', { preHandler: checkSession }, async (req) => ({
        image: await environment.map(queries.map.parse(req.body)),
    }))
    app.post('/v1/environment/convert-gps', { preHandler: checkSession }, async (req) =>
        environment.convertGps(coordinates.parse(req.body)),
    )
    app.get('/v1/environment/cities', { preHandler: checkSession }, async () =>
        environment.cities(),
    )
    app.post('/v1/environment/city', { preHandler: checkSession }, async (req) =>
        environment.city(coordinates.parse(req.body)),
    )
    app.post('/v1/environment/places', { preHandler: checkSession }, async (req) =>
        environment.places(queries.places.parse(req.body)),
    )
    app.post('/v1/environment/routes', { preHandler: checkSession }, async (req) =>
        environment.routes(queries.routes.parse(req.body)),
    )
    const weather = createWeatherCache(environment.weather)
    app.post('/v1/environment/weather', { preHandler: checkSession }, async (req) => {
        const result = await weather(queries.weather.parse(req.body))
        if (!result) throw new Failure(404, 'forecast_unavailable')
        return { ...result.forecast, validForMs: Math.max(0, result.expiresAt - Date.now()) }
    })
    app.get('/health', async () => ({ ok: true }))
    app.get('/v1/me', async (req) =>
        authenticated(
            req,
            async (sql, user) =>
                (
                    await sql.query(
                        'SELECT id, display_name AS "displayName" FROM users WHERE id=$1',
                        [user],
                    )
                ).rows[0],
        ),
    )
    app.get('/v1/friends', async (req) =>
        authenticated(req, async (sql, user) => {
            const { rows } = await sql.query(
                `SELECT u.id, u.display_name AS "displayName"
                 FROM friendships f JOIN users u ON u.id=f.friend_id
                 WHERE f.user_id=$1 ORDER BY u.display_name,u.id`,
                [user],
            )
            return rows
        }),
    )
    app.post('/v1/friends', async (req) =>
        authenticated(req, async (sql, user) => {
            const { userId } = z.strictObject({ userId: z.uuid() }).parse(req.body)
            if (userId.toLowerCase() === user) throw new Failure(400, 'cannot_add_self')
            const { rows } = await sql.query(
                'SELECT id, display_name AS "displayName" FROM users WHERE id=$1',
                [userId],
            )
            if (!rows.length) throw new Failure(404, 'user_not_found')
            await sql.query(
                'INSERT INTO friendships(user_id,friend_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
                [user, userId],
            )
            return rows[0]
        }),
    )
    app.delete('/v1/friends/:userId', async (req, reply) =>
        authenticated(req, async (sql, user) => {
            const { userId } = z.object({ userId: z.uuid() }).parse(req.params)
            await sql.query('DELETE FROM friendships WHERE user_id=$1 AND friend_id=$2', [
                user,
                userId,
            ])
            reply.code(204)
            return null
        }),
    )
    app.get('/v1/plans/:id/invite-link', async (req, reply) => {
        reply.header('Cache-Control', 'no-store')
        const share = await authenticated(req, async (sql, user) => {
            const plan = await planFor(sql, user, req)
            if (plan.response !== 'accepted') throw new Failure(403, 'accept_first')
            if (plan.outcome) throw new Failure(409, 'plan_ended')
            const { rows } = await sql.query(
                `SELECT p.invite_id,m.link_tag,m.qr_tag
                FROM plans p JOIN plan_members m ON m.plan_id=p.id WHERE p.id=$1 AND m.user_id=$2`,
                [plan.id, user],
            )
            return rows[0]!
        })
        const id = String(share.invite_id)
        const link = (tag: unknown) => new URL('/invite#' + id + '.' + String(tag), origin).href
        return {
            id,
            url: link(share.link_tag),
            qrCode: await QRCode.toDataURL(link(share.qr_tag), { width: 384 }),
        } satisfies InviteLink
    })
    app.delete('/v1/plans/:id/invite-link', async (req, reply) =>
        authenticated(req, async (sql, user) => {
            const plan = await planFor(sql, user, req, true)
            if (plan.ownerId !== user) throw new Failure(403, 'owner_required')
            if (plan.outcome) throw new Failure(409, 'plan_ended')
            await sql.query('UPDATE plans SET invite_id=gen_random_uuid() WHERE id=$1', [plan.id])
            reply.code(204)
            return null
        }),
    )
    app.post('/v1/invitations/preview', async (req, reply) => {
        reply.header('Cache-Control', 'no-store')
        const { token } = invitation.parse(req.body)
        return db.transaction(async (sql) => {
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
            if (!rows.length) throw new Failure(404, 'invite_unavailable')
            return rows[0] as unknown as InvitePreview
        })
    })
    app.post('/v1/invitations/join', async (req, reply) =>
        authenticated(req, async (sql, user) => {
            reply.header('Cache-Control', 'no-store')
            const { token } = invitation.parse(req.body)
            const { rows } = await sql.query(
                `SELECT p.id,p.version,source.user_id AS inviter,
                    CASE WHEN source.link_tag=$2 THEN 'link' ELSE 'qr' END AS method
                 FROM plans p ${invitationSource} FOR UPDATE OF p`,
                token,
            )
            const plan = rows[0]
            if (!plan) throw new Failure(404, 'invite_unavailable')
            const id = plan.id
            const joined = await sql.query(
                `INSERT INTO plan_members(plan_id,user_id,response,responded_at,inviter_id,invite_method)
                SELECT $1,$2,'accepted',now(),$3,$4 WHERE $2::uuid<>$3::uuid
                ON CONFLICT(plan_id,user_id) DO UPDATE SET response='accepted',responded_at=now(),
                    inviter_id=excluded.inviter_id,invite_method=excluded.invite_method
                WHERE plan_members.response<>'accepted' RETURNING user_id`,
                [id, user, plan.inviter, plan.method],
            )
            if (!joined.rows.length) return { id, version: plan.version }
            const next = Number(plan.version) + 1
            await sql.query(
                'UPDATE plans SET version=$2,updated_at=clock_timestamp() WHERE id=$1',
                [id, next],
            )
            await sql.query(
                `INSERT INTO plan_events(plan_id,version,actor_id,kind,payload)
                VALUES ($1,$2,$3,'joined', $4)`,
                [
                    id,
                    next,
                    user,
                    JSON.stringify({ inviterId: plan.inviter, inviteMethod: plan.method }),
                ],
            )
            await sql.query(
                "UPDATE notifications SET cancelled_at=now() WHERE plan_id=$1 AND user_id=$2 AND kind='invite' AND sent_at IS NULL AND cancelled_at IS NULL",
                [id, user],
            )
            await schedule(sql, String(id), next, user)
            return { id, version: next }
        }),
    )
    app.post('/v1/plans', async (req, reply) =>
        authenticated(req, async (sql, user) => {
            const input = createPlan.parse(req.body)
            validateSchedule(input.meetingAt, input.mealAt)
            if (input.mealPlace && input.mealAt && Date.parse(input.mealAt) <= Date.now())
                throw new Failure(409, 'option_expired')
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
            for (const option of input.options ?? []) await addOption(sql, id, user, option)
            if (input.mealPlace) {
                const selected = await addOption(sql, id, user, input.mealPlace)
                const updated = await sql.query(
                    `UPDATE plans AS p SET status=CASE WHEN meal_at IS NULL THEN 'draft' ELSE 'confirmed' END,selected_option_id=$2 WHERE id=$1 RETURNING ${columns}`,
                    [id, selected],
                )
                rows[0] = updated.rows[0]!
            }
            const invitees = input.inviteeIds ?? []
            await sql.query(
                "INSERT INTO plan_events(plan_id,version,actor_id,kind,payload) VALUES ($1,1,$2,'created',$3)",
                [id, user, JSON.stringify({ inviteeIds: invitees })],
            )
            await invite(sql, id, user, invitees, 1)
            if (input.mealPlace && input.mealAt) await schedule(sql, id, 1)
            reply.code(201)
            return rows[0]
        }),
    )
    app.get('/v1/me/plans', async (req) =>
        authenticated(req, async (sql, user) => {
            const { rows } = await sql.query(
                `SELECT ${columns}, p.owner_id=$1 AS owned, m.response='invited' AS pending
                ${
                    (req.query as { participants?: string }).participants === '1'
                        ? `,
                    CASE WHEN m.response='accepted' THEN (
                        SELECT json_agg(u.display_name ORDER BY a.responded_at, u.id)
                        FROM plan_members a JOIN users u ON u.id=a.user_id
                        WHERE a.plan_id=p.id AND a.response='accepted'
                    ) END AS participants`
                        : ''
                }
                 FROM plan_members m JOIN plans p ON p.id=m.plan_id
                 WHERE m.user_id=$1 AND (
                    (m.response='invited' AND p.outcome IS NULL)
                    OR (m.response='accepted' AND (p.owner_id=$1 OR p.outcome IS DISTINCT FROM 'cancelled'))
                 )
                 ORDER BY p.updated_at DESC,p.id`,
                [user],
            )
            const result: MyPlans = { created: [], pending: [], joined: [], past: [] }
            for (const row of rows) {
                const { owned, pending, ...plan } = row as unknown as PlanSummary & {
                    owned: boolean
                    pending: boolean
                }
                if (pending) {
                    result.pending.push(plan)
                    continue
                }
                if (owned) result.created.push(plan)
                if (plan.outcome === 'completed') result.past.push(plan)
                else if (!owned) result.joined.push(plan)
            }
            return result
        }),
    )
    app.get('/v1/plans/:id', async (req) =>
        authenticated(req, async (sql, user) => {
            const plan = await planFor(sql, user, req)
            const options = (
                await sql.query(
                    `SELECT id,proposed_by AS "proposedBy",place_name AS "placeName",address,
            CASE WHEN place_provider IS NOT NULL THEN json_build_object('provider',place_provider,'id',external_id) END AS reference,
            CASE WHEN longitude IS NOT NULL THEN json_build_object('longitude',longitude,'latitude',latitude) END AS coordinates,
            (SELECT count(*)::int FROM votes WHERE plan_id=$1 AND option_id=o.id) AS votes,
            EXISTS(SELECT FROM votes WHERE plan_id=$1 AND option_id=o.id AND user_id=$2) AS supported
            FROM plan_options o WHERE plan_id=$1 ORDER BY id`,
                    [plan.id, user],
                )
            ).rows
            if (plan.response === 'invited') return { ...plan, options }
            const members = (
                await sql.query(
                    'SELECT user_id AS "userId",response,inviter_id AS "inviterId",invite_method AS "inviteMethod" FROM plan_members WHERE plan_id=$1',
                    [plan.id],
                )
            ).rows
            const history = (
                await sql.query(
                    'SELECT version,kind,actor_id AS "actorId",created_at AS "createdAt",payload FROM plan_events WHERE plan_id=$1 ORDER BY version',
                    [plan.id],
                )
            ).rows
            return { ...plan, options, members, history }
        }),
    )
    const travelPath = '/v1/plans/:id/travel-times/:optionId'
    app.get(travelPath, async (req, reply) => {
        reply.header('Cache-Control', 'no-store')
        return authenticated(req, async (sql, user) => {
            const { id } = await travelPlan(sql, user, req)
            return travelTimes(sql, id)
        })
    })
    app.post(travelPath, async (req) => {
        const input = z
            .strictObject({
                mode: z.enum(routeModes),
                origin: coordinates,
                destination: coordinates.optional(),
            })
            .parse(req.body)
        const plan = await authenticated(req, (sql, user) => travelPlan(sql, user, req))
        const destination = plan.destination ?? input.destination
        if (!destination) throw new Failure(400, 'destination_required')

        // Do not hold a database lock during routing or write the origin to plan history.
        const routes = await environment.routes({
            origin: input.origin,
            destination,
            mode: input.mode,
        })
        const route = routes?.find(
            (item) => Number.isFinite(item.durationSeconds) && item.durationSeconds >= 0,
        )
        if (!route) throw new Failure(404, 'route_unavailable')
        return authenticated(req, async (sql, user) => {
            const { id } = await travelPlan(sql, user, req)
            await sql.query(
                `INSERT INTO plan_travel_times(plan_id,user_id,mode,duration_seconds)
                 VALUES ($1,$2,$3,$4)
                 ON CONFLICT (plan_id,user_id) DO UPDATE SET mode=excluded.mode,
                    duration_seconds=excluded.duration_seconds,updated_at=clock_timestamp()`,
                [id, user, input.mode, Math.ceil(route.durationSeconds)],
            )
            return travelTimes(sql, id)
        })
    })
    app.delete(travelPath, async (req) =>
        authenticated(req, async (sql, user) => {
            const { id } = await travelPlan(sql, user, req)
            await sql.query('DELETE FROM plan_travel_times WHERE plan_id=$1 AND user_id=$2', [
                id,
                user,
            ])
            return travelTimes(sql, id)
        }),
    )
    app.post('/v1/plans/:id/actions', async (req) =>
        authenticated(req, async (sql, user) => {
            const action = actionSchema.parse(req.body)
            const plan = await planFor(sql, user, req, true)
            const { id } = plan
            if (action.version !== plan.version) throw new Failure(409, 'stale_version')
            const owner = user === plan.ownerId
            const openingDiscussion = action.kind === 'transition' && action.status === 'discussing'
            if (openingDiscussion && plan.selectedOptionId)
                throw new Failure(409, 'place_already_set')
            if ((openingDiscussion || action.kind === 'invite') && plan.response !== 'accepted')
                throw new Failure(403, 'accept_first')
            if (
                !owner &&
                !openingDiscussion &&
                !['respond', 'vote', 'propose', 'invite'].includes(action.kind)
            )
                throw new Failure(403, 'owner_required')
            if (action.kind !== 'transition' && plan.outcome) throw new Failure(409, 'plan_ended')
            if (action.kind === 'vote' || action.kind === 'propose') {
                if (plan.response !== 'accepted') throw new Failure(403, 'accept_first')
                if (plan.status !== 'discussing') throw new Failure(409, 'discussion_closed')
            }
            let status: PlanStatus = plan.status
            let selected = plan.selectedOptionId
            let mealAt = plan.mealAt
            let meetingAt = plan.meetingAt
            let meetingPlace = plan.meetingPlace
            switch (action.kind) {
                case 'invite':
                    break
                case 'confirm':
                case 'setSchedule':
                    if (action.kind === 'setSchedule') {
                        if (action.mealAt !== undefined) {
                            if (Date.parse(action.mealAt) <= Date.now())
                                throw new Failure(409, 'time_expired')
                            mealAt = action.mealAt
                        }
                        if (action.meetingAt !== undefined) meetingAt = action.meetingAt
                        if (action.meetingPlace !== undefined) meetingPlace = action.meetingPlace
                        validateSchedule(meetingAt, mealAt)
                    }
                    if (action.optionId) {
                        const option = await sql.query(
                            'SELECT id FROM plan_options WHERE plan_id=$1 AND id=$2',
                            [id, action.optionId],
                        )
                        if (!option.rows.length) throw new Failure(400, 'invalid_option')
                        selected = action.optionId
                    } else if (action.mealPlace) {
                        selected = await addOption(sql, id, user, action.mealPlace)
                    }
                    if (
                        selected &&
                        !plan.selectedOptionId &&
                        mealAt &&
                        Date.parse(mealAt) <= Date.now()
                    )
                        throw new Failure(409, 'option_expired')
                    if (selected) status = mealAt ? 'confirmed' : 'draft'
                    break
                case 'propose':
                    for (const candidate of action.places) await addOption(sql, id, user, candidate)
                    break
                case 'respond':
                    if (plan.response !== 'invited') throw new Failure(409, 'already_responded')
                    await sql.query(
                        'UPDATE plan_members SET response=$3, responded_at=now() WHERE plan_id=$1 AND user_id=$2',
                        [id, user, action.response],
                    )
                    await sql.query(
                        "UPDATE notifications SET cancelled_at=now() WHERE plan_id=$1 AND user_id=$2 AND kind='invite' AND sent_at IS NULL",
                        [id, user],
                    )
                    break
                case 'vote':
                    if (
                        !(
                            await sql.query(
                                'SELECT id FROM plan_options WHERE plan_id=$1 AND id=$2',
                                [id, action.optionId],
                            )
                        ).rows.length
                    )
                        throw new Failure(400, 'invalid_option')
                    await sql.query(
                        action.support
                            ? 'INSERT INTO votes(plan_id,option_id,user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING'
                            : 'DELETE FROM votes WHERE plan_id=$1 AND option_id=$2 AND user_id=$3',
                        [id, action.optionId, user],
                    )
                    break
                case 'transition':
                    if (!(transitions[status] as readonly PlanStatus[]).includes(action.status))
                        throw new Failure(409, 'invalid_transition')
                    status = action.status
            }
            const { rows } = await sql.query(
                `UPDATE plans AS p SET status=$2,selected_option_id=$3,meal_at=$4,meeting_at=$5,meeting_place=$6,time_zone=$7,version=version+1,updated_at=clock_timestamp(),
            outcome=CASE WHEN $2 IN ('completed','cancelled') THEN $2 ELSE outcome END WHERE id=$1 RETURNING ${columns}`,
                [
                    id,
                    status,
                    selected,
                    mealAt,
                    meetingAt,
                    meetingPlace ? JSON.stringify(meetingPlace) : null,
                    action.kind === 'setSchedule'
                        ? (action.timeZone ?? plan.timeZone)
                        : plan.timeZone,
                ],
            )
            if (
                selected !== plan.selectedOptionId ||
                status === 'completed' ||
                status === 'cancelled'
            )
                await sql.query('DELETE FROM plan_travel_times WHERE plan_id=$1', [id])
            const next = plan.version + 1
            await sql.query(
                'INSERT INTO plan_events(plan_id,version,actor_id,kind,payload) VALUES ($1,$2,$3,$4,$5)',
                [id, next, user, action.kind, JSON.stringify(action)],
            )
            if (action.kind === 'invite')
                await invite(sql, id, user, action.inviteeIds ?? [action.userId!], next)
            const timeChanged =
                action.kind === 'setSchedule' &&
                (action.mealAt !== undefined || action.meetingAt !== undefined)
            if (timeChanged)
                await sql.query(
                    "UPDATE notifications SET cancelled_at=now() WHERE plan_id=$1 AND kind='reminder' AND sent_at IS NULL AND cancelled_at IS NULL",
                    [id],
                )
            if ((selected && !plan.selectedOptionId) || timeChanged)
                await schedule(sql, id, next)
            if (action.kind === 'respond' && action.response === 'accepted')
                await schedule(sql, id, next, user)
            if (status === 'completed' || status === 'cancelled')
                await sql.query(
                    'UPDATE notifications SET cancelled_at=now() WHERE plan_id=$1 AND sent_at IS NULL AND cancelled_at IS NULL',
                    [id],
                )
            return rows[0]
        }),
    )
    return app
}
