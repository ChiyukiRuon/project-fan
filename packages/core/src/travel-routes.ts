import type { Coordinates, RouteEstimate } from '@fan/contracts'
import { MAP_OVERVIEW, MAP_ZOOM } from './environment.ts'

type Point = [number, number]
type Path = { index: number; points: Point[] }

function north(latitude: number) {
    return (
        Math.asinh(Math.tan((Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180)) /
        (2 * Math.PI)
    )
}

export function travelMap(start?: Coordinates, end?: Coordinates, routes: RouteEstimate[] = []) {
    const focus = end ?? start ?? MAP_OVERVIEW
    let west = focus.longitude,
        east = west
    let low = focus.latitude,
        high = low
    function include(lng: number, lat: number) {
        west = Math.min(west, lng)
        east = Math.max(east, lng)
        low = Math.min(low, lat)
        high = Math.max(high, lat)
    }
    const pins = [start, end].flatMap((point, index) => {
        if (!point) return []
        include(point.longitude, point.latitude)
        return [{ ...point, index, active: index === 0 }]
    })
    // 合并首尾相接的路段，缺少轨迹的区间保持断开。
    const paths: Path[] = []
    routes.forEach((route, index) => {
        for (const line of route.lines ?? []) {
            if (line.length < 2) continue
            const previous = paths.at(-1)
            const last = previous?.points.at(-1)
            const joined =
                previous?.index === index &&
                last &&
                last[0] === line[0]![0] &&
                last[1] === line[0]![1]
            const path = joined ? previous : { index, points: [] }
            if (!joined) paths.push(path)
            for (let i = joined ? 1 : 0; i < line.length; i++) {
                const p = line[i]!
                include(p[0], p[1])
                path.points.push(p)
            }
        }
    })
    return {
        pins,
        paths,
        longitude: (west + east) / 2,
        centerY: (north(low) + north(high)) / 2,
        spanX: (east - west) / 360,
        spanY: north(high) - north(low),
    }
}

// 按底部面板上方的可见区域取景，缩放和平移由地图 SDK 处理。
export function travelCamera(
    map: ReturnType<typeof travelMap>,
    width: number,
    height: number,
    bottom: number,
    top = 0,
) {
    const pixelsX = Math.max(64, width - 96)
    const pixelsY = Math.max(64, height - bottom - top - 104)
    const scale = Math.min(pixelsX / map.spanX, pixelsY / map.spanY)
    const zoom =
        map.pins.length === 0
            ? MAP_ZOOM.overview
            : Math.max(MAP_ZOOM.min, Math.min(MAP_ZOOM.default, Math.floor(Math.log2(scale / 256))))
    const y = map.centerY - (bottom - top) / (2 * 256 * 2 ** zoom)
    return {
        longitude: map.longitude,
        latitude: (Math.atan(Math.sinh(y * 2 * Math.PI)) * 180) / Math.PI,
        zoom,
    }
}
