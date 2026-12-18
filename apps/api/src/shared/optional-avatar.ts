import { trustedUrl } from '../modules/auth/provider.ts'

export function imageBaseUrl(env = process.env) {
    const value = env.IMAGE_BASE_URL?.trim()
    if (!value) return
    const base = trustedUrl(value)
    base.pathname = base.pathname.replace(/\/+$/, '') + '/'
    return base.href
}

export function avatarUrl(path: unknown, providerUrl: unknown) {
    if (!path) return providerUrl || undefined
    const base = imageBaseUrl()
    return base ? base + path : undefined
}

export function optionalAvatar(row: Record<string, unknown>) {
    row.avatarUrl = avatarUrl(row.avatarPath, row.avatarUrl)
    delete row.avatarPath
    if (!row.avatarUrl) delete row.avatarUrl
    return row
}
