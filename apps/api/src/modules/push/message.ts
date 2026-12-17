import type { PushKeys } from './keys.ts'
import type { Job } from './queue.ts'

export type Provider = 'apns' | 'apns-sandbox' | 'fcm' | 'huawei'
export type Result = 'sent' | 'retry' | 'failed' | 'invalid'
export type Senders = Partial<Record<Provider, (message: Message) => Promise<Result>>>

const alerts = {
    invite: '好友邀请你参加聚餐，请查看并回复邀请。',
    reminder: '聚餐即将开始，请留意集合和用餐时间',
    confirmed: '你参加的饭局已确认',
    changed: '饭局安排有变，请查看最新时间和地点',
    cancelled: '你参加的饭局已取消',
}

export interface Message {
    id: string
    planId: string
    endpoint: string
    expires: number
    body: string
    event: 'alert' | 'start' | 'update' | 'end'
    kind: string
    proof?: string
    state?: {
        status: string
        mealAt: number
        meetingAt: number | null
        travelSeconds: number[]
        version: number
    }
}

const seconds = (date: Date) => Math.floor(date.getTime() / 1000)

export function prepare(job: Job, keys: PushKeys, now: number): Message | Date | undefined {
    const context = job.user_id + ':' + job.provider
    const meal = job.meal_at && seconds(job.meal_at)
    const meeting = job.meeting_at && seconds(job.meeting_at)
    const base = { id: job.notification_id ?? job.activity_id!, planId: job.plan_id }
    if (job.notification_id) {
        const kind = job.kind
        if (!job.alert_enabled || job.cancelled_at || !Object.hasOwn(alerts, kind)) return
        if (kind === 'cancelled' ? job.outcome !== 'cancelled' : job.outcome !== null) return
        if (job.response !== (kind === 'invite' ? 'invited' : 'accepted')) return
        if (kind === 'reminder' && job.status !== 'confirmed') return
        const ttl = kind === 'invite' ? 86400 : kind === 'reminder' ? 3600 : 21600
        const cutoff = seconds(job.due_at) + ttl
        const expires = meal && kind !== 'cancelled' ? Math.min(cutoff, meal) : cutoff
        if (expires <= now) return
        return {
            ...base,
            kind,
            body: alerts[kind],
            event: 'alert',
            expires,
            endpoint: keys.decrypt(job.endpoint_ciphertext, context),
        }
    }
    if (!meal || job.response !== 'accepted') return
    const ended = job.status !== 'confirmed' || meal <= now
    const scheduled = job.phase === 'scheduled'
    if (job.phase === 'waiting') return ended ? undefined : job.meal_at!
    if (scheduled) {
        if (ended || !job.start_ciphertext) return
        const start = (meeting && meeting > now ? meeting : meal) - 900
        if (start > now) return new Date(start * 1000)
    }
    const endpoint = scheduled
        ? keys.decrypt(job.start_ciphertext!, context + ':start')
        : job.provider === 'fcm'
          ? keys.decrypt(job.endpoint_ciphertext, context)
          : keys.decrypt(job.token_ciphertext!, job.device_id + ':' + job.plan_id)
    return {
        ...base,
        kind: 'activity',
        proof: scheduled ? keys.activityProof(job.activity_id!) : undefined,
        event: scheduled ? 'start' : ended ? 'end' : 'update',
        endpoint,
        expires: ended ? now + 300 : Math.min(now + 300, meal),
        body: ended ? '集合动态已结束' : '查看最新集合进度',
        state: {
            status: job.outcome ?? (ended ? 'ended' : 'confirmed'),
            mealAt: meal,
            meetingAt: meeting && meeting > now ? meeting : null,
            travelSeconds: job.travel_seconds,
            version: job.version,
        },
    }
}
