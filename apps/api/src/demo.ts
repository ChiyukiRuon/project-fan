import { PGlite } from '@electric-sql/pglite'
import { buildApp } from './app.ts'
import { configureEnvironment } from './modules/environment/config.ts'
import { digest, initializeDatabase } from './db.ts'
import { sampleUser, seedPlans } from './fixtures.ts'
import { createClient } from '@fan/client'

export function demoClient(app: Awaited<ReturnType<typeof buildApp>>, token: string) {
    return createClient('http://demo', token, async (url, init) => {
        const target = new URL(url)
        const res = await app.inject({
            method: init.method,
            url: target.pathname + target.search,
            headers: init.headers,
            payload: init.body,
        })
        return new Response(res.statusCode === 204 ? null : res.body, { status: res.statusCode })
    })
}

// Only mounted by the local Vite dev server, never connected to DATABASE_URL.
export async function startDemo(env: NodeJS.ProcessEnv = {}) {
    const db = new PGlite()
    await initializeDatabase(db)
    const app = buildApp(db, 'http://127.0.0.1:5173', configureEnvironment(env))
    app.addHook('onClose', () => db.close())
    await app.ready()
    await db.transaction(async (sql) => {
        const users = await seedPlans(sql, await sampleUser(sql, '小满'))
        for (const [index, id] of users.entries()) {
            await sql.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '7 days')", [
                digest('demo' + index),
                id,
            ])
        }
    })
    return app
}
