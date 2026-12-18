import pg from 'pg'
import { applySchema, connect } from './db.ts'
import type { Sql } from './db.ts'
import { sampleUser, seedPlans } from './fixtures.ts'

const defaultSource = 'postgresql://fan:fan@127.0.0.1:5432/fan'

export function developmentUrl(env: NodeJS.ProcessEnv) {
    if (env.NODE_ENV === 'production') throw new Error('Development only')
    const url = new URL(env.DATABASE_URL ?? defaultSource)
    if (
        !['postgresql:', 'postgres:'].includes(url.protocol) ||
        !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
        url.search ||
        url.hash ||
        !/^\/[a-z0-9_-]+$/i.test(url.pathname) ||
        url.pathname === '/fan_dev'
    )
        throw new Error(
            'Use a local PostgreSQL DATABASE_URL without parameters, separate from fan_dev',
        )
    url.pathname = '/fan_dev'
    return url.href
}

export function connectDevelopment() {
    return connect(developmentUrl(process.env), '-c search_path=fixture')
}

interface SourceUser {
    id: string
    display_name: string
    has_custom_name?: boolean
    avatar_url: string | null
    avatar_path?: string | null
    created_at: string
    oidc_issuer: string
    oidc_subject: string
}

async function prepareDatabase(env: NodeJS.ProcessEnv) {
    const source = new pg.Client({
        connectionString: env.DATABASE_URL ?? defaultSource,
    })
    await source.connect()
    try {
        const exists = await source.query("SELECT FROM pg_database WHERE datname='fan_dev'")
        if (!exists.rowCount) await source.query('CREATE DATABASE fan_dev')
        const issuer = env.RAUTHY_ISSUER?.trim()
        if (!issuer) return
        await source.query('BEGIN READ ONLY')
        const table = await source.query("SELECT to_regclass('public.users') AS users")
        if (!table.rows[0].users) return
        const { rows } = await source.query<SourceUser>(
            `SELECT id,display_name,avatar_url,created_at::text,oidc_issuer,oidc_subject,
                    regexp_replace(to_jsonb(users)->>'avatar_path', '^fan/', '') AS avatar_path,
                    coalesce((to_jsonb(users)->>'has_custom_name')::boolean,false) AS has_custom_name
             FROM public.users WHERE oidc_issuer=$1 AND ($2::uuid IS NULL OR id=$2) LIMIT 2`,
            [issuer, env.DEV_USER_ID || null],
        )
        if (rows.length > 1) throw new Error('Multiple Rauthy users. Set DEV_USER_ID in .env')
        if (env.DEV_USER_ID && !rows.length) throw new Error('No matching DEV_USER_ID')
        return rows[0]
    } finally {
        await source.end()
    }
}

export async function resetFixtures(sql: Sql, profile?: SourceUser, issuer = profile?.oidc_issuer) {
    const { rows } = await sql.query(
        "SELECT obj_description(oid,'pg_namespace') AS marker FROM pg_namespace WHERE nspname='fixture'",
    )
    let restoreSessions = false
    if (rows.length) {
        if (rows[0]!.marker !== 'project-fan development fixtures')
            throw new Error('Refusing to reset an unmanaged fixture schema')
        if (
            issuer &&
            (await sql.query("SELECT to_regclass('fixture.browser_sessions') AS sessions")).rows[0]
                ?.sessions
        ) {
            // Keep only identities with an active browser session for the configured issuer.
            await sql.query(
                `CREATE TEMP TABLE saved_sessions ON COMMIT DROP AS
                 SELECT s.session_hash,s.expires_at,
                        coalesce((to_jsonb(s)->>'created_at')::timestamptz,now()) AS session_created_at,
                        coalesce((to_jsonb(s)->>'last_seen_at')::timestamptz,now()) AS last_seen_at,
                        u.id,u.display_name,u.avatar_url,
                        regexp_replace(to_jsonb(u)->>'avatar_path', '^fan/', '') AS avatar_path,
                        coalesce((to_jsonb(u)->>'has_custom_name')::boolean,false) AS has_custom_name,
                        u.created_at,u.oidc_issuer,u.oidc_subject
                 FROM fixture.browser_sessions s JOIN fixture.users u ON u.id=s.user_id
                 WHERE s.expires_at>now() AND u.oidc_issuer=$1`,
                [issuer],
            )
            restoreSessions = true
        }
        await sql.exec('DROP SCHEMA fixture CASCADE')
    }
    await sql.exec(`CREATE SCHEMA fixture;
        COMMENT ON SCHEMA fixture IS 'project-fan development fixtures';
        SET LOCAL search_path TO fixture`)
    await applySchema(sql)
    if (profile) {
        await sql.query(
            `INSERT INTO users(id,display_name,avatar_url,avatar_path,has_custom_name,created_at,oidc_issuer,oidc_subject)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
                profile.id,
                profile.display_name,
                profile.avatar_url,
                profile.avatar_path ?? null,
                profile.has_custom_name ?? false,
                profile.created_at,
                profile.oidc_issuer,
                profile.oidc_subject,
            ],
        )
    }
    if (restoreSessions) {
        await sql.exec(`
            INSERT INTO users(id,display_name,avatar_url,avatar_path,has_custom_name,created_at,oidc_issuer,oidc_subject)
            SELECT DISTINCT id,display_name,avatar_url,avatar_path,has_custom_name,created_at,oidc_issuer,oidc_subject
            FROM saved_sessions ON CONFLICT DO NOTHING;
            INSERT INTO browser_sessions(session_hash,user_id,expires_at,created_at,last_seen_at)
            SELECT s.session_hash,u.id,s.expires_at,s.session_created_at,s.last_seen_at FROM saved_sessions s
            JOIN users u USING (oidc_issuer,oidc_subject)`)
    }
    await seedPlans(sql, profile?.id ?? (await sampleUser(sql, '小满')))
}

export async function initializeDevelopment() {
    const db = connectDevelopment()
    try {
        const profile = await prepareDatabase(process.env)
        await db.transaction(async (sql) => {
            const { rows } = await sql.query('SELECT current_database() AS name')
            if (rows[0]!.name !== 'fan_dev') throw new Error('Expected fan_dev')
            await resetFixtures(sql, profile, process.env.RAUTHY_ISSUER?.trim())
        })
        console.log(
            'fan_dev.fixture initialized with ' + (profile ? 'Rauthy profile' : 'sample profile'),
        )
    } finally {
        await db.close()
    }
}
