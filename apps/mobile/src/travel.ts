import type { Client } from '@fan/client'
import type { PlanSummary, Profile, TravelTime } from '@fan/contracts'
import { getTravelTarget } from '@fan/core'

type TravelApi = Pick<Client, 'travelTimes' | 'shareTravelTime' | 'removeTravelTime'>
type LocalTravel = { key: string; api: TravelApi }
const sessions = new WeakMap<Client, Map<string, LocalTravel>>()

// 旧版服务端固定按餐厅算路。升级前只在当前会话保留集合行程的结果，不保存出发坐标。
export function mobileTravel(api: Client, plan: PlanSummary, me: Profile) {
    const target = getTravelTarget(plan)
    if (!target) return null
    if (target.id) {
        sessions.get(api)?.delete(plan.id)
        return { ...target, api, key: target.id }
    }
    let session = sessions.get(api)
    if (!session) {
        session = new Map()
        sessions.set(api, session)
    }
    const key = JSON.stringify(target.place)
    let local = session.get(plan.id)
    if (local?.key !== key) {
        let times: TravelTime[] = []
        local = {
            key,
            api: {
                travelTimes: async () => times,
                async shareTravelTime(_plan, _id, input) {
                    const destination = target.place.coordinates ?? input.destination
                    if (!destination) throw new Error('destination_required')
                    const { origin, mode } = input
                    const routes = await api.routes({ origin, mode, destination })
                    const route = routes.find(
                        (item) =>
                            (!input.routeId || item.routeId === input.routeId) &&
                            Number.isFinite(item.durationSeconds) &&
                            item.durationSeconds >= 0,
                    )
                    if (!route && input.routeId) throw new Error('route_changed')
                    if (!route) throw new Error('route_unavailable')
                    times = [
                        {
                            userId: me.id,
                            displayName: me.displayName,
                            durationSeconds: Math.ceil(route.durationSeconds),
                            updatedAt: new Date().toISOString(),
                            mode,
                        },
                    ]
                    return times
                },
                async removeTravelTime() {
                    times = []
                    return times
                },
            },
        }
        session.set(plan.id, local)
    }
    return { ...target, ...local }
}

export type MobileTravel = NonNullable<ReturnType<typeof mobileTravel>>
