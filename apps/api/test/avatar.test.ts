import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import COS from 'cos-nodejs-sdk-v5'
import sharp from 'sharp'
import { buildApp } from '../src/app.ts'
import { initializeDatabase } from '../src/db.ts'
import { sampleUser } from '../src/fixtures.ts'
import { issueToken } from '../src/modules/auth/tokens.ts'
import { configureCos } from '../src/shared/images.ts'
import { syncIdentity } from '../src/modules/users/service.ts'
import { save as saveTravel } from '../src/modules/travel-times/repository.ts'
import { testClient } from './test-client.ts'

const config = {
    IMAGE_BASE_URL: 'https://img.example.org/fan',
    COS_BUCKET: 'fan-test-1234567890',
    COS_REGION: 'ap-shanghai',
    COS_SECRET_ID: 'test-id',
    COS_SECRET_KEY: 'test-secret',
}

async function jpeg(width: number, height: number) {
    const data = await sharp({ create: { width, height, channels: 3, background: 'green' } })
        .withExif({ IFD0: { Artist: 'sensitive' } })
        .jpeg()
        .toBuffer()
    return 'data:image/jpeg;base64,' + data.toString('base64')
}

test('COS requires complete server credentials and a trusted image origin', () => {
    assert.equal(configureCos({}), undefined)
    assert.equal(configureCos({ IMAGE_BASE_URL: config.IMAGE_BASE_URL }), undefined)
    for (const key of Object.keys(config))
        assert.throws(() => configureCos({ ...config, [key]: '' }))
    for (const base of [
        'http://example.com',
        'https://user:password@images.test',
        'https://images.test/?token=key',
    ])
        assert.throws(() => configureCos({ ...config, IMAGE_BASE_URL: base }))
})

test('authenticated avatar upload stores the app-relative path and uses the configured base across views', async (t) => {
    const previous = process.env.IMAGE_BASE_URL
    process.env.IMAGE_BASE_URL = config.IMAGE_BASE_URL
    t.after(() => {
        if (previous === undefined) delete process.env.IMAGE_BASE_URL
        else process.env.IMAGE_BASE_URL = previous
    })
    const uploads: COS.PutObjectParams[] = []
    let fail = false
    t.mock.method(COS.prototype, 'putObject', async (options: COS.PutObjectParams) => {
        if (fail) throw new Error('test-secret')
        uploads.push(options)
    })
    const db = new PGlite()
    const app = buildApp(db, undefined, undefined, [], undefined, configureCos(config))
    t.after(async () => {
        await app.close()
        await db.close()
    })
    await initializeDatabase(db)
    const identity = {
        issuer: 'https://login.test',
        subject: 'subject',
        name: '小满',
        avatarUrl: 'https://login.test/photo',
    }
    const user = await syncIdentity(db, identity)
    const token = (await issueToken(db, user)).accessToken
    const me = testClient(app, token)
    const friend = testClient(app, (await issueToken(db, await sampleUser(db, '饭友'))).accessToken)
    const avatar = await jpeg(128, 128)
    await assert.rejects(testClient(app, 'invalid').updateProfile({ avatar }), /unauthorized/)
    for (const invalid of [
        'https://img.example.org/abc',
        'data:image/jpeg;base64,/9j/',
        'data:image/jpeg;base64,' + 'A'.repeat(700000),
        await jpeg(2, 3),
        await jpeg(1025, 1025),
    ])
        await assert.rejects(me.updateProfile({ avatar: invalid }), /invalid_avatar/)
    for (const payload of [
        {},
        { avatarPath: 'avatars/stolen.jpg' },
        { avatar, userId: user },
        { avatar, displayName: ' ' },
    ])
        assert.equal(
            (
                await app.inject({
                    method: 'PUT',
                    url: '/v1/me/profile',
                    headers: { authorization: 'Bearer ' + token },
                    payload,
                })
            ).statusCode,
            400,
        )
    assert.equal(uploads.length, 0)
    fail = true
    await assert.rejects(
        me.updateProfile({ displayName: '不应生效', avatar }),
        /avatar_upload_failed/,
    )
    assert.equal((await me.me()).displayName, identity.name)
    assert.equal((await me.me()).avatarUrl, identity.avatarUrl)
    fail = false
    const saved = await me.updateProfile({ avatar, displayName: '新昵称' })
    assert.equal(uploads.length, 1)
    const uploaded = uploads[0]!
    assert.equal(uploaded.Bucket, config.COS_BUCKET)
    assert.equal(uploaded.Region, config.COS_REGION)
    assert.equal(uploaded.ContentType, 'image/jpeg')
    assert.ok(Buffer.isBuffer(uploaded.Body))
    const info = await sharp(uploaded.Body).metadata()
    assert.equal(info.width, 128)
    assert.equal(info.exif, undefined)
    assert.match(uploaded.Key, /^fan\/avatars\/[\da-f-]{36}\.jpg$/)
    const path = saved.avatarPath
    assert.ok(path)
    assert.match(path, /^avatars\/[\da-f-]{36}\.jpg$/)
    assert.equal(uploaded.Key, 'fan/' + path)
    assert.equal(saved.imageBaseUrl, 'https://img.example.org/fan/')
    assert.equal(saved.avatarUrl, 'https://img.example.org/' + uploaded.Key)
    assert.match(saved.avatarUrl!, /^https:\/\/img\.example\.org\/fan\/avatars\//)
    assert.deepEqual(await me.me(), saved)
    await syncIdentity(db, identity)
    assert.deepEqual(await me.me(), saved)
    assert.deepEqual(
        (await db.query('SELECT avatar_path,avatar_url FROM users WHERE id=$1', [user])).rows,
        [{ avatar_path: path, avatar_url: null }],
    )
    const raw = await app.inject({ url: '/v1/me', headers: { authorization: 'Bearer ' + token } })
    assert.deepEqual(raw.json(), {
        id: user,
        displayName: '新昵称',
        preferredRouteMode: 'driving',
        imageBaseUrl: saved.imageBaseUrl,
        avatarPath: path,
    })
    assert.equal((await friend.add(user)).avatarUrl, saved.avatarUrl)
    const plan = await me.create({ title: '晚饭', mealPlace: { placeName: '餐厅' } })
    await saveTravel(db, plan.id, user, 'walking', 60)
    process.env.IMAGE_BASE_URL = 'https://cdn.example.org/photos/'
    const url = process.env.IMAGE_BASE_URL + path
    assert.equal((await me.me()).avatarUrl, url)
    assert.equal((await friend.friends())[0]?.avatarUrl, url)
    assert.deepEqual((await me.plans()).created[0]?.participantAvatarUrls, [url])
    assert.equal((await me.detail(plan.id)).members?.[0]?.avatarUrl, url)
    assert.equal((await me.travelTimes(plan.id, plan.selectedOptionId!))[0]?.avatarUrl, url)
    assert.equal((await me.updateProfile({ displayName: '改名' })).avatarUrl, url)
    assert.equal(uploads.length, 1)
    const prefix = 'data:image/jpeg;base64,'
    const limit = 1024 * 1024
    const padded = Buffer.alloc(limit + 1)
    Buffer.from(avatar.slice(prefix.length), 'base64').copy(padded)
    await assert.rejects(
        me.updateProfile({ avatar: prefix + padded.toString('base64') }),
        /invalid_avatar/,
    )
    const next = await me.updateProfile({
        avatar: prefix + padded.subarray(0, limit).toString('base64'),
    })
    assert.notEqual(next.avatarPath, saved.avatarPath)
    assert.equal(next.displayName, '改名')
})

test('avatar migration enforces the avatars directory and preserves provider URLs', async (t) => {
    const migration = await readFile(
        new URL('../migrations/006-avatar-path.sql', import.meta.url),
        'utf8',
    )
    const db = new PGlite()
    t.after(() => db.close())
    const path = 'avatars/82a2de12-f7a4-4e85-936b-fa6bc3456789.jpg'
    await db.exec(
        'CREATE TABLE users (avatar_url text, CHECK (avatar_url IS NULL OR length(avatar_url) > 0))',
    )
    await db.query("INSERT INTO users (avatar_url) VALUES ('https://login.example.org/photo')")
    await db.exec(migration)
    await db.exec(`ALTER TABLE users DROP COLUMN avatar_path;
        ALTER TABLE users ADD COLUMN avatar_path text CHECK (avatar_path IS NULL OR
          (avatar_url IS NULL AND avatar_path ~ '^fan/avatar/[0-9a-f-]{36}[.]jpg$'));`)
    await db.exec(migration)
    await db.query('INSERT INTO users (avatar_path) VALUES ($1)', [path])
    await db.exec(migration)
    await assert.rejects(
        db.query('INSERT INTO users (avatar_path) VALUES ($1)', [
            path.replace('avatars/', 'avatar/'),
        ]),
    )
    assert.deepEqual(
        (await db.query('SELECT avatar_path,avatar_url FROM users ORDER BY avatar_path NULLS LAST'))
            .rows,
        [
            { avatar_path: path, avatar_url: null },
            { avatar_path: null, avatar_url: 'https://login.example.org/photo' },
        ],
    )
    await assert.rejects(db.query("INSERT INTO users (avatar_url) VALUES ('')"))
    await assert.rejects(db.query('INSERT INTO users (avatar_path) VALUES ($1)', ['fan/' + path]))
})
