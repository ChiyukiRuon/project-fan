import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import COS from 'cos-nodejs-sdk-v5'
import sharp from 'sharp'
import { groupPlans, planPermissions, upcoming } from '@fan/core'
import { buildApp } from '../src/app.ts'
import { initializeDatabase } from '../src/db.ts'
import { sampleUser } from '../src/fixtures.ts'
import { issueToken } from '../src/modules/auth/tokens.ts'
import { configureCos } from '../src/shared/images.ts'
import { testClient } from './test-client.ts'

test('members can upload during and after meals and keep read access after archive or cancellation', async (t) => {
    const db = new PGlite()
    const images = configureCos({
        IMAGE_BASE_URL: 'https://img.example.org/fan/',
        COS_BUCKET: 'fan-test-1234567890',
        COS_REGION: 'ap-shanghai',
        COS_SECRET_ID: 'test-id',
        COS_SECRET_KEY: 'test-secret',
    })!
    const saved: COS.PutObjectParams[] = []
    const removed: string[] = []
    let onSave: (key: string) => Promise<void> = async () => {}
    t.mock.method(COS.prototype, 'putObject', async (params: COS.PutObjectParams) => {
        await onSave(params.Key)
        saved.push(params)
    })
    t.mock.method(COS.prototype, 'deleteObject', async ({ Key }: COS.DeleteObjectParams) => {
        removed.push(Key)
    })
    const app = buildApp(db, undefined, undefined, [], undefined, images)
    t.after(async () => {
        await app.close()
        await db.close()
    })
    await initializeDatabase(db)
    const account = async (name: string) =>
        testClient(app, (await issueToken(db, await sampleUser(db, name))).accessToken)
    const host = await account('发起人')
    const guest = await account('饭友')
    const pending = await account('待加入')
    const outsider = await account('路人')
    const guestId = (await guest.me()).id
    const pendingId = (await pending.me()).id
    await host.add(guestId)
    await host.add(pendingId)
    const mealPlace = { placeName: '小馆' }
    const later = await host.create({ title: '晚饭', mealPlace, mealAt: '2099-12-01T18:00:00Z' })
    const plan = await host.create({
        title: '午饭',
        mealPlace,
        mealAt: '2099-12-01T12:00:00Z',
        inviteeIds: [guestId, pendingId],
    })
    assert.deepEqual((await host.detail(plan.id)).photos, [])
    await db.exec('DROP TABLE plan_photos')
    await db.exec(
        await readFile(new URL('../migrations/007-plan-photos.sql', import.meta.url), 'utf8'),
    )
    await db.exec(
        await readFile(new URL('../migrations/008-original-photos.sql', import.meta.url), 'utf8'),
    )
    await db.query('INSERT INTO plan_photos(id,plan_id,user_id) VALUES ($1,$2,$3)', [
        crypto.randomUUID(),
        later.id,
        (await host.me()).id,
    ])
    await db.exec(
        await readFile(new URL('../migrations/009-photo-previews.sql', import.meta.url), 'utf8'),
    )
    // 未生成预览的记录不能把原图当作长期有效的预览。
    assert.deepEqual((await host.detail(later.id)).photos, [])
    await db.query('DELETE FROM plan_photos WHERE plan_id=$1', [later.id])
    const current = await guest.act(plan, { kind: 'respond', response: 'accepted' })
    async function photo(width: number) {
        const jpeg = await sharp({
            create: { width, height: 550, channels: 3, background: 'orange' },
        })
            .withExif({ IFD0: { Artist: 'private' } })
            .jpeg()
            .toBuffer()
        return jpeg
    }
    const original = await photo(4032)
    const preview = await sharp(original).resize(1536).jpeg().toBuffer()
    const thumbnail = await sharp(original).resize(256).jpeg().toBuffer()
    const jpeg = (bytes: Buffer) => new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' })
    function upload(bytes: Buffer) {
        const form = new FormData()
        form.append(
            'photo',
            new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }),
            'photo',
        )
        form.append('preview', jpeg(preview), 'preview.jpg')
        form.append('thumbnail', jpeg(thumbnail), 'thumbnail.jpg')
        return form
    }
    const data = upload(original)
    assert.equal(
        planPermissions(await host.detail(plan.id), (await host.me()).id).uploadPhoto,
        false,
    )
    await assert.rejects(host.uploadPlanPhoto(plan.id, data), /plan_not_started/)
    await db.query("UPDATE plans SET meal_at=now()-interval '1 hour' WHERE id=$1", [plan.id])
    assert.equal(upcoming(groupPlans(await host.plans()))?.id, plan.id)
    await assert.rejects(pending.uploadPlanPhoto(plan.id, data), /accept_first/)
    await assert.rejects(outsider.uploadPlanPhoto(plan.id, data), /plan_not_found/)
    const missing = upload(original)
    missing.delete('thumbnail')
    const duplicate = upload(original)
    duplicate.append('preview', jpeg(preview))
    const oversized = upload(original)
    oversized.set('thumbnail', jpeg(await sharp(original).resize(257).jpeg().toBuffer()))
    const wrongFormat = upload(original)
    wrongFormat.set('preview', jpeg(await sharp(preview).png().toBuffer()))
    const truncated = upload(original)
    truncated.set('preview', jpeg(preview.subarray(0, preview.length - 100)))
    const tooLarge = upload(original)
    tooLarge.set('thumbnail', jpeg(Buffer.alloc(256 * 1024 + 1)))
    await assert.rejects(guest.uploadPlanPhoto(plan.id, tooLarge), /photo_too_large/)
    for (const invalid of [
        missing,
        duplicate,
        oversized,
        wrongFormat,
        truncated,
        upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')),
        upload(Buffer.from([0xff, 0xd8, 0xff])),
        new FormData(),
    ]) {
        await assert.rejects(guest.uploadPlanPhoto(plan.id, invalid), /invalid_photo/)
    }
    assert.equal(saved.length, 0)
    onSave = async (key) => {
        if (key.startsWith('fan/photos/previews/')) throw new Error('private')
    }
    await assert.rejects(host.uploadPlanPhoto(plan.id, data), /photo_upload_failed/)
    assert.deepEqual((await host.detail(plan.id)).photos, [])
    assert.equal(saved.length, 2)
    assert.equal(removed.length, 3)
    assert.ok(saved.every(({ Key }) => removed.includes(Key)))
    saved.length = 0
    removed.length = 0
    onSave = async () => {}
    const first = await guest.uploadPlanPhoto(plan.id, data)
    assert.equal(first.userId, guestId)
    assert.equal(saved[0]?.ACL, 'private')
    assert.equal(saved[0]?.Key, 'fan/photos/originals/' + first.id + '.jpg')
    assert.equal(saved[0]?.ContentType, 'image/jpeg')
    assert.deepEqual(saved[0]?.Body, original)
    assert.equal(saved[0]?.CacheControl, 'private, no-store')
    assert.ok(first.originalUrl && first.downloadUrl)
    const url = new URL(first.originalUrl)
    const download = new URL(first.downloadUrl)
    assert.equal(download.pathname, url.pathname)
    assert.equal(
        download.searchParams.get('response-content-disposition'),
        'attachment; filename="fan-' + first.id + '.jpg"',
    )
    assert.equal(download.searchParams.get('q-url-param-list'), 'response-content-disposition')
    assert.notEqual(download.searchParams.get('q-signature'), url.searchParams.get('q-signature'))
    assert.equal(saved.length, 3)
    assert.equal(saved[1]?.Key, 'fan/photos/previews/' + first.id + '.jpg')
    assert.equal(saved[2]?.Key, 'fan/photos/thumbnails/' + first.id + '.jpg')
    assert.deepEqual(saved[1]?.Body, preview)
    assert.deepEqual(saved[2]?.Body, thumbnail)
    for (const [index, link] of [first.originalUrl, first.url, first.thumbnailUrl].entries()) {
        const signed = new URL(link)
        assert.equal(signed.pathname, '/' + saved[index]?.Key)
        assert.equal(signed.searchParams.get('q-url-param-list'), '')
        assert.ok(signed.searchParams.get('q-signature'))
        assert.equal(saved[index]?.ACL, 'private')
        assert.equal(saved[index]?.ContentType, 'image/jpeg')
    }
    assert.notEqual(
        new URL(first.url).searchParams.get('q-signature'),
        url.searchParams.get('q-signature'),
    )
    assert.equal(url.pathname, '/' + saved[0]?.Key)
    assert.equal(url.protocol, 'https:')
    assert.ok(url.searchParams.get('q-signature'))
    const png = await sharp(original).png().toBuffer()
    const second = await host.uploadPlanPhoto(plan.id, upload(png))
    assert.ok(second.originalUrl)
    assert.equal(saved[3]?.Key, 'fan/photos/originals/' + second.id + '.png')
    assert.equal(saved[3]?.ContentType, 'image/png')
    assert.deepEqual(saved[3]?.Body, png)
    assert.equal(
        (await guest.detail(plan.id)).photos?.[0]?.originalUrl?.split('?')[0],
        second.originalUrl.split('?')[0],
    )
    const latest = (await guest.detail(plan.id)).photos![0]!
    assert.equal(new URL(latest.url).pathname, '/' + saved[4]?.Key)
    assert.equal(new URL(latest.thumbnailUrl).pathname, '/' + saved[5]?.Key)
    const ids = [second.id, first.id]
    assert.equal((await pending.detail(plan.id)).photos, undefined)
    assert.deepEqual(
        (await guest.detail(plan.id)).photos?.map((p) => p.id),
        ids,
    )
    assert.deepEqual((await host.detail(later.id)).photos, [])
    assert.equal((await host.detail(plan.id)).version, current.version)
    onSave = async () => {
        onSave = async () => {}
        await host.act(current, { kind: 'transition', status: 'completed' })
    }
    const duringCompletion = await guest.uploadPlanPhoto(plan.id, data)
    assert.equal(removed.length, 0)
    assert.equal(upcoming(groupPlans(await host.plans()))?.id, later.id)
    const ended = await host.detail(plan.id)
    assert.equal(planPermissions(ended, ended.ownerId).uploadPhoto, true)
    assert.equal(planPermissions(await guest.detail(plan.id), guestId).uploadPhoto, true)
    assert.deepEqual(
        ended.photos?.map((p) => p.id),
        [duringCompletion.id, ...ids],
    )
    await assert.rejects(pending.uploadPlanPhoto(plan.id, data), /plan_not_found/)
    const afterCompletion = await host.uploadPlanPhoto(plan.id, data)
    const guestPhoto = await guest.uploadPlanPhoto(plan.id, data)
    assert.ok(guestPhoto.originalUrl)
    const expected = [guestPhoto.id, afterCompletion.id, duringCompletion.id, ...ids]
    const beforeArchive = saved.length
    onSave = async () => {
        onSave = async () => {}
        await host.act(ended, { kind: 'transition', status: 'archived' })
    }
    await assert.rejects(guest.uploadPlanPhoto(plan.id, data), /plan_archived/)
    assert.deepEqual(
        removed.sort(),
        saved
            .slice(beforeArchive)
            .map(({ Key }) => Key)
            .sort(),
    )
    assert.equal(removed.length, 3)
    await assert.rejects(host.uploadPlanPhoto(plan.id, data), /plan_archived/)
    const archived = await guest.detail(plan.id)
    assert.equal(planPermissions(archived, guestId).uploadPhoto, false)
    assert.deepEqual(
        archived.photos?.map((p) => p.id),
        expected,
    )
    assert.equal(
        new URL(archived.photos![0]!.downloadUrl!).pathname,
        new URL(guestPhoto.originalUrl).pathname,
    )

    // 已归档的饭局也按各自的上传时间到期，与饭局时间无关。
    await db.query("UPDATE plan_photos SET created_at=now()-interval '72 hours' WHERE id=$1", [
        second.id,
    ])
    await db.query(
        "UPDATE plan_photos SET created_at=now()-interval '71 hours 58 minutes' WHERE id=$1",
        [first.id],
    )
    const photos = (await guest.detail(plan.id)).photos!
    const near = photos.find((p) => p.id === first.id)!
    assert.ok(near.originalUrl && near.downloadUrl)
    const deadline = Date.parse(near.createdAt) + 72 * 3600_000
    for (const link of [near.originalUrl, near.downloadUrl]) {
        const [start, end] = new URL(link).searchParams.get('q-sign-time')!.split(';').map(Number)
        assert.ok(end! * 1000 <= deadline && end! * 1000 >= deadline - 3000)
        assert.ok(end! - start! <= 120)
    }
    const expired = photos.find((p) => p.id === second.id)!
    assert.equal(expired.originalUrl, undefined)
    assert.equal(expired.downloadUrl, undefined)
    assert.ok(!JSON.stringify(expired).includes('/originals/'))
    assert.equal(new URL(expired.thumbnailUrl).pathname, '/' + saved[5]?.Key)
    assert.equal(new URL(expired.url).pathname, '/' + saved[4]?.Key)
    const previewDownload = new URL(expired.previewDownloadUrl)
    assert.equal(previewDownload.pathname, new URL(expired.url).pathname)
    assert.equal(
        previewDownload.searchParams.get('response-content-disposition'),
        'attachment; filename="fan-' + second.id + '.jpg"',
    )
    assert.ok(previewDownload.searchParams.get('q-signature'))
    assert.ok(photos.find((p) => p.id === guestPhoto.id)?.originalUrl)

    // 饭局结束前没人发过照片，也可以从历史详情上传第一张。
    await db.query("UPDATE plans SET meal_at=now()-interval '1 hour' WHERE id=$1", [later.id])
    await host.act(later, { kind: 'transition', status: 'completed' })
    const empty = await host.detail(later.id)
    assert.deepEqual(empty.photos, [])
    assert.equal(planPermissions(empty, empty.ownerId).uploadPhoto, true)
    const firstAfterEnd = await host.uploadPlanPhoto(later.id, data)
    assert.equal((await host.detail(later.id)).photos?.[0]?.id, firstAfterEnd.id)

    const other = await host.create({
        title: '取消的饭局',
        mealPlace,
        mealAt: '2099-12-02T11:00:00Z',
        inviteeIds: [guestId],
    })
    const joined = await guest.act(other, { kind: 'respond', response: 'accepted' })
    await db.query("UPDATE plans SET meal_at=now()-interval '1 hour' WHERE id=$1", [other.id])
    const shared = await guest.uploadPlanPhoto(other.id, data)
    assert.ok(shared.originalUrl)
    await host.act(joined, { kind: 'transition', status: 'cancelled' })
    await assert.rejects(host.uploadPlanPhoto(other.id, data), /plan_cancelled/)
    await assert.rejects(guest.uploadPlanPhoto(other.id, data), /plan_cancelled/)
    const cancelled = await guest.detail(other.id)
    assert.equal(planPermissions(cancelled, guestId).uploadPhoto, false)
    assert.equal(
        new URL(cancelled.photos![0]!.downloadUrl!).pathname,
        new URL(shared.originalUrl).pathname,
    )
    const groups = groupPlans(await guest.plans())
    assert.equal(
        groups.history.some((p) => p.id === other.id),
        true,
    )
    assert.equal(
        groups.joined.some((p) => p.id === other.id),
        false,
    )
    await host.act(cancelled, { kind: 'transition', status: 'archived' })
    assert.equal((await guest.detail(other.id)).photos?.[0]?.id, shared.id)
    assert.equal(
        groupPlans(await guest.plans()).history.some((p) => p.id === other.id),
        true,
    )
})
