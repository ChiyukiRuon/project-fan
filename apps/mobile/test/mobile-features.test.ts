import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { projectToStaticMap } from '@fan/core'
import { mapPoint } from '../src/geo.ts'
import { invitationToken } from '../src/invite-link.ts'

const id = '432ec821-3178-4f48-a3e4-94ee4443754e'
const token = id + '.' + '351b733a-59e0-4052-aceb-fef53122aad9'

test('both app links and pasted Web invitations preserve the two-part token', () => {
    for (const prefix of [
        'https://fan.example/invite',
        'http://127.0.0.1:5173/invite',
        'top.chiyukiruon.fan://invite',
    ]) {
        assert.equal(invitationToken(' ' + prefix + '#' + token + ' '), token)
    }
})

test('malformed links and login redirects cannot become invitations', () => {
    for (const address of [
        'top.chiyukiruon.fan://auth/callback',
        'https://fan.example/login',
        'javascript:alert(1)',
        'top.chiyukiruon.fan://invite.example',
    ]) {
        assert.equal(invitationToken(address + '#' + token), '')
    }
    for (const fragment of [id, token + '.' + id, token + '?a=b', '', id + 'X' + id]) {
        assert.equal(invitationToken('https://fan.example/invite#' + fragment), '')
    }
})

test('a tap on a scaled map is the inverse of marker projection at every supported zoom', () => {
    const center = { longitude: 121.4737, latitude: 31.2304 }
    for (let zoom = 3; zoom <= 17; zoom++) {
        for (const [x, y] of [
            [0, 1],
            [0.5, 0.5],
            [0.73, 0.24],
            [1, 0],
        ] as const) {
            const point = mapPoint(center, zoom, x, y)
            const { xPercent, yPercent } = projectToStaticMap(point, center, zoom)
            assert.ok(Math.abs(xPercent - 100 * x) < 1e-6)
            assert.ok(Math.abs(yPercent - 100 * y) < 1e-6)
        }
    }
})

test('build scripts emit only the matching native SDK key and allow static fallback', () => {
    const script = fileURLToPath(new URL('../scripts/map-key.mjs', import.meta.url))
    const env = {
        AMAP_KEY: 'server',
        AMAP_JS_KEY: 'browser',
        AMAP_ANDROID_KEY: 'android123',
        AMAP_IOS_KEY: 'ios456',
    }
    const read = (platform: string, overrides = {}) =>
        execFileSync(process.execPath, [script, platform], {
            encoding: 'utf8',
            env: { ...env, ...overrides },
        })
    assert.equal(read('android'), env.AMAP_ANDROID_KEY)
    assert.equal(read('ios'), env.AMAP_IOS_KEY)
    assert.equal(read('android', { AMAP_ANDROID_KEY: '' }), '')
    assert.equal(read('ios', { AMAP_IOS_KEY: '' }), '')
})
