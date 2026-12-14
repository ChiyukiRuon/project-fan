import { transitions } from '@fan/contracts'
import type { PlanStatus, PlanDetail } from '@fan/contracts'
import { Failure } from '../../shared/failure.ts'
import type { Action } from './schema.ts'

export function validateSchedule(
    meetingAt: string | null | undefined,
    mealAt: string | null | undefined,
) {
    if (meetingAt && mealAt && new Date(meetingAt).getTime() > new Date(mealAt).getTime())
        throw new Failure(400, 'meeting_after_meal')
}

type ActionContext = Pick<
    PlanDetail,
    'version' | 'ownerId' | 'response' | 'status' | 'outcome' | 'selectedOptionId'
>

export function validateAction(plan: ActionContext, user: string, action: Action) {
    if (action.version !== plan.version) throw new Failure(409, 'stale_version')
    const owner = user === plan.ownerId
    const openingDiscussion = action.kind === 'transition' && action.status === 'discussing'
    if (openingDiscussion && plan.selectedOptionId) throw new Failure(409, 'place_already_set')
    if ((openingDiscussion || action.kind === 'invite') && plan.response !== 'accepted')
        throw new Failure(403, 'accept_first')
    if (
        !owner &&
        !openingDiscussion &&
        !['respond', 'vote', 'propose', 'invite'].includes(action.kind)
    )
        throw new Failure(403, 'owner_required')
    if (action.kind !== 'transition' && plan.outcome) throw new Failure(409, 'plan_ended')
    if (action.kind === 'vote' || action.kind === 'propose') {
        if (plan.response !== 'accepted') throw new Failure(403, 'accept_first')
        if (plan.status !== 'discussing') throw new Failure(409, 'discussion_closed')
    }
    if (action.kind === 'respond' && plan.response !== 'invited')
        throw new Failure(409, 'already_responded')
    if (
        action.kind === 'transition' &&
        !(transitions[plan.status] as readonly PlanStatus[]).includes(action.status)
    )
        throw new Failure(409, 'invalid_transition')
}
