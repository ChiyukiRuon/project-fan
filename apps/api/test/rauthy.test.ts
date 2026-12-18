import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { buildApp } from '../src/app.ts'
import { digest, initializeDatabase } from '../src/db.ts'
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
    const rauthy = configureRauthy({
        RAUTHY_ISSUER: provider.issuer,
        RAUTHY_CLIENT_ID: 'fan',
        RAUTHY_CLIENT_SECRET: 'secret',
    })!
    const second = {
        id: 'another',
        name: 'Another',
        async start(callback: URL) {
            return {
                url: callback.href + '?state=second',
                state: 'second',
                verifier: 'verifier',
                nonce: 'nonce',
            }
        },
        async exchange() {
            return {
                issuer: 'https://another.example.org',
                subject: 'fan-user',
                name: '小满',
                avatarUrl: null,
            }
        },
    }
    const providers = [
        { id: 'rauthy', name: 'Rauthy' },
        { id: second.id, name: second.name },
    ]
    const app = buildApp(db, origin, undefined, [rauthy, second])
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
        return (value = cookie, path = callback.pathname + callback.search, previous = '') =>
            app.inject({ url: path, headers: { cookie: value + previous } })
    }
    const exchange = (cookie: string, userId: string, from = origin) =>
        app.inject({
            method: 'POST',
            url: '/v1/auth/token',
            headers: { cookie, 'x-fan-user': userId, origin: from },
        })
    async function signIn(previous?: string) {
        const complete = await authorize()
        const result = await complete(undefined, undefined, previous ? '; ' + previous : '')
        assert.equal(result.headers.location, '/?login=success')
        assert.equal(result.headers['cache-control'], 'no-store')
        const session = result.cookies.find((c) => c.name === '__Host-fan-session')!
        assert.ok(session.httpOnly && session.secure && session.sameSite === 'Lax')
        assert.equal(session.maxAge, 30 * 86400)
        const cookie = session.name + '=' + session.value
        const status = await app.inject({ url: '/v1/auth/session', headers: { cookie } })
        const userId = status.json().userId
        assert.ok(userId)
        assert.deepEqual(status.json(), { providers, webOrigin: origin, userId })
        const issued = await exchange(cookie, userId)
        assert.equal(issued.statusCode, 200, issued.body)
        assert.equal(issued.headers['cache-control'], 'no-store')
        const { accessToken, tokenType, expiresIn } = issued.json()
        assert.equal(tokenType, 'Bearer')
        assert.equal(expiresIn, 900)
        assert.notEqual(accessToken, session.value)
        const headers = { authorization: 'Bearer ' + accessToken }
        const me = await app.inject({ url: '/v1/me', headers })
        assert.equal(me.json().id, userId)
        return { headers, cookie, profile: me.json(), complete }
    }
    const anonymous = await app.inject({
        url: '/v1/auth/session',
        headers: { host: 'other.example.org' },
    })
    assert.deepEqual(anonymous.json(), { providers, webOrigin: origin, userId: null })
    assert.equal((await start('https://other.example.org')).statusCode, 403)
    const finish = await authorize()
    assert.equal((await finish('__Host-fan-pkce=wrong')).headers.location, '/?login=failed')
    assert.equal(
        (await finish(undefined, '/v1/auth/rauthy/callback?state=wrong&code=x')).headers.location,
        '/?login=failed',
    )
    await db.exec('UPDATE login_challenges SET expires_at=now()')
    assert.equal((await finish()).headers.location, '/?login=failed')
    for (const field of ['nonce', 'iss', 'aud', 'exp', 'signature']) {
        provider.profile.invalid = field
        const attempt = await authorize()
        assert.equal((await attempt()).headers.location, '/?login=failed', field)
    }
    assert.equal((await db.query('SELECT * FROM users')).rows.length, 0)
    provider.profile.invalid = ''
    const { profile, headers, cookie, complete } = await signIn()
    assert.equal(profile.displayName, '小满')
    assert.equal(profile.avatarUrl, provider.issuer + 'users/fan-user/picture/example')
    assert.equal(provider.pictureRequests(), 0)
    assert.equal((await complete()).headers.location, '/?login=failed')
    assert.equal((await exchange(cookie, 'another-user')).statusCode, 401)
    assert.equal((await exchange(cookie, profile.id, 'https://other.example.org')).statusCode, 403)
    assert.equal((await exchange('', profile.id)).statusCode, 401)
    const browser = { cookie, 'x-fan-user': profile.id }
    for (const bad of [
        { cookie },
        browser,
        { ...browser, authorization: 'Bearer invalid' },
        { authorization: 'Bearer ' + cookie.split('=')[1] },
        { authorization: 'Bearer test-access' },
        { authorization: 'Basic x' },
        { authorization: headers.authorization + ' extra' },
    ]) {
        const denied = await app.inject({ url: '/v1/me', headers: bad })
        assert.equal(denied.statusCode, 401)
        assert.equal(denied.headers['www-authenticate'], 'Bearer')
    }
    const secondToken = (await exchange(cookie, profile.id)).json().accessToken
    assert.notEqual(headers.authorization, 'Bearer ' + secondToken)
    assert.equal(
        (await db.query('SELECT FROM access_tokens WHERE token_hash=$1', [digest(secondToken)]))
            .rows.length,
        1,
    )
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
            headers: { ...browser, origin: from },
        })
    assert.equal((await logout('https://other.example.org')).statusCode, 403)
    assert.equal((await logout(origin)).statusCode, 204)
    assert.equal((await app.inject({ url: '/v1/me', headers })).statusCode, 401)
    assert.equal(
        (await app.inject({ url: '/v1/me', headers: { authorization: 'Bearer ' + secondToken } }))
            .statusCode,
        401,
    )
    assert.equal((await exchange(cookie, profile.id)).statusCode, 401)
    provider.profile.name = '小满改名'
    provider.profile.userInfoUnavailable = true
    const again = await signIn()
    assert.deepEqual(again.profile, { ...profile, displayName: '小满改名' })
    assert.equal(
        (await app.inject({ url: '/v1/plans/' + plan.json().id, headers: again.headers }))
            .statusCode,
        200,
    )
    const rename = (payload: Record<string, string>) =>
        app.inject({ method: 'PUT', url: '/v1/me/profile', headers: again.headers, payload })
    assert.equal((await rename({ displayName: '昵称', userId: profile.id })).statusCode, 400)
    assert.equal((await rename({ displayName: '自定义昵称' })).statusCode, 200)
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
    assert.equal(added.json().displayName, '自定义昵称')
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
    const updated = await signIn()
    assert.equal(updated.profile.avatarUrl, provider.profile.tokenPicture)
    assert.equal(updated.profile.displayName, '自定义昵称')
    provider.profile.tokenPicture = ''
    provider.profile.userInfoPicture = ''
    assert.equal((await signIn()).profile.avatarUrl, undefined)
    provider.profile.tokenPicture = 'data:image/png;base64,YQ=='
    assert.equal((await signIn()).profile.avatarUrl, undefined)
    assert.equal(provider.pictureRequests(), 0)
    const startSecond = await app.inject({
        method: 'POST',
        url: '/v1/auth/another/login',
        headers: { origin },
    })
    assert.equal(startSecond.json().url, origin + '/v1/auth/another/callback?state=second')
    const proof = { cookie: '__Host-fan-pkce=' + startSecond.cookies[0]!.value }
    const mixed = await app.inject({ url: '/v1/auth/rauthy/callback?state=second', headers: proof })
    assert.equal(mixed.headers.location, '/?login=failed')
    const secondLogin = await app.inject({ url: startSecond.json().url, headers: proof })
    assert.equal(secondLogin.headers.location, '/?login=success')
    const secondCookie = secondLogin.cookies.find((c) => c.name === '__Host-fan-session')!
    const secondStatus = await app.inject({
        url: '/v1/auth/session',
        headers: { cookie: secondCookie.name + '=' + secondCookie.value },
    })
    assert.ok(secondStatus.json().userId)
    assert.notEqual(secondStatus.json().userId, profile.id)
    const rotated = await signIn(again.cookie)
    assert.equal((await app.inject({ url: '/v1/me', headers: again.headers })).statusCode, 401)
    assert.equal((await exchange(again.cookie, profile.id)).statusCode, 401)
    assert.equal((await app.inject({ url: '/v1/me', headers: rotated.headers })).statusCode, 200)
    await db.exec('UPDATE access_tokens SET expires_at=now()')
    assert.equal((await app.inject({ url: '/v1/me', headers: other.headers })).statusCode, 401)
    await db.exec(`UPDATE browser_sessions SET expires_at=now()+interval '2 minutes',
        created_at=now()-interval '2 days',last_seen_at=now()-interval '1 day'`)
    async function timestamps() {
        const { rows } = await db.query<{ created_at: Date; last_seen_at: Date }>(
            'SELECT created_at,last_seen_at FROM browser_sessions WHERE session_hash=$1',
            [digest(other.cookie.split('=')[1]!)],
        )
        return rows[0]!
    }
    const before = await timestamps()
    assert.equal((await exchange(other.cookie, profile.id)).statusCode, 401)
    assert.deepEqual(await timestamps(), before)
    const renewed = await exchange(other.cookie, other.profile.id)
    assert.equal(renewed.statusCode, 200)
    assert.equal(renewed.json().expiresIn, 900)
    assert.equal(renewed.cookies[0]!.maxAge, 30 * 86400)
    assert.equal(renewed.cookies[0]!.value, other.cookie.split('=')[1])
    const after = await timestamps()
    assert.deepEqual(after.created_at, before.created_at)
    assert.ok(after.last_seen_at > before.last_seen_at)
    assert.equal(
        (await db.query("SELECT FROM browser_sessions WHERE expires_at>now()+interval '29 days'"))
            .rows.length,
        1,
    )
    await db.exec('UPDATE browser_sessions SET expires_at=now()')
    const expired = await exchange(other.cookie, other.profile.id)
    assert.equal(expired.statusCode, 401)
    assert.equal(expired.headers['set-cookie'], undefined)
})
