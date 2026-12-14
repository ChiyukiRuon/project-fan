import type { PlanDetail, PlanStatus } from '@fan/contracts'
import type { PlanSection } from './plans.ts'

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
    draft: '草稿',
    confirmed: '已确认',
    discussing: '讨论中',
    completed: '已完成',
    cancelled: '已取消',
    archived: '已归档',
}

export const PLAN_EVENT_LABELS: Record<string, string> = {
    created: '创建饭局',
    vote: '更新投票',
    propose: '提议地点',
    respond: '回应邀请',
    invite: '邀请好友',
    transition: '更新状态',
    confirm: '确定地点',
    joined: '加入饭局',
    setSchedule: '更新安排',
}

export function formatPlanEventAction(
    event: NonNullable<PlanDetail['history']>[number],
    members: PlanDetail['members'],
    resolveName: (userId: string) => string,
) {
    const { kind, actorId, payload } = event
    const fallback = ` ${PLAN_EVENT_LABELS[kind] ?? kind}`
    if (kind !== 'respond' && kind !== 'joined') return fallback
    if (!payload || typeof payload !== 'object') return fallback

    const inviterId =
        'inviterId' in payload && typeof payload.inviterId === 'string'
            ? payload.inviterId
            : undefined
    if (kind === 'respond' && 'response' in payload) {
        const original =
            inviterId ??
            members?.find((member) => member.userId === actorId && member.inviteMethod === 'friend')
                ?.inviterId
        if (!original) return fallback
        if (payload.response === 'accepted') return `同意了${resolveName(original)}的邀请`
        if (payload.response === 'declined') return `拒绝了${resolveName(original)}的邀请`
    }
    if (kind === 'joined' && inviterId && 'inviteMethod' in payload) {
        const inviter = resolveName(inviterId)
        if (payload.inviteMethod === 'qr') return `通过${inviter}的二维码加入`
        if (payload.inviteMethod === 'link') return `通过${inviter}的邀请链接加入`
    }
    return fallback
}

export const MEMBER_RESPONSE_LABELS = {
    accepted: '已加入',
    invited: '待回应',
    declined: '已拒绝',
} as const

export const NAV_TABS = [
    { id: 'home', title: '我的饭局', shortTitle: '饭局' },
    { id: 'pending', title: '收到的邀请', shortTitle: '邀请' },
    { id: 'history', title: '历史饭局', shortTitle: '历史' },
    { id: 'friends', title: '我的好友', shortTitle: '好友' },
] as const

export type NavTabMeta = (typeof NAV_TABS)[number]
export type NavTabId = NavTabMeta['id']

export const DIALOG_TITLES = {
    new: '发起饭局',
    detail: '饭局详情',
    account: '我的账号',
    friend: '添加好友',
    invite: '饭局邀请',
} as const

export type DialogId = keyof typeof DIALOG_TITLES | ''

export const EMPTY_SECTION_COPY: Record<
    PlanSection,
    { readonly title: string; readonly description: string }
> = {
    home: {
        title: '还没有进行中的饭局',
        description: '发起一场新饭局，约上朋友一起选地点、定时间。',
    },
    pending: {
        title: '没有待处理的邀请',
        description: '朋友邀请你吃饭时，会第一时间出现在这里。',
    },
    history: {
        title: '暂无历史饭局',
        description: '已完成或已取消的饭局会归类保存在这里。',
    },
}
