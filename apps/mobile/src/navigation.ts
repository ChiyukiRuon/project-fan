import {
    DIALOG_TITLES,
    EMPTY_SECTION_COPY,
    getPlansForSection,
    upcoming,
    type PlanGroups,
    type PlanSection,
} from '@fan/core'

export const NAV_ITEMS = [
    { id: 'home', title: '我的饭局', shortTitle: '饭局' },
    { id: 'pending', title: '收到的邀请', shortTitle: '邀请' },
    { id: 'new', title: DIALOG_TITLES.new },
    { id: 'friends', title: '我的好友', shortTitle: '好友' },
    { id: 'account', title: DIALOG_TITLES.account, shortTitle: '设置' },
] as const

export const NAV_TABS = NAV_ITEMS.filter((item) => item.id !== 'new')
export type MobileTab = (typeof NAV_TABS)[number]['id']

export const PLAN_TABS = [
    { id: 'home', title: '未开始' },
    { id: 'history', title: '已结束' },
] as const

export const EMPTY_PLAN_TITLES = {
    home: '暂无未开始的饭局',
    history: '暂无已结束的饭局',
    pending: EMPTY_SECTION_COPY.pending.title,
} as const

export function getPlanList(groups: PlanGroups, section: PlanSection) {
    const next = section === 'pending' ? undefined : upcoming(groups)
    const plans = getPlansForSection(groups, section)
    return {
        next,
        plans: next && section === 'home' ? plans.filter((plan) => plan.id !== next.id) : plans,
    }
}

export function swipedPlanTab(dx: number, dy: number) {
    'worklet'
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    return dx < 0 ? 'history' : 'home'
}

export function shouldPopPage(distance: number, velocity: number, width: number) {
    'worklet'
    // 向左快速回拖时取消返回，短距离向右快滑也能完成返回。
    if (width <= 0 || distance <= 0 || velocity < -500) return false
    return distance >= width / 3 || (distance >= 16 && velocity >= 700)
}
