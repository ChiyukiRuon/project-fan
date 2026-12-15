import type { Coordinates } from '@fan/contracts'
import { STATIC_MAP_SIZE } from '@fan/core'

// Inverse of projectToStaticMap, using fractions of the displayed map.
export function mapPoint(center: Coordinates, zoom: number, x: number, y: number): Coordinates {
    const world = 256 * 2 ** zoom
    const north = Math.asinh(Math.tan((center.latitude * Math.PI) / 180))
    const offset = (((0.5 - y) * STATIC_MAP_SIZE.height) / world) * 2 * Math.PI
    const longitude = center.longitude + (((x - 0.5) * STATIC_MAP_SIZE.width) / world) * 360
    return {
        longitude: ((longitude + 540) % 360) - 180,
        latitude: Math.max(
            -85,
            Math.min(85, (Math.atan(Math.sinh(north + offset)) * 180) / Math.PI),
        ),
    }
}
