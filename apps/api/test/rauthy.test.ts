import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { buildApp } from '../src/app.ts'
import { initializeDatabase } from '../src/db.ts'
import { configureRauthy } from '../src/modules/auth/rauthy.ts'
import { startProvider } from './oidc-provider.ts'

test('Rauthy configuration is optional and rejects partial or insecure settings', () => {
    assert.equal(configureRauthy({}), undefined)
    assert.throws(() => configureRauthy({ RAUTHY_CLIENT_ID: 'fan' }))
    assert.throws(() =>
        configureRauthy({
            RAUTHY_CLIENT_ID: 'fan',
            RAUTHY_ISSUER: 'http://sso.example.org/auth/v1',
        }),
    )
})

test('Rauthy code flow, browser binding, identity and session lifecycle', async (t) => {
    const origin = 'https://fan.example.org'
    const provider = await startProvider(origin, 'secret', true)
    const db = new PGlite()
    const app = buildApp(
        db,
        origin,
        undefined,
        configureRauthy({
            RAUTHY_ISSUER: provider.issuer,
            RAUTHY_CLIENT_ID: 'fan',
            RAUTHY_CLIENT_SECRET: 'secret',
        }),
    )
    t.after(async () => {
        await app.close()
        await provider.close()
        await db.close()
    })
    await initializeDatabase(db)
    const start = (from = origin) =>
        app.inject({
            url: '/v1/auth/rauthy/login',
            method: 'POST',
            headers: { origin: from },
        })
    async function authorize() {
        const response = await start()
        assert.equal(response.statusCode, 200, response.body)
        const pkce = response.cookies[0]!
        assert.ok(pkce.httpOnly && pkce.secure && pkce.sameSite === 'Lax')
        const url = new URL(response.json().url)
        assert.equal(url.searchParams.get('scope'), 'openid profile')
        assert.ok(!url.href.includes('secret'))
        const redirect = await fetch(url, { redirect: 'manual' })
        const callback = new URL(redirect.headers.get('location')!)
        const cookie = pkce.name + '=' + pkce.value
        return (value = cookie, path = callback.pathname + callback.search) =>
            app.inject({ url: path, headers: { cookie: value } })
    }
    async function signIn() {
        const complete = await authorize()
        const result = await complete()
        assert.equal(result.headers.location, '/?login=success')
        assert.equal(result.headers['cache-control'], 'no-store')
        const session = result.cookies.find((c) => c.name === '__Host-fan-session')!
        assert.ok(session.httpOnly && session.secure && session.sameSite === 'Lax')
        const cookie = session.name + '=' + session.value
        const status = await app.inject({ url: '/v1/auth/session', headers: { cookie } })
        const userId = status.json().userId
        assert.ok(userId)
        assert.deepEqual(status.json(), { rauthy: true, webOrigin: origin, userId })
        const headers = { cookie, 'x-fan-user': userId }
        const me = await app.inject({ url: '/v1/me', headers })
        assert.equal(me.json().id, userId)
        return { headers, profile: me.json(), complete }
    }
    const anonymous = await app.inject({
        url: '/v1/auth/session',
        headers: { host: 'other.example.org' },
    })
    assert.deepEqual(anonymous.json(), { rauthy: true, webOrigin: origin, userId: null })
    assert.equal((await start('https://other.example.org')).statusCode, 403)
    const finish = await authorize()
    assert.equal((await finish('__Host-fan-pkce=wrong')).headers.location, '/?login=failed')
    assert.equal(
        (await finish(undefined, '/v1/auth/rauthy/callback?state=wrong&code=x')).headers.location,
        '/?login=failed',
    )
    await db.exec('UPDATE oidc_logins SET expires_at=now()')
    assert.equal((await finish()).headers.location, '/?login=failed')
    for (const field of ['nonce', 'iss', 'aud', 'exp', 'signature']) {
        provider.profile.invalid = field
        const attempt = await authorize()
        assert.equal((await attempt()).headers.location, '/?login=failed', field)
    }
    assert.equal((await db.query('SELECT * FROM users')).rows.length, 0)
    provider.profile.invalid = ''
    const { profile, headers, complete } = await signIn()
    assert.equal(profile.displayName, '小满')
    assert.equal(profile.avatarUrl, provider.issuer + 'users/fan-user/picture/example')
    assert.equal(provider.pictureRequests(), 0)
    assert.equal((await complete()).headers.location, '/?login=failed')
    for (const bad of [
        { cookie: headers.cookie },
        { ...headers, 'x-fan-user': 'another-user' },
        { ...headers, authorization: 'Bearer invalid' },
        { ...headers, origin: 'https://other.example.org' },
    ])
        assert.equal((await app.inject({ url: '/v1/me', headers: bad })).statusCode, 401)
    const plan = await app.inject({
        method: 'POST',
        url: '/v1/plans',
        headers: { ...headers, origin },
        payload: { title: '晚饭' },
    })
    assert.equal(plan.statusCode, 201)
    const logout = (from: string) =>
        app.inject({
            method: 'POST',
            url: '/v1/auth/logout',
            headers: { ...headers, origin: from },
        })
    assert.equal((await logout('https://other.example.org')).statusCode, 403)
    assert.equal((await logout(origin)).statusCode, 204)
    assert.equal((await app.inject({ url: '/v1/me', headers })).statusCode, 401)
    provider.profile.name = '小满改名'
    provider.profile.userInfoUnavailable = true
    const again = await signIn()
    assert.deepEqual(again.profile, { ...profile, displayName: '小满改名' })
    assert.equal(
        (await app.inject({ url: '/v1/plans/' + plan.json().id, headers: again.headers }))
            .statusCode,
        200,
    )
    provider.profile.sub = 'different'
    provider.profile.userInfoUnavailable = false
    provider.profile.tokenPicture = 'https://cdn.example.org/avatar.png?v=2'
    const other = await signIn()
    assert.notEqual(other.profile.id, profile.id)
    assert.equal(other.profile.avatarUrl, provider.profile.tokenPicture)
    const added = await app.inject({
        url: '/v1/friends',
        method: 'POST',
        headers: other.headers,
        payload: { userId: profile.id },
    })
    assert.equal(added.json().avatarUrl, profile.avatarUrl)
    await app.inject({ url: '/v1/friends/' + profile.id, method: 'DELETE', headers: other.headers })
    const planUrl = '/v1/plans/' + plan.json().id
    const invite = await app.inject({ url: planUrl + '/invite-link', headers: again.headers })
    const joined = await app.inject({
        url: '/v1/invitations/join',
        method: 'POST',
        headers: other.headers,
        payload: { token: new URL(invite.json().url).hash.slice(1) },
    })
    assert.equal(joined.statusCode, 200)
    const detail = await app.inject({ url: planUrl, headers: other.headers })
    assert.ok(
        detail
            .json()
            .members.some(
                (member: { avatarUrl: string }) => member.avatarUrl === profile.avatarUrl,
            ),
    )
    const plans = await app.inject({ url: '/v1/me/plans?participants=1', headers: other.headers })
    assert.deepEqual(plans.json().joined[0].participantAvatarUrls, [
        profile.avatarUrl,
        other.profile.avatarUrl,
    ])
    provider.profile.sub = 'fan-user'
    provider.profile.tokenPicture = 'https://cdn.example.org/updated.png'
    assert.equal((await signIn()).profile.avatarUrl, provider.profile.tokenPicture)
    provider.profile.tokenPicture = ''
    provider.profile.userInfoPicture = ''
    assert.equal((await signIn()).profile.avatarUrl, undefined)
    provider.profile.tokenPicture = 'data:image/png;base64,YQ=='
    assert.equal((await signIn()).profile.avatarUrl, undefined)
    assert.equal(provider.pictureRequests(), 0)
    await db.exec('UPDATE sessions SET expires_at=now()')
    assert.equal((await app.inject({ url: '/v1/me', headers: other.headers })).statusCode, 401)
})
