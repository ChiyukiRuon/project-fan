import { useEffect, useRef, useState, type RefObject } from 'react'
import { Button, Spinner } from '@heroui/react'
import { Scan } from 'lucide-react'
import { travelCamera, type travelMap } from '@fan/core'
import { colors } from '@fan/design-tokens'
import { ErrorToast, useDelayedFlag } from '../../../ui'
import { loadMapSdk } from '../../places/amap-sdk'
import styles from './plan-travel-times.module.css'

type Sdk = NonNullable<Window['AMap']>
type MapView = InstanceType<Sdk['Map']>

export function TravelMap({
    scene,
    index,
    panel,
}: {
    scene: ReturnType<typeof travelMap>
    index: number
    panel: RefObject<HTMLDivElement | null>
}) {
    const host = useRef<HTMLDivElement>(null)
    const [view, setView] = useState<{ sdk: Sdk; map: MapView } | null>()
    const [attempt, retry] = useState(0)
    const fit = useRef<() => void>(() => {})
    const waiting = useDelayedFlag(view === undefined)
    useEffect(() => {
        let active = true
        let map: MapView | undefined
        let timer: ReturnType<typeof setTimeout>
        function fail() {
            if (!active) return
            active = false
            map?.destroy()
            setView(null)
        }
        loadMapSdk()
            .then((sdk) => {
                if (!active || !host.current) return
                if (!sdk) return fail()
                const instance = new sdk.Map(host.current, { zoom: 4, resizeEnable: true })
                map = instance
                timer = setTimeout(fail, 10000)
                instance.on('complete', () => {
                    if (!active) return
                    clearTimeout(timer)
                    setView((prev) => (prev?.map === instance ? prev : { sdk, map: instance }))
                })
            })
            .catch(fail)
        return () => {
            clearTimeout(timer)
            if (active) map?.destroy()
            active = false
        }
    }, [attempt])

    useEffect(() => {
        if (!view || !host.current || !panel.current) return
        const canvas = host.current,
            sheet = panel.current
        const recenter = () => {
            const bottom = canvas.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top
            canvas.style.setProperty('--panel-height', bottom + 'px')
            const camera = travelCamera(scene, canvas.clientWidth, canvas.clientHeight, bottom)
            view.map.setZoomAndCenter(camera.zoom, [camera.longitude, camera.latitude], true)
        }
        fit.current = recenter
        const resize = new ResizeObserver(recenter)
        resize.observe(canvas)
        resize.observe(sheet)
        recenter()
        return () => resize.disconnect()
    }, [view, scene, panel])

    useEffect(() => {
        if (!view) return
        const { sdk, map } = view
        const lines = scene.paths.map(({ points, index: i }) => {
            const selected = i === index
            return new sdk.Polyline({
                path: points,
                strokeWeight: selected ? 6 : 4,
                strokeOpacity: selected ? 1 : 0.7,
                strokeColor: selected ? colors.accent : colors.muted,
                isOutline: selected,
                outlineColor: colors.surface,
                lineJoin: 'round',
                zIndex: selected ? 80 : 60,
            })
        })
        const pins = scene.pins.map((pin) => {
            const content = document.createElement('span')
            content.className = styles.pin!
            content.textContent = pin.active ? '起' : '终'
            content.style.backgroundColor = pin.active ? colors.accent : colors.warning
            return new sdk.Marker({
                position: [pin.longitude, pin.latitude],
                content,
                anchor: 'center',
                bubble: true,
                zIndex: 110,
            })
        })
        const overlays = [...lines, ...pins]
        if (overlays.length) map.add(overlays)
        return () => {
            if (overlays.length && host.current) map.remove(overlays)
        }
    }, [view, scene, index])

    return (
        <>
            <div ref={host} className={styles.canvas} aria-label="交互式路线地图" />
            <div className={styles.mapControls}>
                {waiting && <Spinner aria-label="地图加载中" size="sm" />}
                {view === null && <ErrorToast message="动态地图加载失败，请重试" />}
                {view === null && (
                    <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => {
                            setView(undefined)
                            retry((n) => n + 1)
                        }}
                    >
                        重新加载地图
                    </Button>
                )}
                {view && (
                    <Button
                        isIconOnly
                        aria-label="显示完整路线"
                        variant="secondary"
                        onPress={() => fit.current()}
                    >
                        <Scan size={19} />
                    </Button>
                )}
            </div>
        </>
    )
}
