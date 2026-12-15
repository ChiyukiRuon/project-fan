import type { Sql } from '../../db.ts'
import { digest } from '../../db.ts'
import type { LoginChallenge } from './provider.ts'

export async function tokenSession(sql: Sql, token: string) {
    const { rows } = await sql.query(
        'SELECT user_id,browser_hash FROM access_tokens WHERE token_hash=$1 AND expires_at>now()',
        [digest(token)],
    )
    const row = rows[0]
    return row
        ? { userId: String(row.user_id), browserHash: row.browser_hash as Uint8Array | null }
        : null
}

export async function storeLogin(
    sql: Sql,
    provider: string,
    { state, verifier, nonce }: LoginChallenge,
) {
    await sql.query('DELETE FROM login_challenges WHERE expires_at<=now()')
    await sql.query(
        `INSERT INTO login_challenges(state, provider, verifier_hash, nonce, expires_at)
         VALUES ($1,$2,$3,$4,now()+interval '10 minutes')`,
        [state, provider, digest(verifier), nonce],
    )
}

export async function consumeLogin(sql: Sql, provider: string, state: string, verifier: string) {
    const { rows } = await sql.query(
        `DELETE FROM login_challenges WHERE provider=$1 AND state=$2 AND verifier_hash=$3 AND expires_at>now()
         RETURNING nonce`,
        [provider, state, digest(verifier)],
    )
    return rows.length ? String(rows[0]!.nonce) : null
}

export async function browserUserId(sql: Sql, session: string) {
    const { rows } = await sql.query(
        'SELECT user_id FROM browser_sessions WHERE session_hash=$1 AND expires_at>now()',
        [digest(session)],
    )
    return rows.length ? String(rows[0]!.user_id) : null
}

export async function rotateBrowserSession(
    sql: Sql,
    userId: string,
    session: string,
    maxAge: number,
    previous?: string,
) {
    await sql.query('DELETE FROM browser_sessions WHERE expires_at<=now() OR session_hash=$1', [
        previous ? digest(previous) : null,
    ])
    await sql.query(
        `INSERT INTO browser_sessions(session_hash,user_id,expires_at)
         VALUES ($1,$2,now()+$3*interval '1 second')`,
        [digest(session), userId, maxAge],
    )
}

export async function deleteBrowserSession(sql: Sql, session: string) {
    await sql.query('DELETE FROM browser_sessions WHERE session_hash=$1', [digest(session)])
}

export async function storeToken(
    sql: Sql,
    token: string,
    userId: string,
    lifetime: number,
    browser?: { session: string; maxAge: number },
) {
    const browserHash = browser ? digest(browser.session) : null
    if (browser) {
        const { rows } = await sql.query(
            `UPDATE browser_sessions SET last_seen_at=greatest(last_seen_at,now()),
                expires_at=greatest(last_seen_at,now())+$3*interval '1 second'
             WHERE session_hash=$1 AND user_id::text=$2 AND expires_at>now() RETURNING user_id`,
            [browserHash, userId, browser.maxAge],
        )
        if (!rows.length) return false
    }
    await sql.query('DELETE FROM access_tokens WHERE expires_at<=now()')
    await sql.query(
        "INSERT INTO access_tokens(token_hash,user_id,expires_at,browser_hash) VALUES ($1,$2,now()+$3*interval '1 second',$4)",
        [digest(token), userId, lifetime, browserHash],
    )
    return true
}

export async function deleteToken(sql: Sql, token: string) {
    await sql.query('DELETE FROM access_tokens WHERE token_hash=$1', [digest(token)])
}

export async function mcpNonce(sql: Sql, userId: string) {
    const { rows } = await sql.query('SELECT nonce FROM mcp_tokens WHERE user_id=$1', [userId])
    return rows.length ? String(rows[0]!.nonce) : null
}

export async function enableMcp(sql: Sql, userId: string, nonce: string) {
    await sql.query(
        'INSERT INTO mcp_tokens(user_id,nonce) VALUES ($1,$2) ON CONFLICT (user_id) DO NOTHING',
        [userId, nonce],
    )
}

export async function disableMcp(sql: Sql, userId: string) {
    await sql.query('DELETE FROM mcp_tokens WHERE user_id=$1', [userId])
}

export async function mcpUserId(sql: Sql, nonce: string) {
    const { rows } = await sql.query('SELECT user_id FROM mcp_tokens WHERE nonce=$1', [nonce])
    return rows.length ? String(rows[0]!.user_id) : null
}
