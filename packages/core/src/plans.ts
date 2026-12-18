import type { MyPlans, PlanDetail, PlanSummary, Profile } from '@fan/contracts'

export type PlanSection = 'home' | 'pending' | 'history'

export function groupPlans(plans: MyPlans) {
    const created = plans.created.filter((p) => !p.outcome)
    const all = [...created, ...plans.joined].sort(
        (a, b) =>
            (a.mealAt ? Date.parse(a.mealAt) : Infinity) -
            (b.mealAt ? Date.parse(b.mealAt) : Infinity),
    )
    const history = [...plans.past, ...plans.created.filter((p) => p.outcome === 'cancelled')]
    const owned = new Set(plans.created.map((p) => p.id))
    return { all, created, joined: plans.joined, pending: plans.pending, history, owned }
}

export function planPermissions(plan: PlanDetail, userId: string) {
    const member = plan.response === 'accepted' && !plan.outcome
    const owner = plan.ownerId === userId
    return {
        uploadPhoto: canUploadPlanPhoto(plan),
        respond: plan.response === 'invited' && !plan.outcome,
        invite: member,
        discuss: member && plan.status === 'draft' && !plan.mealPlace,
        vote: member && plan.status === 'discussing',
        edit: owner && member,
        confirm: owner && member,
        complete: owner && plan.status === 'confirmed',
        archive: owner && !!plan.outcome && plan.status !== 'archived',
    }
}

export type Permissions = ReturnType<typeof planPermissions>
export type PlanGroups = ReturnType<typeof groupPlans>

export function isPlanInProgress(plan: Pick<PlanSummary, 'status' | 'mealAt'>, now = Date.now()) {
    return plan.status === 'confirmed' && !!plan.mealAt && new Date(plan.mealAt).getTime() <= now
}

export function canUploadPlanPhoto(plan: Pick<PlanDetail, 'response' | 'status' | 'mealAt'>) {
    return plan.response === 'accepted' && (plan.status === 'completed' || isPlanInProgress(plan))
}

export function upcoming(plans: PlanGroups) {
    // 按用餐时间排序，开席后保留横幅，直到发起人结束饭局。
    return plans.all.find((plan) => plan.status === 'confirmed' && plan.mealAt)
}

export function getPlansForSection(groups: PlanGroups, section: PlanSection): PlanSummary[] {
    return groups[section === 'home' ? 'all' : section]
}

export function getPlanRole(
    plan: PlanSummary,
    section: PlanSection,
    owned: ReadonlySet<string>,
): string {
    if (section === 'pending') return '待响应'
    return owned.has(plan.id) ? '我发起的' : '我参与的'
}

export function getTravelTarget(plan: PlanSummary) {
    const place = plan.meetingPlace ?? plan.mealPlace
    if (!place) return null
    return {
        place,
        id: plan.travelDestinationId ?? (plan.meetingPlace ? null : plan.selectedOptionId),
        at: plan.meetingPlace ? (plan.meetingAt ?? plan.mealAt) : plan.mealAt,
        meeting: !!plan.meetingPlace,
    }
}

export function getPlanPlaceText(plan: Pick<PlanSummary, 'mealPlace' | 'status'>): string {
    if (plan.mealPlace?.placeName) return plan.mealPlace.placeName
    return plan.status === 'discussing' ? '地点投票中' : '地点待定'
}

export function resolveMemberName(
    userId: string,
    me: Profile,
    friends: readonly Profile[],
    members?: PlanDetail['members'],
): string {
    if (userId === me.id) return '我'
    return (
        members?.find((member) => member.userId === userId)?.displayName ??
        friends.find((f) => f.id === userId)?.displayName ??
        userId.slice(0, 8)
    )
}

export function getAcceptedMemberCount(plan: PlanDetail): number {
    return plan.members?.filter((m) => m.response === 'accepted').length ?? 0
}

export function getInvitableFriends(plan: PlanDetail, friends: readonly Profile[]): Profile[] {
    return friends.filter((f) => !plan.members?.some((m) => m.userId === f.id))
}

export function filterFriends(friends: readonly Profile[], query: string): Profile[] {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return [...friends]
    return friends.filter((friend) => friend.displayName.toLowerCase().includes(normalized))
}

export function getAvatarInitial(name: string): string {
    return Array.from(name.trim()).at(-1) ?? '我'
}
