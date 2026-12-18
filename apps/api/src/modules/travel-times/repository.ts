import type { RouteMode } from '@fan/contracts'
import type { Sql } from '../../db.ts'
import { optionalAvatar } from '../../shared/optional-avatar.ts'

export async function travelTimes(sql: Sql, id: string) {
    const { rows } = await sql.query(
        `SELECT t.user_id AS "userId", u.display_name AS "displayName", u.avatar_url AS "avatarUrl",
                u.avatar_path AS "avatarPath", t.mode,
                t.duration_seconds AS "durationSeconds", t.updated_at AS "updatedAt"
         FROM plan_travel_times t JOIN users u ON u.id=t.user_id
         WHERE t.plan_id=$1 ORDER BY t.updated_at DESC, t.user_id`,
        [id],
    )
    return rows.map(optionalAvatar)
}

export async function save(sql: Sql, id: string, user: string, mode: RouteMode, seconds: number) {
    await sql.query(
        `INSERT INTO plan_travel_times(plan_id,user_id,mode,duration_seconds)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (plan_id,user_id) DO UPDATE SET mode=excluded.mode,
            duration_seconds=excluded.duration_seconds,updated_at=clock_timestamp()`,
        [id, user, mode, seconds],
    )
}

export async function remove(sql: Sql, id: string, user: string) {
    await sql.query('DELETE FROM plan_travel_times WHERE plan_id=$1 AND user_id=$2', [id, user])
}
