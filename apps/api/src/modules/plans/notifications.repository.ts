import type { Sql } from '../../db.ts'

export async function notifyInvitees(sql: Sql, id: string, invitees: string[], version: number) {
    await sql.query(
        `INSERT INTO notifications(user_id,plan_id,event_version,kind,due_at)
        SELECT user_id,plan_id,$3,'invite',now() FROM plan_members WHERE plan_id=$1 AND user_id=ANY($2::uuid[])`,
        [id, invitees, version],
    )
}

export async function scheduleReminders(sql: Sql, id: string, version: number, member?: string) {
    await sql.query(
        `INSERT INTO notifications(user_id,plan_id,event_version,kind,due_at)
        SELECT m.user_id,p.id,$2,'reminder',greatest(now(),(CASE WHEN p.meeting_at>now() THEN p.meeting_at ELSE p.meal_at END)-interval '1 hour')
        FROM plan_members m JOIN plans p ON m.plan_id=p.id
        WHERE p.id=$1 AND p.status='confirmed' AND p.meal_at>now() AND m.response='accepted'
        AND ($3::uuid IS NULL OR m.user_id=$3)`,
        [id, version, member ?? null],
    )
}

export async function cancelInvite(sql: Sql, id: string, user: string) {
    await sql.query(
        "UPDATE notifications SET cancelled_at=now() WHERE plan_id=$1 AND user_id=$2 AND kind='invite' AND cancelled_at IS NULL",
        [id, user],
    )
}

export async function cancelReminders(sql: Sql, id: string) {
    await sql.query(
        "UPDATE notifications SET cancelled_at=now() WHERE plan_id=$1 AND kind='reminder' AND cancelled_at IS NULL",
        [id],
    )
}

export async function cancelPending(sql: Sql, id: string) {
    await sql.query(
        'UPDATE notifications SET cancelled_at=now() WHERE plan_id=$1 AND cancelled_at IS NULL',
        [id],
    )
}

// Preserve sent history while stopping retries for every device, including partial successes.
export async function notifyChange(
    sql: Sql,
    id: string,
    actor: string,
    version: number,
    kind: 'confirmed' | 'changed' | 'cancelled',
) {
    await sql.query(
        `UPDATE notifications SET cancelled_at=now()
        WHERE plan_id=$1 AND kind IN ('confirmed','changed') AND cancelled_at IS NULL`,
        [id],
    )
    await sql.query(
        `INSERT INTO notifications(user_id,plan_id,event_version,kind,due_at)
        SELECT user_id,plan_id,$3,$4,now() FROM plan_members
        WHERE plan_id=$1 AND user_id<>$2 AND response='accepted'`,
        [id, actor, version, kind],
    )
}

export async function refreshActivities(sql: Sql, id: string) {
    await sql.query(
        `UPDATE push_deliveries j SET revision=revision+1,next_attempt_at=now(),attempts=0
        FROM live_activities a WHERE a.id=j.activity_id AND a.plan_id=$1`,
        [id],
    )
}
