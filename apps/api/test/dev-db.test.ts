import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { developmentUrl, resetFixtures } from '../src/dev-db.ts'
import { syncIdentity } from '../src/modules/users/service.ts'
import { list } from '../src/modules/plans/service.ts'

test('development targets a separate local database only', () => {
    const local = 'postgresql://dev@localhost:5433/'
    assert.equal(developmentUrl({ DATABASE_URL: local + 'fan' }), local + 'fan_dev')
    for (const DATABASE_URL of [
        local + 'fan_dev',
        local + 'fan?database=fan',
        'postgresql://dev@remote.example/fan',
    ])
        assert.throws(() => developmentUrl({ DATABASE_URL }))
    assert.throws(() => developmentUrl({ NODE_ENV: 'production' }))
})

test('a new run restores the copied profile, Hangzhou plans and only active browser sessions', async (t) => {
    const db = new PGlite()
    t.after(() => db.close())
    const profile = {
        id: randomUUID(),
        display_name: '测试用户',
        avatar_url: 'https://example.com/avatar',
        created_at: '2025-06-01T00:00:00Z',
        oidc_issuer: 'https://example.com',
        oidc_subject: 'test-subject',
    }
    await db.exec('CREATE TABLE public.users (id int); INSERT INTO public.users VALUES (1)')
    const reset = () => db.transaction((sql) => resetFixtures(sql, profile))
    await reset()
    await db.exec(`INSERT INTO fixture.browser_sessions(session_hash,user_id,expires_at,created_at,last_seen_at)
        SELECT repeat('a',32)::bytea,id,now()+interval '1 day','2026-01-01 UTC','2026-01-02 UTC'
        FROM fixture.users WHERE oidc_subject IS NOT NULL;
        INSERT INTO fixture.browser_sessions
        SELECT repeat('b',32)::bytea,id,now() FROM fixture.users WHERE oidc_subject IS NOT NULL;
        DELETE FROM fixture.friendships;
        UPDATE fixture.plans SET title='修改过';
        INSERT INTO fixture.access_tokens SELECT repeat('x',32)::bytea,id,now() FROM fixture.users LIMIT 1`)
    await reset()
    assert.deepEqual((await db.query('SELECT * FROM public.users')).rows, [{ id: 1 }])
    await db.transaction(async (sql) => {
        await sql.exec('SET LOCAL search_path TO fixture')
        const { rows } = await sql.query('SELECT display_name,avatar_url FROM users WHERE id=$1', [
            profile.id,
        ])
        assert.deepEqual(rows, [
            { display_name: profile.display_name, avatar_url: profile.avatar_url },
        ])
        assert.equal((await sql.query('SELECT FROM access_tokens')).rows.length, 0)
        assert.deepEqual(
            (await sql.query('SELECT user_id,created_at,last_seen_at FROM browser_sessions')).rows,
            [
                {
                    user_id: profile.id,
                    created_at: new Date('2026-01-01'),
                    last_seen_at: new Date('2026-01-02'),
                },
            ],
        )
        assert.equal(
            (await sql.query('SELECT FROM friendships WHERE user_id=$1', [profile.id])).rows.length,
            6,
        )
        const id = await syncIdentity(sql, {
            issuer: profile.oidc_issuer,
            subject: profile.oidc_subject,
            name: '新昵称',
            avatarUrl: undefined,
        })
        assert.equal(id, profile.id)
        const { created, joined, pending, past } = await list(sql, id, true)
        assert.equal(created.length + joined.length + pending.length, 9)
        assert.equal(pending.length, 2)
        assert.equal(past.length, 1)
        assert.ok(created.every((plan) => plan.title !== '修改过'))
        const dinner = created.find((plan) => plan.meetingPlace)
        assert.equal(dinner?.meetingPlace?.placeName, '龙翔桥地铁站C口')
        assert.equal(dinner?.mealPlace?.reference?.provider, 'amap')
        assert.ok(dinner?.mealPlace?.coordinates)
    })
    await db.transaction((sql) => resetFixtures(sql, profile, 'https://other.example.com'))
    assert.equal((await db.query('SELECT FROM fixture.browser_sessions')).rows.length, 0)
    await db.exec('COMMENT ON SCHEMA fixture IS NULL')
    await assert.rejects(reset(), /unmanaged/)
    assert.equal((await db.query('SELECT * FROM fixture.users')).rows.length, 7)
})
