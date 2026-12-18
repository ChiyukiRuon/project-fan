import type { Coordinates } from '@fan/contracts'

type Position = [number, number]
interface LngLat {
    getLng(): number
    getLat(): number
}

interface Overlay {
    on(event: 'click', handler: () => void): void
}

interface MapView {
    on(event: 'click', handler: (event: { lnglat: LngLat }) => void): void
    on(event: 'complete' | 'dragstart' | 'moveend', handler: () => void): void
    off(event: 'moveend', handler: () => void): void
    getCenter(): LngLat
    getZoom(): number
    zoomIn(): void
    zoomOut(): void
    setZoomAndCenter(zoom: number, center: Position, immediately: boolean): void
    add(markers: Overlay[]): void
    remove(markers: Overlay[]): void
    destroy(): void
}

interface MapSdk {
    Map: new (
        element: HTMLElement,
        options: { zoom: number; center?: Position; resizeEnable: boolean },
    ) => MapView
    Marker: new (options: {
        content: HTMLElement
        position: Position
        anchor: 'center'
        bubble: boolean
        zIndex: number
    }) => Overlay
    Polyline: new (options: {
        path: Position[]
        strokeColor: string
        strokeWeight: number
        strokeOpacity: number
        isOutline: boolean
        outlineColor: string
        lineJoin: 'round'
        zIndex: number
    }) => Overlay
}

declare global {
    interface Window {
        AMap?: MapSdk
        _AMapSecurityConfig?: { serviceHost: string }
        fanMapReady?: () => void
    }
}

export function readPoint(point: LngLat): Coordinates {
    return {
        longitude: Number(point.getLng().toFixed(6)),
        latitude: Number(point.getLat().toFixed(6)),
    }
}

async function load() {
    const serviceHost = location.origin + '/_AMapService'
    const response = await fetch(serviceHost + '/config', { signal: AbortSignal.timeout(4000) })
    if (!response.ok) throw new Error('Map configuration unavailable')
    const { key } = await response.json()
    if (!key) return null

    window._AMapSecurityConfig = { serviceHost }
    return new Promise<MapSdk>((resolve, reject) => {
        const script = document.createElement('script')
        const timer = setTimeout(fail, 10000)
        function fail() {
            clearTimeout(timer)
            script.remove()
            delete window.fanMapReady
            reject(new Error('Map SDK unavailable'))
        }
        window.fanMapReady = () => {
            if (!window.AMap?.Map) return fail()
            clearTimeout(timer)
            delete window.fanMapReady
            resolve(window.AMap)
        }
        script.onerror = fail
        script.src =
            'https://webapi.amap.com/maps?' +
            new URLSearchParams({
                v: '2.0',
                key,
                callback: 'fanMapReady',
            })
        document.head.append(script)
    })
}

let loading: Promise<MapSdk | null> | undefined
export function loadMapSdk() {
    loading ??= load().catch(() => {
        loading = undefined
        return null
    })
    return loading
}
