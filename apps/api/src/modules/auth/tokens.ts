import { randomBytes } from 'node:crypto'
import type { AccessToken } from '@fan/contracts'
import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import * as repository from './repository.ts'

export const browserSessionSeconds = 30 * 24 * 60 * 60
const accessTokenSeconds = 15 * 60

export function parseBearer(authorization?: string) {
    const token = /^Bearer +([a-z0-9._~+/-]+=*)$/i.exec(authorization ?? '')?.[1]
    if (!token) throw new Failure(401, 'unauthorized')
    return token
}

export async function issueToken(
    sql: Sql,
    userId: string,
    browserSession?: string,
): Promise<AccessToken> {
    const accessToken = randomBytes(32).toString('base64url')
    const browser =
        browserSession === undefined
            ? undefined
            : { session: browserSession, maxAge: browserSessionSeconds }
    const issued = await repository.storeToken(
        sql,
        accessToken,
        userId,
        accessTokenSeconds,
        browser,
    )
    if (!issued) throw new Failure(401, 'unauthorized')
    return { tokenType: 'Bearer', accessToken, expiresIn: accessTokenSeconds }
}

export async function verifyToken(sql: Sql, token: string) {
    const session = await repository.tokenSession(sql, token)
    if (!session) throw new Failure(401, 'unauthorized')
    return session
}

export { deleteToken as revokeToken } from './repository.ts'
