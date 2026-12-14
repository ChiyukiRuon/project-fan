import type { CreatePlan, Place } from '@fan/contracts'
import type { Sql } from './db.ts'
import { hangzhou as places } from './hangzhou.ts'
import { act, create, detail } from './modules/plans/service.ts'
import { save } from './modules/travel-times/repository.ts'

export async function sampleUser(sql: Sql, name: string) {
    const { rows } = await sql.query('INSERT INTO users(display_name) VALUES ($1) RETURNING id', [
        name,
    ])
    return String(rows[0]!.id)
}

// The same scenarios serve the anonymous demo and the isolated local PostgreSQL database.
export async function seedPlans(sql: Sql, me: string) {
    const users = [me]
    for (const name of ['阿哲', '桃子', '小雨', '可乐', '林一', '柚子']) {
        users.push(await sampleUser(sql, name))
    }
    await sql.query(
        `INSERT INTO friendships(user_id,friend_id)
         SELECT a.id,b.id FROM users a CROSS JOIN users b
         WHERE a.id<>b.id AND a.id=ANY($1::uuid[]) AND b.id=ANY($1::uuid[])`,
        [users],
    )

    const today = new Date(Date.now() + 8 * 3600000)
    function at(days: number, hour: number, minute = 0) {
        const date = new Date(today)
        date.setUTCDate(date.getUTCDate() + days)
        date.setUTCHours(hour - 8, minute, 0, 0)
        return date.toISOString()
    }

    async function meal(host: number, guests: number[], input: CreatePlan, pending = false) {
        const owner = users[host]!
        const inviteeIds = guests.map((index) => users[index]!)
        let plan = await create(sql, owner, { ...input, inviteeIds })
        for (const guest of inviteeIds) {
            if (guest === me && pending) continue
            plan = await act(sql, guest, plan.id, {
                kind: 'respond',
                response: 'accepted',
                version: plan.version,
            })
        }
        return plan
    }

    async function discussion(host: number, title: string, options: Place[], days: number) {
        const owner = users[host]!
        const participants = [0, 1, 2, host === 0 ? 3 : host]
        const plan = await meal(
            host,
            participants.filter((index) => index !== host),
            {
                title,
                mealAt: at(days, 18, 30),
                options,
            },
        )
        let current = await act(sql, owner, plan.id, {
            kind: 'transition',
            status: 'discussing',
            version: plan.version,
        })
        const choices = (await detail(sql, owner, plan.id)).options
        // Option UUIDs are generated afresh. Keep the votes tied to the same restaurants.
        for (const [index, voter] of participants.slice(1).entries()) {
            const choice = choices.find((item) => item.placeName === options[index % 2]!.placeName)
            if (!choice) throw new Error('Missing fixture restaurant')
            current = await act(sql, users[voter]!, plan.id, {
                kind: 'vote',
                optionId: String(choice.id),
                support: true,
                version: current.version,
            })
        }
    }

    const dinner = await meal(0, [1, 2, 3, 4], {
        title: '湖滨晚饭，饭后看喷泉',
        meetingAt: at(1, 18, 15),
        meetingPlace: places.longxiangqiao,
        mealAt: at(1, 18, 30),
        mealPlace: places.grandma,
    })
    await save(sql, dinner.id, users[1]!, 'transit', 1440)
    await save(sql, dinner.id, users[2]!, 'walking', 660)
    await meal(1, [0, 2, 3], {
        title: '孤山散步吃杭帮菜',
        mealAt: at(2, 12),
        mealPlace: places.louwailou,
    })
    await discussion(0, '下班后去哪吃', [places.xinbailu, places.kuiyuanguan, places.zhiweiguan], 3)
    await discussion(4, '老同学聚餐', [places.greenTea, places.louwailou], 5)
    await meal(0, [1], { title: '找天一起吃面', mealPlace: places.kuiyuanguan })
    await meal(
        3,
        [0, 1, 2],
        {
            title: '龙井路徒步午餐',
            mealAt: at(4, 12),
            mealPlace: places.greenTea,
        },
        true,
    )
    await meal(
        5,
        [0, 3, 4],
        {
            title: '湖滨小吃局',
            mealAt: at(6, 11),
            mealPlace: places.zhiweiguan,
        },
        true,
    )
    const cancelled = await meal(0, [2, 4], { title: '改天再约的午饭' })
    await act(sql, me, cancelled.id, {
        kind: 'transition',
        status: 'cancelled',
        version: cancelled.version,
    })
    const past = await meal(0, [1, 2, 3], {
        title: '上次的西湖小聚',
        mealAt: at(1, 12),
        mealPlace: places.xinbailu,
    })
    await act(sql, me, past.id, { kind: 'transition', status: 'completed', version: past.version })
    // Creation requires a future meal. Move the completed example into last week.
    await sql.query('UPDATE plans SET meal_at=$2 WHERE id=$1', [past.id, at(-7, 12)])
    return users
}
