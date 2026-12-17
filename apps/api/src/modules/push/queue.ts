import type { Database, Sql } from '../../db.ts'
import type { PushKeys } from './keys.ts'
import type { Message, Provider, Result, Senders } from './message.ts'
import { prepare } from './message.ts'

export interface Job {
    id: string
    lease_id: string
    revision: string
    attempts: number
    notification_id: string | null
    alert_enabled: boolean
    activity_id: string | null
    device_id: string
    user_id: string
    provider: Provider
    endpoint_ciphertext: Uint8Array
    start_ciphertext: Uint8Array | null
    token_ciphertext: Uint8Array | null
    phase: string | null
    plan_id: string
    status: string
    outcome: string | null
    response: string
    version: number
    meal_at: Date | null
    meeting_at: Date | null
    travel_seconds: number[]
    kind: 'invite' | 'reminder' | 'confirmed' | 'changed' | 'cancelled'
    due_at: Date
    cancelled_at: Date | null
}

// 分配时不为已关闭的分类创建投递，重试时再读取一次最新设置。
const alertEnabled = `u.notify_enabled AND CASE
    WHEN n.kind='invite' THEN u.notify_invitations
    WHEN n.kind='reminder' THEN u.notify_reminders
    WHEN n.kind IN ('confirmed','changed','cancelled') THEN u.notify_changes
    ELSE false END`

// Snapshot recipients once. A device added later must not replay past alerts.
export async function dispatch(sql: Sql) {
    const { rows } = await sql.query(`WITH due AS (
        SELECT id FROM notifications WHERE dispatched_at IS NULL AND sent_at IS NULL
        AND cancelled_at IS NULL AND due_at<=now() ORDER BY due_at,id LIMIT 100 FOR UPDATE SKIP LOCKED
    ), claimed AS (
        UPDATE notifications n SET dispatched_at=now() FROM due WHERE n.id=due.id RETURNING n.id,n.user_id,n.kind
    ) INSERT INTO push_deliveries(notification_id,device_id)
        SELECT n.id,d.id FROM claimed n JOIN devices d ON d.user_id=n.user_id
        JOIN users u ON u.id=n.user_id WHERE ${alertEnabled}
        ON CONFLICT DO NOTHING RETURNING id`)
    return rows.length
}

async function claim(sql: Sql, providers: string[]) {
    const { rows } = await sql.query(
        `WITH candidate AS (
        SELECT j.id FROM push_deliveries j JOIN devices d ON d.id=j.device_id
        WHERE j.finished_at IS NULL AND j.next_attempt_at<=now()
        AND (j.lease_until IS NULL OR j.lease_until<=now()) AND d.provider=ANY($1::text[])
        ORDER BY j.next_attempt_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED
    ), job AS (
        UPDATE push_deliveries j SET lease_id=gen_random_uuid(),lease_until=now()+interval '1 minute'
        FROM candidate c WHERE j.id=c.id RETURNING j.*
    )
    SELECT j.*,d.provider,d.user_id,d.endpoint_ciphertext,d.start_ciphertext,
        (${alertEnabled}) AS alert_enabled,
        a.phase,a.token_ciphertext,n.kind,n.due_at,n.cancelled_at,
        p.id AS plan_id,p.status,p.outcome,p.version,p.meal_at,p.meeting_at,m.response,
        (d.browser_hash IS NULL OR COALESCE(s.expires_at>now(),false)) AS valid_session,
        CASE WHEN a.id IS NOT NULL THEN ARRAY(SELECT duration_seconds FROM plan_travel_times
            WHERE plan_id=p.id ORDER BY updated_at DESC,user_id LIMIT 6) END AS travel_seconds
    FROM job j JOIN devices d ON d.id=j.device_id
    JOIN users u ON u.id=d.user_id
    LEFT JOIN browser_sessions s ON s.session_hash=d.browser_hash
    LEFT JOIN notifications n ON n.id=j.notification_id AND n.user_id=d.user_id
    LEFT JOIN live_activities a ON a.id=j.activity_id AND a.device_id=d.id
    JOIN plans p ON p.id=coalesce(n.plan_id,a.plan_id)
    JOIN plan_members m ON m.plan_id=p.id AND m.user_id=d.user_id`,
        [providers],
    )
    const row = rows[0]
    if (row && !row.valid_session) {
        await sql.query(
            'DELETE FROM devices d USING browser_sessions s WHERE d.id=$1 AND d.browser_hash=s.session_hash AND s.expires_at<=now()',
            [row.device_id],
        )
        return
    }
    return row as unknown as Job | undefined
}

async function finish(
    sql: Sql,
    job: Job,
    message: Message | Date | undefined,
    result: Result | 'skipped',
) {
    // A newer lease, rotated device or activity update wins over a late network response.
    // Keep the same lock order as token refresh (activity, then delivery).
    if (job.activity_id)
        await sql.query('SELECT id FROM live_activities WHERE id=$1 FOR UPDATE', [job.activity_id])
    const args = [job.id, job.lease_id]
    const { rows } = await sql.query(
        `UPDATE push_deliveries SET lease_until=NULL,lease_id=NULL
        WHERE id=$1 AND lease_id=$2 RETURNING revision`,
        args,
    )
    if (!rows.length) return
    const event = message && !(message instanceof Date) ? message.event : null
    if (event === 'start' && result === 'sent')
        await sql.query(
            "UPDATE live_activities SET phase='waiting' WHERE id=$1 AND phase='scheduled'",
            [job.activity_id],
        )
    if (rows[0]!.revision !== job.revision) return
    if (result === 'invalid' && (event === 'alert' || job.provider === 'fcm')) {
        await sql.query('DELETE FROM devices WHERE id=$1 AND endpoint_ciphertext=$2', [
            job.device_id,
            job.endpoint_ciphertext,
        ])
    }
    if (result === 'invalid' && event === 'start')
        await sql.query(
            'UPDATE devices SET start_ciphertext=NULL WHERE id=$1 AND start_ciphertext=$2',
            [job.device_id, job.start_ciphertext],
        )
    if (result === 'retry' && job.attempts < 5) {
        await sql.query(
            `UPDATE push_deliveries SET attempts=attempts+1,next_attempt_at=now()+$2*interval '1 second' WHERE id=$1`,
            [job.id, 30 * 2 ** job.attempts],
        )
        return
    }
    if (job.activity_id) {
        if (
            message instanceof Date ||
            (result === 'sent' && event === 'start') ||
            (event === 'update' && result !== 'invalid')
        ) {
            // Switch to the meal after meeting. Android can promote an imminent event.
            let next = message instanceof Date ? message : job.meal_at
            if (message && !(message instanceof Date) && event === 'update' && message.state) {
                const target = message.state.meetingAt ?? message.state.mealAt
                const promotion = (target - 900) * 1000
                next = new Date(
                    job.provider === 'fcm' && promotion > Date.now() ? promotion : target * 1000,
                )
            }
            await sql.query(
                'UPDATE push_deliveries SET next_attempt_at=$2,attempts=0 WHERE id=$1',
                [job.id, next],
            )
        } else {
            await sql.query('DELETE FROM live_activities WHERE id=$1', [job.activity_id])
        }
        return
    }
    await sql.query(
        'UPDATE push_deliveries SET result=$2,attempts=attempts+1,finished_at=now() WHERE id=$1',
        [job.id, result === 'sent' || result === 'skipped' ? result : 'failed'],
    )
    if (result === 'sent')
        await sql.query('UPDATE notifications SET sent_at=coalesce(sent_at,now()) WHERE id=$1', [
            job.notification_id,
        ])
}

export async function deliverOne(db: Database, keys: PushKeys, senders: Senders) {
    const job = await db.transaction((sql) => claim(sql, Object.keys(senders)))
    if (!job) return false
    const message = prepare(job, keys, Math.floor(Date.now() / 1000))
    let result: Result | 'skipped' = 'skipped'
    if (message && !(message instanceof Date)) {
        try {
            result = await senders[job.provider]!(message)
        } catch {
            result = 'retry'
        }
        if (result !== 'sent') console.warn('push', job.id, job.provider, result, job.attempts + 1)
    }
    await db.transaction((sql) => finish(sql, job, message, result))
    return true
}
