import type { PlanDetail, MyPlans } from '@fan/contracts'
export { clockTime, instantAt, offsets, offsetString, zoneOffset } from './time.ts'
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
        respond: plan.response === 'invited' && !plan.outcome,
        invite: member,
        discuss: member && plan.status === 'draft' && !plan.mealPlace,
        vote: member && plan.status === 'discussing',
        edit: owner && member,
        confirm: owner && member && !plan.mealPlace,
        complete: owner && plan.status === 'confirmed',
        archive: owner && !!plan.outcome && plan.status !== 'archived',
    }
}
export type Permissions = ReturnType<typeof planPermissions>
export type PlanGroups = ReturnType<typeof groupPlans>
export function upcoming(plans: PlanGroups, now = Date.now()) {
    return plans.all.find((p) => p.status === 'confirmed' && p.mealAt && Date.parse(p.mealAt) > now)
}
