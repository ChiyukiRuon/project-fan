import type { Sql } from '../../db.ts'
import { digest } from '../../db.ts'

export async function sessionUserId(sql: Sql, token: string) {
    const { rows } = await sql.query(
        'SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()',
        [digest(token)],
    )
    return rows.length ? String(rows[0]!.user_id) : null
}

export async function storeLogin(sql: Sql, state: string, verifier: string, nonce: string) {
    await sql.query('DELETE FROM oidc_logins WHERE expires_at<=now()')
    await sql.query("INSERT INTO oidc_logins VALUES ($1,$2,$3,now()+interval '10 minutes')", [
        state,
        digest(verifier),
        nonce,
    ])
}

export async function consumeLogin(sql: Sql, state: string, verifier: string) {
    const { rows } = await sql.query(
        `DELETE FROM oidc_logins WHERE state=$1 AND verifier_hash=$2 AND expires_at>now()
         RETURNING nonce`,
        [state, digest(verifier)],
    )
    return rows.length ? String(rows[0]!.nonce) : null
}

export async function rotateSession(sql: Sql, userId: string, token: string, previous?: string) {
    await sql.query('DELETE FROM sessions WHERE expires_at<=now() OR token_hash=$1', [
        previous ? digest(previous) : null,
    ])
    await sql.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '1 day')", [
        digest(token),
        userId,
    ])
}

export async function deleteSession(sql: Sql, token: string) {
    await sql.query('DELETE FROM sessions WHERE token_hash=$1', [digest(token)])
}
