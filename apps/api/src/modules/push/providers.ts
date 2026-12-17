import { constants, createPrivateKey, sign } from 'node:crypto'
import { connect, type ClientHttp2Session } from 'node:http2'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import type { Message, Result, Senders } from './message.ts'

const now = () => Math.floor(Date.now() / 1000)
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
const ttl = (m: Message) => Math.max(0, m.expires - now())
const root = resolve(import.meta.dirname, '../../../../..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
const metadata = (m: Message) => ({ id: m.id, planId: m.planId, kind: m.kind })
const retryable = (status: number) => status === 408 || status === 429 || status >= 500
const post = (url: string, headers: Record<string, string>, body: unknown, request: typeof fetch) =>
    request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
        redirect: 'error',
    })

function signer(
    alg: 'PS256' | 'ES256' | 'RS256',
    pem: string,
    kid: string,
    iss: string,
    aud?: string,
) {
    const key = createPrivateKey(pem)
    if (
        alg === 'ES256'
            ? key.asymmetricKeyDetails?.namedCurve !== 'prime256v1'
            : key.asymmetricKeyType !== 'rsa'
    )
        throw new Error('Unexpected push signing key type')
    let cached = ''
    let refresh = 0
    return () => {
        const iat = now()
        if (iat < refresh) return cached
        const payload = aud
            ? {
                  iss,
                  aud,
                  iat,
                  exp: iat + 3600,
                  scope:
                      alg === 'RS256'
                          ? 'https://www.googleapis.com/auth/firebase.messaging'
                          : undefined,
              }
            : { iss, iat }
        const data = encode({ alg, kid, typ: 'JWT' }) + '.' + encode(payload)
        const signature = sign('sha256', Buffer.from(data), {
            key,
            dsaEncoding: 'ieee-p1363',
            ...(alg === 'PS256'
                ? { padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }
                : {}),
        })
        cached = data + '.' + signature.toString('base64url')
        refresh = iat + 2700
        return cached
    }
}

type AppleTransport = (
    headers: Record<string, string>,
    payload: unknown,
) => Promise<{ status: number; reason?: string }>
function appleTransport(sandbox: boolean): AppleTransport {
    let session: ClientHttp2Session | undefined
    return (headers, payload) =>
        new Promise((resolve, reject) => {
            if (!session || session.closed || session.destroyed) {
                const client = connect(
                    sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com',
                )
                client.on('error', () => client.destroy())
                client.on('goaway', () => client.close())
                client.setTimeout(60000, () => client.close())
                client.unref()
                session = client
            }
            const stream = session.request(headers)
            let status = 0
            let body = ''
            const timer = setTimeout(() => {
                stream.destroy()
                reject(new Error('APNs timeout'))
            }, 12000)
            stream.on('response', (headers) => {
                status = Number(headers[':status'])
            })
            stream.on('data', (chunk) => {
                body += chunk
            })
            stream.on('error', reject)
            stream.on('close', () => {
                clearTimeout(timer)
                if (!stream.readableEnded) reject(new Error('APNs closed'))
            })
            stream.on('end', () => {
                try {
                    resolve({ status, reason: body ? JSON.parse(body).reason : undefined })
                } catch (error) {
                    reject(error)
                }
            })
            stream.end(JSON.stringify(payload))
        })
}

export function apple(
    pem: string,
    kid: string,
    team: string,
    bundle: string,
    send: AppleTransport,
) {
    const token = signer('ES256', pem, kid, team)
    return async (m: Message): Promise<Result> => {
        const live = m.event !== 'alert'
        const timestamp = now()
        const alert = { title: '饭计划', body: m.body }
        const payload = live
            ? {
                  aps: {
                      timestamp,
                      event: m.event,
                      'content-state': m.state,
                      ...(m.event === 'start'
                          ? {
                                alert,
                                'attributes-type': 'MealAttributes',
                                attributes: {
                                    planId: m.planId,
                                    subscriptionId: m.id,
                                    proof: m.proof,
                                },
                                'input-push-token': 1,
                            }
                          : {}),
                      ...(m.event === 'end'
                          ? { 'dismissal-date': timestamp - 1 }
                          : { 'stale-date': m.state!.mealAt }),
                  },
              }
            : { aps: { alert, sound: 'default' }, ...metadata(m) }
        const { status, reason } = await send(
            {
                ':method': 'POST',
                ':path': '/3/device/' + m.endpoint,
                authorization: 'bearer ' + token(),
                'apns-topic': bundle + (live ? '.push-type.liveactivity' : ''),
                'apns-push-type': live ? 'liveactivity' : 'alert',
                'apns-priority': m.event === 'update' ? '5' : '10',
                'apns-expiration': String(m.expires),
                'apns-collapse-id': m.id,
            },
            payload,
        )
        if (status === 200) return 'sent'
        if (status === 410 || reason === 'BadDeviceToken') return 'invalid'
        return !status || retryable(status) ? 'retry' : 'failed'
    }
}

const field = z.string().min(1)
const firebaseKey = z.object({
    project_id: field,
    client_email: field,
    private_key_id: field,
    private_key: field,
})
export function firebase(credentials: z.infer<typeof firebaseKey>, request = fetch) {
    const url = 'https://oauth2.googleapis.com/token'
    const jwt = signer(
        'RS256',
        credentials.private_key,
        credentials.private_key_id,
        credentials.client_email,
        url,
    )
    const endpoint =
        'https://fcm.googleapis.com/v1/projects/' +
        encodeURIComponent(credentials.project_id) +
        '/messages:send'
    let access: string | undefined
    let expires = 0
    async function authorize() {
        const response = await request(url, {
            method: 'POST',
            body: new URLSearchParams({
                grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                assertion: jwt(),
            }),
            signal: AbortSignal.timeout(12000),
            redirect: 'error',
        })
        if (!response.ok) throw new Error('FCM authorization failed')
        const result = z
            .object({ access_token: field, expires_in: z.number() })
            .parse(await response.json())
        expires = now() + result.expires_in - 120
        access = result.access_token
        return access
    }
    let pending: Promise<string> | undefined
    return async (m: Message): Promise<Result> => {
        const token =
            access && expires > now()
                ? access
                : await (pending ??= authorize().finally(() => {
                      pending = undefined
                  }))
        const alert = m.event === 'alert'
        const response = await post(
            endpoint,
            { authorization: 'Bearer ' + token },
            {
                message: {
                    fid: m.endpoint,
                    data: {
                        ...metadata(m),
                        event: m.event,
                        ...(alert ? {} : { state: JSON.stringify(m.state) }),
                    },
                    notification: alert ? { title: '饭计划', body: m.body } : undefined,
                    android: {
                        priority: 'HIGH',
                        ttl: ttl(m) + 's',
                        notification: alert ? { tag: m.id } : undefined,
                        collapse_key: alert ? undefined : m.id,
                    },
                },
            },
            request,
        )
        if (response.ok) return 'sent'
        if (response.status === 401) {
            access = undefined
            return 'retry'
        }
        if (retryable(response.status)) return 'retry'
        const error = (await response.json()) as { error?: { details?: { errorCode?: string }[] } }
        return error.error?.details?.some((d) => d.errorCode === 'UNREGISTERED')
            ? 'invalid'
            : 'failed'
    }
}

const huaweiKey = z.object({
    project_id: field.optional(),
    key_id: field,
    sub_account: field,
    private_key: field,
})
const huaweiCategory = z.enum(['SUBSCRIPTION', 'WORK']).optional()
type HuaweiCategories = {
    invitations?: z.infer<typeof huaweiCategory>
    changes?: z.infer<typeof huaweiCategory>
    reminders?: z.infer<typeof huaweiCategory>
}

export function huawei(
    credentials: z.infer<typeof huaweiKey>,
    project: string | undefined,
    test: boolean,
    categories: HuaweiCategories = {},
    request = fetch,
) {
    const projectId = project || credentials.project_id
    if (!projectId) throw new Error('HUAWEI_PROJECT_ID is required')
    if (credentials.project_id && credentials.project_id !== projectId)
        throw new Error('HUAWEI_PROJECT_ID does not match the service account')
    const jwt = signer(
        'PS256',
        credentials.private_key,
        credentials.key_id,
        credentials.sub_account,
        'https://oauth-login.cloud.huawei.com/oauth2/v3/token',
    )
    const endpoint =
        'https://push-api.cloud.huawei.com/v3/' + encodeURIComponent(projectId) + '/messages:send'
    return async (m: Message): Promise<Result> => {
        if (m.event !== 'alert') return 'failed'
        const category =
            m.kind === 'invite'
                ? categories.invitations
                : m.kind === 'reminder'
                  ? categories.reminders
                  : categories.changes
        const response = await post(
            endpoint,
            { authorization: 'Bearer ' + jwt(), 'push-type': '0' },
            {
                payload: {
                    notification: {
                        title: '饭计划',
                        body: m.body,
                        category,
                        clickAction: { actionType: 0, data: metadata(m) },
                    },
                },
                target: { token: [m.endpoint] },
                pushOptions: { testMessage: test, ttl: ttl(m) },
            },
            request,
        )
        if (retryable(response.status)) return 'retry'
        const { code } = (await response.json()) as { code: string }
        if (response.ok && code === '80000000') return 'sent'
        if (code === '80300007') return 'invalid'
        return code === '80000001' || code === '81000001' ? 'retry' : 'failed'
    }
}

export function configureSenders(env: NodeJS.ProcessEnv) {
    const senders: Senders = {}
    if (env.APNS_KEY_FILE) {
        const { APNS_KEY_ID: kid, APNS_TEAM_ID: team, APNS_ENVIRONMENT: mode } = env
        if (!kid || !team || (mode !== 'sandbox' && mode !== 'production'))
            throw new Error('APNs requires key ID, team ID and environment')
        const sandbox = mode === 'sandbox'
        senders[sandbox ? 'apns-sandbox' : 'apns'] = apple(
            read(env.APNS_KEY_FILE),
            kid,
            team,
            env.APNS_BUNDLE_ID || 'top.chiyukiruon.fan',
            appleTransport(sandbox),
        )
    }
    if (env.FCM_SERVICE_ACCOUNT_FILE)
        senders.fcm = firebase(firebaseKey.parse(JSON.parse(read(env.FCM_SERVICE_ACCOUNT_FILE))))
    if (env.HUAWEI_SERVICE_ACCOUNT_FILE) {
        senders.huawei = huawei(
            huaweiKey.parse(JSON.parse(read(env.HUAWEI_SERVICE_ACCOUNT_FILE))),
            env.HUAWEI_PROJECT_ID,
            env.HUAWEI_TEST_MESSAGE !== 'false',
            {
                invitations: huaweiCategory.parse(env.HUAWEI_INVITATIONS_CATEGORY || undefined),
                changes: huaweiCategory.parse(env.HUAWEI_CHANGES_CATEGORY || undefined),
                reminders: huaweiCategory.parse(env.HUAWEI_REMINDERS_CATEGORY || undefined),
            },
        )
    }
    if (!Object.keys(senders).length) throw new Error('Configure at least one push provider')
    return senders
}
