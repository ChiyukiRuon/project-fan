import { z } from 'zod'
import type { RouteEstimate, RouteMode } from '@fan/contracts'

const amount = z
    .union([z.number(), z.string().trim().min(1)])
    .pipe(z.coerce.number<string | number>().nonnegative())
const name = z.string().trim().catch('')
// 高德公交规划的步行、乘车段会将轨迹再包一层。
const polyline = z
    .union([z.string(), z.object({ polyline: z.string() })])
    .transform((line) => (typeof line === 'string' ? line : line.polyline))
    .catch('')
const step = z.object({
    polyline,
    road_name: name,
    road: name,
    name,
    step_distance: amount.catch(0),
    distance: amount.catch(0),
})
const steps = z.array(step).catch([])
const segment = z.object({
    walking: z.object({ steps }).nullish().catch(null),
    bus: z.object({ buslines: steps, steps }).nullish().catch(null),
    railway: step.nullish().catch(null),
    taxi: step.nullish().catch(null),
})
const path = z.object({
    distance: amount,
    duration: amount.optional().catch(undefined),
    cost: z.object({ duration: amount }).optional().catch(undefined),
    steps,
    segments: z.array(segment).catch([]),
})

type Point = [number, number]

function parseLine(polyline: string): Point[] {
    const points: Point[] = []
    for (const pair of polyline.split(';')) {
        const [x, y] = pair.split(',')
        if (!x?.trim() || !y?.trim()) continue
        const lng = Number(x),
            lat = Number(y)
        if (Math.abs(lng) <= 180 && Math.abs(lat) < 90) points.push([lng, lat])
    }
    return points
}

function describe(route: z.infer<typeof path>, mode: RouteMode) {
    const lines: Point[][] = []
    const names: string[] = []
    function draw(item: z.infer<typeof step>) {
        const line = parseLine(item.polyline)
        if (line.length > 1) lines.push(line)
    }
    if (mode === 'transit') {
        for (const { walking, bus, railway, taxi } of route.segments) {
            walking?.steps.forEach(draw)
            // 同一段的多条公交线互为备选，不依次换乘。
            const ride = bus?.buslines[0] ?? bus?.steps[0] ?? railway ?? taxi
            if (!ride) continue
            draw(ride)
            const label = ride.name.split(/[（(]/)[0]?.trim()
            if (label) names.push(label)
        }
    } else {
        const distances = new Map<string, number>()
        for (const item of route.steps) {
            draw(item)
            const road = item.road_name || item.road
            if (road)
                distances.set(
                    road,
                    (distances.get(road) ?? 0) + (item.step_distance || item.distance),
                )
        }
        const main = [...distances.keys()]
            .sort((a, b) => distances.get(b)! - distances.get(a)!)
            .slice(0, 2)
        for (const road of distances.keys()) if (main.includes(road)) names.push(road)
    }
    const summary =
        mode === 'transit' ? names.join(' → ') : names.length ? '途经' + names.join('、') : ''
    return { ...(lines.length && { lines }), ...(summary && { summary }) }
}

export function parseAmapRoutes(value: unknown, mode: RouteMode): RouteEstimate[] {
    const key = mode === 'transit' ? 'transits' : 'paths'
    const items = z.object({ [key]: z.array(z.unknown()) }).parse(value)[key]!
    const routes: RouteEstimate[] = []
    for (const item of items) {
        const route = path.safeParse(item).data
        const duration = route?.cost?.duration ?? route?.duration
        if (!route || duration === undefined) continue
        routes.push({
            distanceMeters: route.distance,
            durationSeconds: duration,
            ...describe(route, mode),
        })
    }
    return routes
}
