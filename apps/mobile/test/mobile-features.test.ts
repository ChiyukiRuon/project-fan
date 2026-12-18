import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { PlanSummary } from '@fan/contracts'
import { groupPlans, projectToStaticMap } from '@fan/core'
import { NAV_ITEMS, NAV_TABS, getPlanList, swipedPlanTab } from '../src/navigation.ts'
import { mapPoint } from '../src/geo.ts'
import { invitationToken } from '../src/invite-link.ts'

const id = '432ec821-3178-4f48-a3e4-94ee4443754e'
const token = id + '.' + '351b733a-59e0-4052-aceb-fef53122aad9'

test('the center action opens creation and is not a navigation destination', () => {
    assert.equal(NAV_ITEMS[2].id, 'new')
    assert.deepEqual(
        NAV_TABS.map((tab) => tab.id),
        ['home', 'pending', 'friends', 'account'],
    )
})

test('horizontal swipes switch plan tabs but small or vertical movements do not', () => {
    assert.equal(swipedPlanTab(-90, 8), 'history')
    assert.equal(swipedPlanTab(90, -8), 'home')
    assert.equal(swipedPlanTab(-12, 0), undefined)
    assert.equal(swipedPlanTab(60, 100), undefined)
})

test('both plan tabs keep the upcoming banner without duplicating it in either list', () => {
    const next: PlanSummary = {
        id,
        title: '晚饭',
        status: 'confirmed',
        version: 1,
        timeZone: 'Asia/Shanghai',
        mealAt: new Date(Date.now() + 86400000).toISOString(),
        meetingAt: null,
        mealPlace: null,
        meetingPlace: null,
        selectedOptionId: null,
        outcome: null,
    }
    const draft = { ...next, id: 'draft', mealAt: null, status: 'draft' } as const
    const cancelled = {
        ...next,
        id: 'cancelled',
        status: 'cancelled',
        outcome: 'cancelled',
    } as const
    const completed = { ...next, id: 'done', status: 'completed', outcome: 'completed' } as const
    const invitation = { ...next, id: 'invite' }
    const groups = groupPlans({
        created: [next, cancelled],
        joined: [draft],
        past: [completed],
        pending: [invitation],
    })
    assert.deepEqual(getPlanList(groups, 'home'), { next, plans: [draft] })
    assert.deepEqual(getPlanList(groups, 'history'), { next, plans: [completed, cancelled] })
    assert.deepEqual(getPlanList(groups, 'pending'), { next: undefined, plans: [invitation] })
    const active = { ...next, id: 'active', mealAt: new Date(Date.now() - 3600000).toISOString() }
    const during = groupPlans({
        created: [next],
        joined: [active],
        past: [completed],
        pending: [invitation],
    })
    assert.deepEqual(getPlanList(during, 'home'), { next: active, plans: [next] })
    assert.deepEqual(getPlanList(during, 'history'), { next: active, plans: [completed] })
})

test('both app links and pasted Web invitations preserve the two-part token', () => {
    for (const prefix of [
        'https://fan.example/invite',
        'http://127.0.0.1:5173/invite',
        'top.chiyukiruon.fan://invite',
    ]) {
        assert.equal(invitationToken(' ' + prefix + '#' + token + ' '), token)
    }
})

test('HarmonyOS verifies only the invitation path and preserves the invitation fragment', () => {
    const manifest = new URL('../harmony/entry/src/main/module.json5', import.meta.url)
    const skills = JSON.parse(readFileSync(manifest, 'utf8')).module.abilities[0].skills
    const verified = skills.filter((skill: { domainVerify?: boolean }) => skill.domainVerify)
    assert.equal(verified.length, 1)
    assert.ok(verified[0].entities.includes('entity.system.browsable'))
    assert.ok(verified[0].actions.includes('ohos.want.action.viewData'))
    assert.deepEqual(verified[0].uris, [
        { scheme: 'https', host: 'fan-test.chiyukiruon.top', path: 'invite' },
    ])
    assert.equal(invitationToken('https://fan-test.chiyukiruon.top/invite#' + token), token)
    const file = new URL('../../web/public/.well-known/applinking.json', import.meta.url)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {
        applinking: { apps: [{ appIdentifier: '6917624465571972272' }] },
    })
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
        AMAP_HARMONY_KEY: 'harmony789',
    }
    const read = (platform: string, overrides = {}) =>
        execFileSync(process.execPath, [script, platform], {
            encoding: 'utf8',
            env: { ...env, ...overrides },
        })
    assert.equal(read('android'), env.AMAP_ANDROID_KEY)
    assert.equal(read('ios'), env.AMAP_IOS_KEY)
    assert.equal(read('harmony'), env.AMAP_HARMONY_KEY)
    assert.equal(read('harmony', { AMAP_HARMONY_KEY: '' }), '')
    assert.equal(read('android', { AMAP_ANDROID_KEY: '' }), '')
    assert.equal(read('ios', { AMAP_IOS_KEY: '' }), '')
})
