import { randomBytes } from 'node:crypto'
import type { Database } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import { syncIdentity } from '../users/service.ts'
import type { LoginProvider, LoginChallenge } from './provider.ts'
import * as repository from './repository.ts'
import { browserSessionSeconds, issueToken, revokeToken } from './tokens.ts'

export function authService(db: Database) {
    return {
        session(session?: string) {
            return session ? db.transaction((sql) => repository.browserUserId(sql, session)) : null
        },
        async login(provider: LoginProvider, callback: URL, scope = provider.id) {
            const challenge = await provider.start(callback).catch(() => null)
            if (!challenge) throw new Failure(503, 'login_unavailable')
            await db.transaction((sql) => repository.storeLogin(sql, scope, challenge))
            return { url: challenge.url, verifier: challenge.verifier }
        },
        // Consume the browser-bound request exactly once, before contacting the token endpoint.
        consumeLogin(provider: LoginProvider, state: string, verifier: string) {
            return db.transaction((sql) =>
                repository.consumeLogin(sql, provider.id, state, verifier),
            )
        },
        async completeMobileLogin(provider: LoginProvider, url: URL, verifier: string) {
            const state = url.searchParams.get('state')
            if (!state) throw new Failure(400, 'invalid_request')
            const nonce = await db.transaction((sql) =>
                repository.consumeLogin(sql, 'mobile:' + provider.id, state, verifier),
            )
            if (!nonce) throw new Failure(401, 'unauthorized')
            const identity = await provider.exchange(url, { state, nonce, verifier }).catch(() => {
                throw new Failure(401, 'unauthorized')
            })
            const mobileSession = randomBytes(32).toString('base64url')
            return db.transaction(async (sql) => {
                const userId = await syncIdentity(sql, identity)
                await repository.rotateBrowserSession(
                    sql,
                    userId,
                    'mobile:' + mobileSession,
                    browserSessionSeconds,
                )
                return { userId, mobileSession }
            })
        },
        async completeLogin(
            provider: LoginProvider,
            url: URL,
            challenge: LoginChallenge,
            previous?: string,
        ) {
            const identity = await provider.exchange(url, challenge)
            const session = randomBytes(32).toString('base64url')
            await db.transaction(async (sql) => {
                const userId = await syncIdentity(sql, identity)
                await repository.rotateBrowserSession(
                    sql,
                    userId,
                    session,
                    browserSessionSeconds,
                    previous,
                )
            })
            return session
        },
        token(session: string, userId: string) {
            return db.transaction((sql) => issueToken(sql, userId, session))
        },
        logout(session: string, expectedUser: string) {
            return db.transaction(async (sql) => {
                const userId = await repository.browserUserId(sql, session)
                if (userId && userId !== expectedUser) throw new Failure(401, 'unauthorized')
                await repository.deleteBrowserSession(sql, session)
            })
        },
        revoke(token: string) {
            return db.transaction((sql) => revokeToken(sql, token))
        },
    }
}
