import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import type { McpSettings } from '@fan/contracts'
import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import * as repository from './repository.ts'

// Keep the signing key outside the database so a nonce alone is not a credential.
async function loadKey() {
    const configured = process.env.MCP_TOKEN_SECRET
    if (configured) {
        if (configured.length < 32) throw new Error('MCP_TOKEN_SECRET requires 32+ characters')
        return configured
    }
    const file = new URL('../../../.mcp-signing.key', import.meta.url)
    try {
        await writeFile(file, randomBytes(32), { flag: 'wx', mode: 0o600 })
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    const key = await readFile(file)
    if (key.length !== 32) throw new Error('Invalid local MCP key')
    return key
}

let signingKey: ReturnType<typeof loadKey> | undefined

async function sign(userId: string, nonce: string) {
    signingKey ??= loadKey().catch((error) => {
        signingKey = undefined
        throw error
    })
    const signature = createHmac('sha256', await signingKey)
        .update(`fan_mcp:${userId}:${nonce}`)
        .digest('base64url')
    return `fan_mcp_${nonce}.${signature}`
}

export async function mcpSettings(sql: Sql, userId: string): Promise<McpSettings> {
    const nonce = await repository.mcpNonce(sql, userId)
    return nonce ? { enabled: true, token: await sign(userId, nonce) } : { enabled: false }
}

export async function setMcpEnabled(sql: Sql, userId: string, enabled: boolean) {
    if (enabled) await repository.enableMcp(sql, userId, randomBytes(16).toString('base64url'))
    else await repository.disableMcp(sql, userId)
    return mcpSettings(sql, userId)
}

export async function verifyMcpToken(sql: Sql, token: string) {
    const nonce = /^fan_mcp_([\w-]{22})\.[\w-]{43}$/.exec(token)?.[1]
    const userId = nonce && (await repository.mcpUserId(sql, nonce))
    if (!userId || !timingSafeEqual(Buffer.from(token), Buffer.from(await sign(userId, nonce))))
        throw new Failure(401, 'unauthorized')
    return userId
}
