import { randomBytes } from 'node:crypto'
import type { Database } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import { syncIdentity } from '../users/service.ts'
import { exchangeCode, startAuthorization } from './rauthy.ts'
import type { RauthyDiscovery } from './rauthy.ts'
import * as repository from './repository.ts'

export function authService(db: Database, discover: RauthyDiscovery) {
    return {
        session(token?: string) {
            return token ? db.transaction((sql) => repository.sessionUserId(sql, token)) : null
        },
        async login(callback: URL) {
            const config = await discover().catch(() => null)
            if (!config) throw new Failure(503, 'login_unavailable')
            const { url, verifier, state, nonce } = await startAuthorization(config, callback)
            await db.transaction((sql) => repository.storeLogin(sql, state, verifier, nonce))
            return { url, verifier }
        },
        // Consume the browser-bound request exactly once, before contacting the token endpoint.
        consumeLogin(state: string, verifier: string) {
            return db.transaction((sql) => repository.consumeLogin(sql, state, verifier))
        },
        async completeLogin(
            url: URL,
            state: string,
            nonce: string,
            verifier: string,
            previous?: string,
        ) {
            const identity = await exchangeCode(await discover(), url, state, nonce, verifier)
            const token = randomBytes(32).toString('base64url')
            await db.transaction(async (sql) => {
                const userId = await syncIdentity(sql, identity)
                await repository.rotateSession(sql, userId, token, previous)
            })
            return token
        },
        logout(token: string) {
            return db.transaction((sql) => repository.deleteSession(sql, token))
        },
    }
}
