import { getTravelTarget } from '@fan/core'
import type { TravelRequest } from '@fan/contracts'
import type { Sql } from '../../db.ts'
import { Failure } from '../../shared/failure.ts'
import { refreshActivities } from '../plans/notifications.repository.ts'
import { requireActiveMember } from '../plans/service.ts'
import type { EnvironmentService } from '../environment/service.ts'
import * as repository from './repository.ts'

interface Destination {
    id: string
    optionId: string
}

type WithDestination = <T>(
    work: (sql: Sql, user: string, target: Destination) => Promise<T>,
) => Promise<T>

async function travelPlan(sql: Sql, user: string, { id, optionId }: Destination) {
    const plan = await requireActiveMember(sql, user, id)
    const target = getTravelTarget(plan)
    if (!target || target.id !== optionId) throw new Failure(409, 'destination_changed')
    return { id: plan.id, destination: target.place.coordinates }
}

export async function list(sql: Sql, user: string, target: Destination) {
    const { id } = await travelPlan(sql, user, target)
    return repository.travelTimes(sql, id)
}

export async function publish(
    withDestination: WithDestination,
    environment: Pick<EnvironmentService, 'routes'>,
    input: TravelRequest,
) {
    const plan = await withDestination(travelPlan)
    const destination = plan.destination ?? input.destination
    if (!destination) throw new Failure(400, 'destination_required')

    // Do not hold a database lock during routing or write the origin to plan history.
    const routes = await environment.routes({
        origin: input.origin,
        destination,
        mode: input.mode,
    })
    const route = input.routeId ? routes.find((item) => item.routeId === input.routeId) : routes[0]
    if (!route && input.routeId) throw new Failure(409, 'route_changed')
    if (!route) throw new Failure(404, 'route_unavailable')
    // Recheck membership and destination after the provider call, before writing.
    return withDestination(async (sql, user, target) => {
        const { id } = await travelPlan(sql, user, target)
        await repository.save(sql, id, user, input.mode, Math.ceil(route.durationSeconds))
        await refreshActivities(sql, id)
        return repository.travelTimes(sql, id)
    })
}

export async function remove(sql: Sql, user: string, target: Destination) {
    const { id } = await travelPlan(sql, user, target)
    await repository.remove(sql, id, user)
    await refreshActivities(sql, id)
    return repository.travelTimes(sql, id)
}
