import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import type { Provider } from './message.ts'

export async function saveDevice(
    sql: Sql,
    user: string,
    session: Uint8Array | null,
    provider: Provider,
    installationId: string,
    hash: Buffer,
    ciphertext: Buffer,
    start: Buffer | null,
) {
    // Account switches discard the previous account's pending jobs and activities.
    await sql.query(
        `DELETE FROM devices WHERE provider=$1 AND (endpoint_hash=$2 OR installation_id=$3)
        AND (user_id<>$4 OR installation_id<>$3)`,
        [provider, hash, installationId, user],
    )
    const { rows } = await sql.query(
        `INSERT INTO devices(user_id,browser_hash,installation_id,provider,endpoint_hash,endpoint_ciphertext,start_ciphertext)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (provider,installation_id) DO UPDATE SET
        browser_hash=excluded.browser_hash, endpoint_hash=excluded.endpoint_hash, endpoint_ciphertext=excluded.endpoint_ciphertext,
        start_ciphertext=excluded.start_ciphertext,updated_at=clock_timestamp()
        WHERE devices.user_id=excluded.user_id RETURNING id`,
        [user, session, installationId, provider, hash, ciphertext, start],
    )
    if (!rows.length) throw new Failure(409, 'registration_changed')
    const id = String(rows[0]!.id)
    if (!start && provider.startsWith('apns'))
        await sql.query("DELETE FROM live_activities WHERE device_id=$1 AND phase='scheduled'", [
            id,
        ])
    const active = await sql.query(
        `SELECT a.plan_id FROM live_activities a JOIN plans p ON p.id=a.plan_id
        WHERE a.device_id=$1 AND p.status='confirmed' AND p.meal_at>now() ORDER BY a.plan_id`,
        [id],
    )
    return { id, plans: active.rows.map((row) => String(row.plan_id)) }
}

export async function findDevice(sql: Sql, user: string, device: string) {
    const { rows } = await sql.query(
        'SELECT provider,start_ciphertext IS NOT NULL AS can_start FROM devices WHERE id=$1 AND user_id=$2 FOR UPDATE',
        [device, user],
    )
    return rows[0]
}

export async function saveActivity(
    sql: Sql,
    device: string,
    planId: string,
    phase: 'active' | 'scheduled',
    token: Buffer | null,
) {
    const result = await sql.query(
        `INSERT INTO live_activities(device_id,plan_id,phase,token_ciphertext) VALUES ($1,$2,$3,$4)
        ON CONFLICT(device_id,plan_id) DO UPDATE SET phase=excluded.phase,token_ciphertext=excluded.token_ciphertext
        WHERE excluded.phase='active' RETURNING id`,
        [device, planId, phase, token],
    )
    if (result.rows.length)
        await sql.query(
            `INSERT INTO push_deliveries(device_id,activity_id) VALUES ($1,$2)
        ON CONFLICT(activity_id) DO UPDATE SET revision=push_deliveries.revision+1,next_attempt_at=now(),attempts=0`,
            [device, result.rows[0]!.id],
        )
}

export function deleteDevice(sql: Sql, user: string, id: string) {
    return sql.query('DELETE FROM devices WHERE id=$1 AND user_id=$2', [id, user])
}

export function deleteActivity(sql: Sql, user: string, id: string, planId: string) {
    return sql.query(
        'DELETE FROM live_activities a USING devices d WHERE a.device_id=d.id AND d.user_id=$1 AND d.id=$2 AND a.plan_id=$3',
        [user, id, planId],
    )
}

// The callback may only refresh or remove this exact subscription. Never recreate it.
export async function updateActivityToken(
    sql: Sql,
    keys: import('./keys.ts').PushKeys,
    id: string,
    token: string | null,
) {
    const { rows } = await sql.query(
        `SELECT a.device_id,a.plan_id,a.token_ciphertext,p.status,p.meal_at>now() AS upcoming
        FROM live_activities a JOIN devices d ON a.device_id=d.id JOIN plans p ON p.id=a.plan_id
        LEFT JOIN browser_sessions s ON s.session_hash=d.browser_hash
        WHERE a.id=$1 AND d.provider IN ('apns','apns-sandbox') AND (d.browser_hash IS NULL OR s.expires_at>now())
        FOR UPDATE OF a`,
        [id],
    )
    const row = rows[0]
    if (!row) throw new Failure(404, 'activity_not_found')
    if (!token) {
        await sql.query('DELETE FROM live_activities WHERE id=$1', [id])
        return
    }
    if (row.status !== 'confirmed' || !row.upcoming) throw new Failure(409, 'activity_unavailable')
    const context = row.device_id + ':' + row.plan_id
    if (row.token_ciphertext && keys.decrypt(row.token_ciphertext as Uint8Array, context) === token)
        return
    await saveActivity(
        sql,
        String(row.device_id),
        String(row.plan_id),
        'active',
        keys.encrypt(token, context),
    )
}
