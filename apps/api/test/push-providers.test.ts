import { test } from 'node:test'
import assert from 'node:assert/strict'
import { constants, generateKeyPairSync, verify } from 'node:crypto'
import { apple, firebase, huawei } from '../src/modules/push/providers.ts'
import type { Message } from '../src/modules/push/message.ts'

const sample: Message = {
    id: 'delivery',
    planId: 'plan',
    endpoint: 'endpoint',
    kind: 'invite',
    event: 'alert',
    body: '邀请',
    expires: Math.floor(Date.now() / 1000) + 300,
}
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const private_key = rsa.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
function parts(value: string) {
    const [header, claims, signature] = value.split('.')
    return {
        data: Buffer.from(header + '.' + claims),
        signature: Buffer.from(signature!, 'base64url'),
        claims: JSON.parse(Buffer.from(claims!, 'base64url').toString()),
    }
}

test('APNs signs ES256 and distinguishes alerts, remote starts, updates and ends', async () => {
    const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    const calls: { headers: Record<string, string>; body: any }[] = []
    const send = apple(
        pair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
        'key',
        'team',
        'bundle',
        async (headers, body) => {
            calls.push({ headers, body })
            return { status: calls.length === 4 ? 410 : 200 }
        },
    )
    assert.equal(await send(sample), 'sent')
    const { data, signature, claims } = parts(calls[0]!.headers.authorization!.slice(7))
    assert.ok(verify('sha256', data, { key: pair.publicKey, dsaEncoding: 'ieee-p1363' }, signature))
    assert.equal(claims.iss, 'team')
    assert.equal(calls[0]!.headers['apns-topic'], 'bundle')
    assert.equal(calls[0]!.body.aps.alert.body, '邀请')
    const state = {
        status: 'confirmed',
        mealAt: sample.expires,
        meetingAt: null,
        travelSeconds: [],
        version: 2,
    }
    for (const event of ['start', 'update', 'end'] as const) {
        assert.equal(
            await send({ ...sample, state, event, proof: 'signed' }),
            event === 'end' ? 'invalid' : 'sent',
        )
        const { headers, body } = calls.at(-1)!
        assert.equal(headers['apns-topic'], 'bundle.push-type.liveactivity')
        assert.equal(body.aps.event, event)
        assert.deepEqual(body.aps['content-state'], state)
        assert.ok(Buffer.byteLength(JSON.stringify(body)) < 4096)
    }
    assert.equal(calls[1]!.body.aps['input-push-token'], 1)
    assert.deepEqual(calls[1]!.body.aps.attributes, {
        planId: 'plan',
        subscriptionId: 'delivery',
        proof: 'signed',
    })
    assert.ok(calls[3]!.body.aps['dismissal-date'] < calls[3]!.body.aps.timestamp)
})

test('FCM uses a cached OAuth credential, FID targeting and data-only activity updates', async () => {
    let authorizations = 0
    const send = firebase(
        { private_key, private_key_id: 'key', client_email: 'email', project_id: 'fan' },
        async (url, init) => {
            if (String(url).includes('oauth2')) {
                authorizations++
                const { data, signature, claims } = parts(
                    (init!.body as URLSearchParams).get('assertion')!,
                )
                assert.ok(verify('sha256', data, rsa.publicKey, signature))
                assert.equal(claims.iss, 'email')
                return Response.json({ access_token: 'access', expires_in: 3600 })
            }
            assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer access')
            const { message } = JSON.parse(String(init?.body))
            assert.equal(message.fid, 'endpoint')
            if (message.data.event === 'alert') {
                assert.equal(message.notification.body, '邀请')
                return Response.json({ name: 'success' })
            }
            assert.equal(message.notification, undefined)
            return Response.json(
                { error: { details: [{ errorCode: 'UNREGISTERED' }] } },
                { status: 404 },
            )
        },
    )
    assert.equal(await send(sample), 'sent')
    assert.equal(await send({ ...sample, event: 'end' }), 'invalid')
    assert.equal(authorizations, 1)
})

test('HarmonyOS Push Kit signs PS256 and checks application results even for HTTP 200', async () => {
    const codes = ['80000000', '80000001', '80300007', '80300011']
    const credentials = { private_key, key_id: 'key', sub_account: 'account', project_id: 'fan' }
    assert.throws(() => huawei(credentials, 'other', true), /does not match/)
    const send = huawei(credentials, undefined, true, undefined, async (url, init) => {
        assert.equal(url, 'https://push-api.cloud.huawei.com/v3/fan/messages:send')
        const headers = new Headers(init?.headers)
        const { data, signature, claims } = parts(headers.get('authorization')!.slice(7))
        assert.ok(
            verify(
                'sha256',
                data,
                {
                    key: rsa.publicKey,
                    padding: constants.RSA_PKCS1_PSS_PADDING,
                    saltLength: 32,
                },
                signature,
            ),
        )
        assert.equal(claims.iss, 'account')
        assert.equal(headers.get('push-type'), '0')
        const body = JSON.parse(String(init?.body))
        assert.equal(body.pushOptions.testMessage, true)
        assert.equal('category' in body.payload.notification, false)
        assert.deepEqual(body.payload.notification.clickAction, {
            actionType: 0,
            data: { id: sample.id, planId: sample.planId, kind: sample.kind },
        })
        assert.deepEqual(body.target.token, ['endpoint'])
        return Response.json({ code: codes.shift() })
    })
    for (const result of ['sent', 'retry', 'invalid', 'failed'])
        assert.equal(await send(sample), result)
})

test('HarmonyOS applies approved categories per notification group', async () => {
    const categories: (string | undefined)[] = []
    const send = huawei(
        { private_key, key_id: 'key', sub_account: 'account' },
        'fan',
        true,
        { invitations: 'SUBSCRIPTION', changes: 'WORK' },
        async (_, init) => {
            categories.push(JSON.parse(String(init?.body)).payload.notification.category)
            return Response.json({ code: '80000000' })
        },
    )
    for (const kind of ['invite', 'confirmed', 'changed', 'cancelled', 'reminder'])
        assert.equal(await send({ ...sample, kind }), 'sent')
    assert.deepEqual(categories, ['SUBSCRIPTION', 'WORK', 'WORK', 'WORK', undefined])
})
