import type { Sql } from '../../db.ts'
import { optionalAvatar } from '../../shared/optional-avatar.ts'

const profileSelect = `SELECT u.id, u.display_name AS "displayName", u.avatar_url AS "avatarUrl"
    FROM users u`

export async function findProfile(sql: Sql, user: string) {
    const { rows } = await sql.query(profileSelect + ' WHERE u.id=$1', [user])
    return rows[0] && optionalAvatar(rows[0])
}

export async function listFriends(sql: Sql, user: string) {
    const { rows } = await sql.query(
        `${profileSelect} JOIN friendships f ON u.id=f.friend_id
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
         ON CONFLICT (oidc_issuer,oidc_subject) DO UPDATE SET display_name=excluded.display_name,
            avatar_url=CASE WHEN $5 THEN excluded.avatar_url ELSE users.avatar_url END
         RETURNING id`,
        [issuer, subject, name, avatarUrl ?? null, avatarUrl !== undefined],
    )
    return String(user.rows[0]!.id)
}
