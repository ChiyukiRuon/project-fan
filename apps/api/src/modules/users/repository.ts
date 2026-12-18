import type { NotificationKey, NotificationSettings, RouteMode } from '@fan/contracts'
import type { Sql } from '../../db.ts'
import { imageBaseUrl, optionalAvatar } from '../../shared/optional-avatar.ts'

const profileColumns =
    'u.id, u.display_name AS "displayName", u.avatar_url AS "avatarUrl", u.avatar_path AS "avatarPath"'

export async function findProfile(sql: Sql, user: string, scope: 'self' | 'friend') {
    const preference = scope === 'self' ? ', u.preferred_route_mode AS "preferredRouteMode"' : ''
    const { rows } = await sql.query(
        `SELECT ${profileColumns}${preference} FROM users u WHERE u.id=$1`,
        [user],
    )
    const row = rows[0]
    if (!row) return
    if (scope === 'friend') return optionalAvatar(row)
    const base = imageBaseUrl()
    if (base) row.imageBaseUrl = base
    if (!row.avatarUrl) delete row.avatarUrl
    if (!row.avatarPath) delete row.avatarPath
    return row
}

export async function updateProfile(
    sql: Sql,
    user: string,
    displayName?: string,
    avatarPath?: string,
) {
    await sql.query(
        `UPDATE users SET display_name=coalesce($2,display_name),
            has_custom_name=has_custom_name OR $2 IS NOT NULL,
            avatar_path=coalesce($3,avatar_path),
            avatar_url=CASE WHEN $3 IS NOT NULL THEN NULL ELSE avatar_url END
         WHERE id=$1`,
        [user, displayName ?? null, avatarPath ?? null],
    )
}

export async function setPreferredRouteMode(sql: Sql, user: string, mode: RouteMode) {
    await sql.query('UPDATE users SET preferred_route_mode=$2 WHERE id=$1', [user, mode])
}

export async function notificationSettings(sql: Sql, user: string) {
    const { rows } = await sql.query(
        `SELECT notify_enabled AS enabled, notify_invitations AS invitations,
            notify_changes AS changes, notify_reminders AS reminders FROM users WHERE id=$1`,
        [user],
    )
    return rows[0] as NotificationSettings
}

const notificationColumns: Record<NotificationKey, string> = {
    enabled: 'notify_enabled',
    invitations: 'notify_invitations',
    changes: 'notify_changes',
    reminders: 'notify_reminders',
}

export async function setNotification(
    sql: Sql,
    user: string,
    key: NotificationKey,
    enabled: boolean,
) {
    // 同一账号的不同设备可以同时修改不同分类，各自只更新一列。
    await sql.query(`UPDATE users SET ${notificationColumns[key]}=$2 WHERE id=$1`, [user, enabled])
}

export async function listFriends(sql: Sql, user: string) {
    const { rows } = await sql.query(
        `SELECT ${profileColumns} FROM users u JOIN friendships f ON u.id=f.friend_id
         WHERE f.user_id=$1 ORDER BY u.display_name,u.id`,
        [user],
    )
    return rows.map(optionalAvatar)
}

export async function addFriend(sql: Sql, user: string, userId: string) {
    await sql.query(
        'INSERT INTO friendships(user_id,friend_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [user, userId],
    )
}

export async function removeFriend(sql: Sql, user: string, userId: string) {
    await sql.query('DELETE FROM friendships WHERE user_id=$1 AND friend_id=$2', [user, userId])
}

export interface Identity {
    issuer: string
    subject: string
    name: string
    avatarUrl: string | null | undefined
}

export async function syncIdentity(sql: Sql, { issuer, subject, name, avatarUrl }: Identity) {
    // Keep the last URL on UserInfo failure (undefined), clear it when picture is absent (null).
    const user = await sql.query(
        `INSERT INTO users(oidc_issuer,oidc_subject,display_name,avatar_url) VALUES ($1,$2,$3,$4)
         ON CONFLICT (oidc_issuer,oidc_subject) DO UPDATE SET
            display_name=CASE WHEN users.has_custom_name THEN users.display_name ELSE excluded.display_name END,
            avatar_url=CASE WHEN users.avatar_path IS NOT NULL THEN NULL
                            WHEN $5 THEN excluded.avatar_url ELSE users.avatar_url END
         RETURNING id`,
        [issuer, subject, name, avatarUrl ?? null, avatarUrl !== undefined],
    )
    return String(user.rows[0]!.id)
}
