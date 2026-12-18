import test from 'node:test'
import assert from 'node:assert/strict'
import { uploadPhotoBatch } from '../../../packages/hooks/src/photo-batch.ts'

test('multi-select processes one photo at a time and keeps successes around failed items', async () => {
    const events: string[] = []
    const result = await uploadPhotoBatch(
        ['a', 'b', 'c', 'd'],
        async (id) => {
            events.push('prepare ' + id)
            if (id === 'b') throw new Error('photo_too_large')
            const data = new FormData()
            data.set('id', id)
            return data
        },
        async (data) => {
            const id = data.get('id')
            events.push('upload ' + id)
            if (id === 'c') throw new Error('photo_upload_failed')
        },
        async (id) => {
            events.push('release ' + id)
            if (id === 'c') throw new Error('cleanup')
        },
    )
    assert.equal(result.uploaded, 2)
    assert.match(result.message, /已上传 2 张，2 张未上传.*32 MB/)
    assert.deepEqual(events, [
        'prepare a',
        'upload a',
        'release a',
        'prepare b',
        'release b',
        'prepare c',
        'upload c',
        'release c',
        'prepare d',
        'upload d',
        'release d',
    ])
})

test('archiving during a batch stops new uploads and releases all picker handles', async () => {
    const prepared: number[] = []
    const released: number[] = []
    const result = await uploadPhotoBatch(
        [1, 2, 3],
        async (n) => {
            prepared.push(n)
            return new FormData()
        },
        async () => {
            throw new Error('plan_archived')
        },
        async (n) => {
            released.push(n)
        },
    )
    assert.deepEqual(prepared, [1])
    assert.deepEqual(released, [1, 2, 3])
    assert.match(result.message, /已归档/)
})

test('cancelling a picker is silent', async () => {
    assert.deepEqual(
        await uploadPhotoBatch(
            [],
            async () => assert.fail(),
            async () => assert.fail(),
        ),
        { uploaded: 0, message: '' },
    )
})
