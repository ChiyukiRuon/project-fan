import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import test from 'node:test'
import writeAbout from '../scripts/about.cjs'
import { shouldPopPage } from '../src/navigation.ts'
import { availableUpdate, checkForUpdate, github, mirror } from '../src/updates.ts'

const current = { version: '0.9.1', build: 12 }

test('a rightward swipe from the left edge finishes by distance or velocity, and reversals cancel it', () => {
    assert.equal(shouldPopPage(130, 0, 390), true)
    assert.equal(shouldPopPage(130, 0, 768), false)
    assert.equal(shouldPopPage(32, 800, 390), true)
    assert.equal(shouldPopPage(8, 800, 390), false)
    assert.equal(shouldPopPage(80, 240, 390), false)
    assert.equal(shouldPopPage(210, -700, 390), false)
    assert.equal(shouldPopPage(-80, -800, 390), false)
})

test('the bundled version follows the shared build configuration and licenses match the platform', () => {
    const config = parseEnv(readFileSync(new URL('../version.xcconfig', import.meta.url), 'utf8'))
    for (const harmony of [false, true]) {
        writeAbout(harmony)
        const file = harmony ? 'about.harmony.json' : 'about.json'
        const app = JSON.parse(readFileSync(new URL('../build/' + file, import.meta.url), 'utf8'))
        assert.equal(app.version, config.MARKETING_VERSION)
        assert.equal(app.build, Number(config.CURRENT_PROJECT_VERSION))
        const names = new Set(app.licenses.map((item: { name: string }) => item.name))
        assert.equal(names.size, app.licenses.length)
        assert.ok(names.has('heroui-native'))
        assert.equal(names.has('react-native-keychain'), !harmony)
        assert.equal(names.has('@react-native-oh/react-native-harmony'), harmony)
        for (const item of app.licenses) assert.ok(item.version && item.text.trim())
    }
})

test('updates compare numeric versions before build numbers and support both tag formats', () => {
    assert.deepEqual(availableUpdate(current, { tag_name: 'v0.10.0', assets: [] }), {
        label: '0.10.0',
        url: github + '/releases/tag/v0.10.0',
    })
    assert.equal(
        availableUpdate(current, {
            tag_name: '0.8.2',
            assets: [{ name: 'Fan-0.8.2-99-android-lan.apk' }],
        }),
        null,
    )
    for (const suffix of ['android-lan.apk', 'ios-unsigned.ipa', 'harmony-unsigned.hap']) {
        const release = { tag_name: '0.9.1', assets: [{ name: 'Fan-0.9.1-13-' + suffix }] }
        assert.deepEqual(availableUpdate(current, release), {
            label: '0.9.1（13）',
            url: github + '/releases/tag/0.9.1',
        })
        assert.equal(availableUpdate({ ...current, build: 13 }, release), null)
    }
})

test('unrelated assets and prerelease tags do not prompt updates', () => {
    const assets = [{ name: 'Fan-0.9.0-20-android-lan.apk' }, { name: 'Fan-0.9.1-25-debug.zip' }]
    assert.equal(availableUpdate(current, { tag_name: 'v0.9.1', assets }), null)
    assert.throws(
        () => availableUpdate(current, { tag_name: 'v1.0.0-rc.1', assets }),
        /invalid_release/,
    )
})

const apk = {
    name: 'Fan-0.10.0-13-android-lan.apk',
    size: 150000000,
    digest: 'sha256:' + 'b'.repeat(64),
    browser_download_url: 'https://example.org/untrusted.apk',
}
const release = { tag_name: 'v0.10.0', assets: [apk, { name: 'Fan-0.10.0-14-ios-unsigned.ipa' }] }
const api = 'https://api.github.com/repos/ChiyukiRuon/project-fan/releases/latest'

test('Android pins the APK URLs to the project and ignores other platforms and untrusted links', () => {
    const url = github + '/releases/download/v0.10.0/' + apk.name
    const update = availableUpdate(current, release, true)
    assert.deepEqual(update?.apk, {
        build: 13,
        version: '0.10.0',
        size: apk.size,
        sha256: 'b'.repeat(64),
        urls: [url, mirror + url],
    })
    assert.equal(update?.url, github + '/releases/tag/v0.10.0')
    for (const asset of [
        { ...apk, digest: 'sha256:invalid' },
        { ...apk, name: 'Fan-0.10.0-12-android-lan.apk' },
        { ...apk, name: 'Fan-0.9.1-13-android-lan.apk' },
        { ...apk, size: 900000000 },
    ]) {
        const fallback = availableUpdate(current, { ...release, assets: [asset] }, true)
        assert.equal(fallback?.apk, undefined)
        assert.equal(fallback?.url, update?.url)
    }
})

test('both routes start without credentials and the first valid release cancels the slower request', async (t) => {
    for (const fast of [api, mirror + api]) {
        let cancelled = false
        const calls: string[] = []
        const request = t.mock.method(
            globalThis,
            'fetch',
            async (url: string, init: RequestInit) => {
                calls.push(url)
                assert.equal(init.credentials, 'omit')
                if (url === fast) return Response.json(release)
                return new Promise((_, reject) =>
                    init.signal!.addEventListener('abort', () => {
                        cancelled = true
                        reject(Error('cancelled'))
                    }),
                )
            },
        )
        const result = await checkForUpdate(current, new AbortController().signal, true)
        assert.equal(result.apk?.build, 13)
        assert.deepEqual(calls, [api, mirror + api])
        assert.equal(cancelled, true)
        request.mock.restore()
    }
})

test('a malformed mirror or unavailable origin cannot win the race and non-Android uses the release page', async (t) => {
    for (const bad of [
        new Response('<html/>'),
        Response.json({ ...release, draft: true }),
        new Response(null, { status: 404 }),
    ]) {
        const request = t.mock.method(globalThis, 'fetch', async (url: string) => {
            if (url === (bad.status === 404 ? api : mirror + api)) return bad
            await new Promise((resolve) => setImmediate(resolve))
            return Response.json(release)
        })
        const result = await checkForUpdate(current, new AbortController().signal)
        assert.equal(result.url, github + '/releases/tag/v0.10.0')
        assert.equal(result.apk, undefined)
        request.mock.restore()
    }
})

test('the public release check handles missing releases and errors separately', async (t) => {
    const signal = new AbortController().signal
    const request = t.mock.method(
        globalThis,
        'fetch',
        async () => new Response(null, { status: 404 }),
    )
    assert.deepEqual(await checkForUpdate(current, signal), { message: '暂未找到公开的正式版本' })
    request.mock.mockImplementation(async () => new Response(null, { status: 403 }))
    await assert.rejects(checkForUpdate(current, signal), /release_unavailable/)
    request.mock.mockImplementation(async () => Response.json({ tag_name: 'v0.9.1', assets: [] }))
    assert.deepEqual(await checkForUpdate(current, signal), { message: '当前已是最新版本' })
})

test('leaving the page cancels both update requests', async (t) => {
    const controller = new AbortController()
    let aborted = 0
    t.mock.method(
        globalThis,
        'fetch',
        (_: string, init: RequestInit) =>
            new Promise((_, reject) =>
                init.signal!.addEventListener('abort', () => {
                    aborted++
                    reject(Error('aborted'))
                }),
            ),
    )
    const checking = checkForUpdate(current, controller.signal)
    controller.abort()
    await assert.rejects(checking)
    assert.equal(aborted, 2)
})
