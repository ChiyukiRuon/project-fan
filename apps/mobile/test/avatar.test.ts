import test from 'node:test'
import assert from 'node:assert/strict'
import { avatarCrop, avatarFrame, prepareAvatar } from '@fan/core'

test('avatar crops start centered and preserve the center when zooming', () => {
    const landscape = { uri: '', width: 1200, height: 800 }
    const initial = avatarCrop(landscape, 1)
    assert.deepEqual(initial, { x: 200, y: 0, size: 800 })
    const moved = avatarCrop(landscape, 1, initial, avatarFrame / 8, 10)
    assert.deepEqual(moved, { x: 100, y: 0, size: 800 })
    assert.deepEqual(avatarCrop(landscape, 2, moved), { x: 300, y: 200, size: 400 })
})

test('portrait crops stay inside the source after dragging and zooming out', () => {
    const portrait = { uri: '', width: 601, height: 1000 }
    const start = avatarCrop(portrait, 4)
    const edge = avatarCrop(portrait, 4, start, 999, -999)
    assert.deepEqual(edge, { x: 0, y: 850, size: 150 })
    assert.deepEqual(avatarCrop(portrait, 1, edge), { x: 0, y: 399, size: 601 })
    assert.equal(avatarCrop({ ...portrait, width: 1 }, 4).size, 1)
})

test('the avatar is encoded before upload and retries from the original crop until at most 1 MiB', async () => {
    const image = { uri: 'source', width: 1536, height: 1280 }
    const crop = avatarCrop(image, 1)
    const sizes: number[] = []
    const encoded = (bytes: number) =>
        'data:image/jpeg;base64,' + Buffer.alloc(bytes).toString('base64')
    const limit = 1024 * 1024
    const result = await prepareAvatar(image, crop, async (source, area, side) => {
        assert.equal(source, image)
        assert.equal(area, crop)
        sizes.push(side)
        return encoded(side === 1024 ? limit + 1 : limit)
    })
    assert.deepEqual(sizes, [1024, 768])
    assert.equal(result, encoded(limit))
})
