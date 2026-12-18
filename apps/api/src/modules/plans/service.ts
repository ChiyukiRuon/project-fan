import { randomUUID } from 'node:crypto'
import { canUploadPlanPhoto } from '@fan/core'
import type { CreatePlan, MyPlans, PlanStatus } from '@fan/contracts'
import { readPlanPhoto, type PhotoStorage } from '../../shared/images.ts'
import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import * as repository from './repository.ts'
import * as notifications from './notifications.repository.ts'
import { validateAction, validateSchedule } from './rules.ts'
import type { Action } from './schema.ts'

async function planFor(sql: Sql, user: string, id: string, lock: 'read' | 'write' = 'read') {
    const plan = await repository.findVisiblePlan(sql, user, id, lock)
    if (!plan) throw new Failure(404, 'plan_not_found')
    return plan
}

export async function requireActiveMember(sql: Sql, user: string, id: string) {
    const plan = await planFor(sql, user, id)
    if (plan.response !== 'accepted') throw new Failure(403, 'accept_first')
    if (plan.outcome) throw new Failure(409, 'plan_ended')
    return plan
}

export async function requireActiveOwner(sql: Sql, user: string, id: string) {
    const plan = await planFor(sql, user, id, 'write')
    if (plan.ownerId !== user) throw new Failure(403, 'owner_required')
    if (plan.outcome) throw new Failure(409, 'plan_ended')
    return plan
}

async function invite(sql: Sql, id: string, inviter: string, invitees: string[], version: number) {
    if (!invitees.length) return
    const count = await repository.insertInvitees(sql, id, inviter, invitees)
    if (count !== invitees.length) throw new Failure(409, 'invite_unavailable')
    await notifications.notifyInvitees(sql, id, invitees, version)
}

export async function create(sql: Sql, user: string, input: CreatePlan) {
    validateSchedule(input.meetingAt, input.mealAt)
    if (input.mealPlace && input.mealAt && Date.parse(input.mealAt) <= Date.now())
        throw new Failure(409, 'option_expired')
    let plan = await repository.insertPlan(sql, user, input)
    const { id } = plan
    for (const option of input.options ?? []) await repository.addOption(sql, id, user, option)
    if (input.mealPlace) {
        const selected = await repository.addOption(sql, id, user, input.mealPlace)
        plan = await repository.selectInitialOption(sql, id, selected)
    }
    const invitees = input.inviteeIds ?? []
    await repository.appendEvent(sql, id, 1, user, 'created', { inviteeIds: invitees })
    await invite(sql, id, user, invitees, 1)
    if (input.mealPlace && input.mealAt) await notifications.scheduleReminders(sql, id, 1)
    return plan
}

export async function list(sql: Sql, user: string, includeParticipants: boolean) {
    const rows = await repository.listPlans(sql, user, includeParticipants)
    const result: MyPlans = { created: [], pending: [], joined: [], past: [] }
    for (const { owned, pending, ...plan } of rows) {
        if (pending) {
            result.pending.push(plan)
            continue
        }
        if (owned) result.created.push(plan)
        if (plan.outcome === 'completed' || (!owned && plan.outcome === 'cancelled'))
            result.past.push(plan)
        else if (!owned) result.joined.push(plan)
    }
    return result
}

type WithMember = <T>(work: (sql: Sql, user: string) => Promise<T>) => Promise<T>

export async function uploadPhoto(
    withMember: WithMember,
    id: string,
    data: FormData,
    storage?: PhotoStorage,
) {
    async function check(sql: Sql, user: string) {
        const plan = await planFor(sql, user, id)
        if (plan.response !== 'accepted') throw new Failure(403, 'accept_first')
        if (plan.status === 'archived') throw new Failure(409, 'plan_archived')
        if (plan.status === 'cancelled') throw new Failure(409, 'plan_cancelled')
        if (!canUploadPlanPhoto(plan)) throw new Failure(409, 'plan_not_started')
    }
    await withMember(check)
    if (!storage) throw new Failure(503, 'photo_unavailable')
    const files = await readPlanPhoto(data)
    const { extension } = files
    const photoId = randomUUID()
    try {
        await storage.save(photoId, files)
    } catch {
        throw new Failure(502, 'photo_upload_failed')
    }
    // 不在事务中等待 COS。写入前重新核对会话、成员和饭局时间。
    try {
        return await withMember(async (sql, user) => {
            await check(sql, user)
            const photo = await repository.insertPhoto(sql, id, user, photoId, extension)
            return { ...photo, ...storage.urls(photo.id, extension, photo.createdAt) }
        })
    } catch (error) {
        await storage.remove(photoId, extension)
        throw error
    }
}

export async function detail(sql: Sql, user: string, id: string, storage?: PhotoStorage) {
    const plan = await planFor(sql, user, id)
    const options = await repository.optionsFor(sql, plan.id, user)
    if (plan.response === 'invited') return { ...plan, options }
    const members = await repository.membersFor(sql, plan.id)
    const history = await repository.historyFor(sql, plan.id)
    const detail = { ...plan, options, members, history }
    if (!storage) return detail
    const rows = await repository.photosFor(sql, id)
    const photos = rows.map(({ extension, ...photo }) => ({
        ...photo,
        ...storage.urls(photo.id, extension, photo.createdAt),
    }))
    return { ...detail, photos }
}

// The invitation lookup holds the plan lock for this transaction.
export async function joinByInvitation(
    sql: Sql,
    user: string,
    plan: { id: string; version: number; inviter: string; method: 'link' | 'qr' },
) {
    const { id, version, inviter, method } = plan
    const joined = await repository.acceptInvitation(sql, id, user, inviter, method)
    if (!joined) return { id, version }
    const next = version + 1
    await repository.advanceVersion(sql, id, next)
    await repository.appendEvent(sql, id, next, user, 'joined', {
        inviterId: inviter,
        inviteMethod: method,
    })
    await notifications.cancelInvite(sql, id, user)
    await notifications.scheduleReminders(sql, id, next, user)
    return { id, version: next }
}

async function requireOption(sql: Sql, id: string, optionId: string) {
    if (!(await repository.optionExists(sql, id, optionId)))
        throw new Failure(400, 'invalid_option')
}

function timeValue(value?: string | null) {
    return value ? new Date(value).getTime() : null
}

export async function act(sql: Sql, user: string, planId: string, action: Action) {
    const plan = await planFor(sql, user, planId, 'write')
    validateAction(plan, user, action)
    const { id } = plan
    let status: PlanStatus = plan.status
    let selected = plan.selectedOptionId
    let mealAt = plan.mealAt
    let meetingAt = plan.meetingAt
    let meetingPlace = plan.meetingPlace
    let eventPayload: Action & { inviterId?: string } = action
    switch (action.kind) {
        case 'invite':
            break
        case 'confirm':
        case 'setSchedule':
            if (action.kind === 'setSchedule') {
                if (action.mealAt !== undefined) {
                    if (Date.parse(action.mealAt) <= Date.now())
                        throw new Failure(409, 'time_expired')
                    mealAt = action.mealAt
                }
                if (action.meetingAt !== undefined) meetingAt = action.meetingAt
                if (action.meetingPlace !== undefined) meetingPlace = action.meetingPlace
                validateSchedule(meetingAt, mealAt)
            }
            if (action.optionId) {
                await requireOption(sql, id, action.optionId)
                selected = action.optionId
            } else if (action.mealPlace) {
                selected = await repository.addOption(sql, id, user, action.mealPlace)
            }
            if (selected && !plan.selectedOptionId && mealAt && Date.parse(mealAt) <= Date.now())
                throw new Failure(409, 'option_expired')
            if (selected) status = mealAt ? 'confirmed' : 'draft'
            break
        case 'propose':
            for (const candidate of action.places)
                await repository.addOption(sql, id, user, candidate)
            break
        case 'respond': {
            // Joining through a share later can replace the original inviter on the member.
            const inviterId = await repository.respond(sql, id, user, action.response)
            eventPayload = { ...action, inviterId }
            await notifications.cancelInvite(sql, id, user)
            break
        }
        case 'vote':
            await requireOption(sql, id, action.optionId)
            await repository.vote(sql, id, user, action.optionId, action.support)
            break
        case 'transition':
            status = action.status
    }
    const updated = await repository.updatePlan(sql, id, {
        status,
        selectedOptionId: selected,
        mealAt,
        meetingAt,
        meetingPlace,
        timeZone:
            action.kind === 'setSchedule' ? (action.timeZone ?? plan.timeZone) : plan.timeZone,
    })
    const ended = status === 'completed' || status === 'cancelled'
    if (updated.travelDestinationId !== plan.travelDestinationId || ended)
        await repository.clearTravelTimes(sql, id)

    const next = updated.version
    await repository.appendEvent(sql, id, next, user, action.kind, eventPayload)
    if (action.kind === 'invite')
        await invite(sql, id, user, action.inviteeIds ?? [action.userId!], next)
    const timeChanged =
        action.kind === 'setSchedule' &&
        (timeValue(mealAt) !== timeValue(plan.mealAt) ||
            timeValue(meetingAt) !== timeValue(plan.meetingAt))
    if (timeChanged) await notifications.cancelReminders(sql, id)
    if ((selected && !plan.selectedOptionId) || timeChanged)
        await notifications.scheduleReminders(sql, id, next)
    if (action.kind === 'respond' && action.response === 'accepted')
        await notifications.scheduleReminders(sql, id, next, user)
    if (ended) await notifications.cancelPending(sql, id)
    if (action.kind === 'transition' && status === 'cancelled')
        await notifications.notifyChange(sql, id, user, next, 'cancelled')
    if ((action.kind === 'confirm' || action.kind === 'setSchedule') && status === 'confirmed') {
        if (plan.status !== 'confirmed')
            await notifications.notifyChange(sql, id, user, next, 'confirmed')
        else if (
            selected !== plan.selectedOptionId ||
            timeChanged ||
            (action.kind === 'setSchedule' &&
                (action.meetingPlace !== undefined || updated.timeZone !== plan.timeZone))
        )
            await notifications.notifyChange(sql, id, user, next, 'changed')
    }
    if (ended || action.kind === 'confirm' || action.kind === 'setSchedule')
        await notifications.refreshActivities(sql, id)
    return updated
}
