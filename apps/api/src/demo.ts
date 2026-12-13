import { PGlite } from '@electric-sql/pglite'
import { buildApp } from './app.ts'
import { configureEnvironment } from './environment/config.ts'
import { digest, initializeDatabase } from './db.ts'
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
    const app = buildApp(
        db,
        'http://127.0.0.1:5173',
        configureEnvironment({ ...env, ROUTE_PROVIDERS: '' }),
    )
    app.addHook('onClose', () => db.close())
    await app.ready()
    const accounts = []
    for (const [i, name] of ['小满', '阿哲', '桃子', '小雨', '可乐', '林一', '柚子'].entries()) {
        const { rows } = await db.query<{ id: string }>(
            'INSERT INTO users(display_name) VALUES ($1) RETURNING id',
            [name],
        )
        const token = 'demo' + i
        await db.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '7 days')", [
            digest(token),
            rows[0]!.id,
        ])
        accounts.push({
            id: rows[0]!.id,
            api: demoClient(app, token),
        })
    }
    for (const account of accounts) {
        for (const friend of accounts) if (friend !== account) await account.api.add(friend.id)
    }
    // Illustrative GCJ-02 points for the seeded cards, including fictional venues.
    const mealCenters: Record<string, { longitude: number; latitude: number }> = {
        '蜀大侠火锅 · 春熙路店': { longitude: 104.076018, latitude: 30.654001 },
        '木屋烧烤 · 九眼桥店': { longitude: 104.0933, latitude: 30.6409 },
        比萨玛尚诺: { longitude: 104.0562, latitude: 30.6656 },
        小龙坎: { longitude: 104.079207, latitude: 30.652578 },
    }
    const meals = [
        ['快乐火锅局', 1, 19, '蜀大侠火锅 · 春熙路店', 0, 5],
        ['周末早午餐', 3, 11, '', 1, 4],
        ['深夜烧烤局', 4, 21, '木屋烧烤 · 九眼桥店', 2, 6],
        ['寿司自由计划', 6, 18, '', 0, 3],
        ['咖啡碰头会', 7, 14, '', 3, 3],
        ['老友小聚', 9, 18, '', 0, 2],
        ['一起吃披萨', 5, 12, '比萨玛尚诺', 4, 5],
        ['生日晚餐', 10, 18, '', 5, 6],
        ['上次的火锅局', 1, 12, '小龙坎', 0, 4],
    ] as const
    for (const [title, days, hour, placeName, host, count] of meals) {
        const owner = accounts[host]!
        const date = new Date(Date.now() + (days * 24 + 8) * 3600000)
        date.setUTCHours(hour - 8, 0, 0, 0)
        const guests = accounts.slice(0, count).filter((a) => a !== owner)
        let plan = await owner.api.create({
            title,
            mealAt: title === '老友小聚' ? undefined : date.toISOString(),
            mealPlace: placeName ? { placeName, coordinates: mealCenters[placeName] } : undefined,
            inviteeIds: guests.map((a) => a.id),
        })
        for (const guest of guests) {
            if (guest === accounts[0] && host >= 4) continue
            plan = await guest.api.act(plan, { kind: 'respond', response: 'accepted' })
        }
        if (!placeName && host !== 0) {
            plan = await owner.api.act(plan, { kind: 'transition', status: 'discussing' })
            await owner.api.act(plan, {
                kind: 'propose',
                places: [{ placeName: '街角小馆' }, { placeName: '花园厨房' }],
            })
        }
        if (title === '上次的火锅局')
            await owner.api.act(plan, { kind: 'transition', status: 'completed' })
    }
    return app
}
