import { useEffect, useRef, useState } from 'react'
import { LocateFixed, ScanSearch } from 'lucide-react'
import type { Client } from '@fan/client'
import type { Coordinates, Place } from '@fan/contracts'
import { projectToStaticMap } from '@fan/core'
import { useStaticMap } from '@fan/hooks'
import { loadMapSdk, readPoint } from './amap-sdk'
import styles from './place-map.module.css'

export interface PlaceMapProps {
    api: Pick<Client, 'mapImage'>
    location?: Coordinates
    cityCenter?: Coordinates
    places: readonly Place[]
    selectedIndex: number
    enabled: boolean
    onSelect: (index: number) => void
}

interface InteractiveProps extends PlaceMapProps {
    onCenterChange: (center: Coordinates | null) => void
    onPick: (point: Coordinates) => void
    onNearby?: (center: Coordinates) => void
}

type Sdk = NonNullable<Window['AMap']>
type MapView = InstanceType<Sdk['Map']>

export function PlaceMap(props: InteractiveProps) {
    if (!props.enabled) return null
    return <InteractiveMap {...props} />
}

function InteractiveMap(props: InteractiveProps) {
    const container = useRef<HTMLDivElement>(null)
    const { onPick, places, selectedIndex, onSelect, location, onCenterChange } = props
    const { cityCenter, onNearby } = props
    const interacted = useRef(false)
    const [view, setView] = useState<{ sdk: Sdk; map: MapView } | null>()
    const initial = useRef(places[selectedIndex]?.coordinates ?? location)
    const activeMap = useRef<MapView | null>(null)
    const select = useRef(onSelect)
    useEffect(() => {
        select.current = onSelect
    }, [onSelect])

    useEffect(() => {
        let active = true
        let timer: ReturnType<typeof setTimeout>
        loadMapSdk()
            .then((sdk) => {
                if (!active || !container.current) return
                if (!sdk) return setView(null)
                const point = initial.current
                const instance = new sdk.Map(container.current, {
                    zoom: point ? 16 : 12,
                    center: point ? [point.longitude, point.latitude] : undefined,
                    resizeEnable: true,
                })
                activeMap.current = instance
                timer = setTimeout(() => {
                    active = false
                    instance.destroy()
                    activeMap.current = null
                    setView(null)
                }, 10000)
                instance.on('complete', () => {
                    if (!active) return
                    clearTimeout(timer)
                    setView((current) =>
                        current?.map === instance ? current : { sdk, map: instance },
                    )
                })
                instance.on('dragstart', () => {
                    interacted.current = true
                })
                instance.on('click', ({ lnglat }) => {
                    interacted.current = true
                    onPick(readPoint(lnglat))
                })
            })
            .catch(() => {
                if (active) setView(null)
            })
        return () => {
            active = false
            clearTimeout(timer)
            activeMap.current?.destroy()
            activeMap.current = null
        }
    }, [onPick])

    useEffect(() => {
        if (view === null) return onCenterChange(null)
        if (!view || view.map !== activeMap.current) return
        const update = () => onCenterChange(readPoint(view.map.getCenter()))
        update()
        view.map.on('moveend', update)
        return () => {
            if (activeMap.current === view.map) view.map.off('moveend', update)
        }
    }, [view, onCenterChange])

    useEffect(() => {
        if (!view || view.map !== activeMap.current || !location) return
        const { sdk, map } = view
        const content = document.createElement('span')
        content.className = styles.location!
        content.title = '我的位置'
        const position: [number, number] = [location.longitude, location.latitude]
        const marker = new sdk.Marker({
            position,
            content,
            anchor: 'center',
            bubble: true,
            zIndex: 50,
        })
        map.add([marker])
        if (!interacted.current && !initial.current) map.setZoomAndCenter(15, position, true)
        return () => {
            if (activeMap.current === map) map.remove([marker])
        }
    }, [view, location])

    useEffect(() => {
        if (!view || view.map !== activeMap.current || !cityCenter) return
        interacted.current = true
        view.map.setZoomAndCenter(12, [cityCenter.longitude, cityCenter.latitude], true)
    }, [view, cityCenter])

    useEffect(() => {
        if (!view || view.map !== activeMap.current) return
        const { sdk, map } = view
        const markers = places.flatMap((place, index) => {
            if (!place.coordinates) return []
            const content = document.createElement('span')
            content.className = styles.marker!
            content.textContent = String(index + 1)
            content.title = place.placeName
            content.dataset.selected = String(index === selectedIndex)
            const marker = new sdk.Marker({
                position: [place.coordinates.longitude, place.coordinates.latitude],
                content,
                anchor: 'center',
                bubble: false,
                zIndex: index === selectedIndex ? 200 : 100,
            })
            marker.on('click', () => select.current(index))
            return [marker]
        })
        if (!markers.length) return
        interacted.current = true
        map.add(markers)
        const point = places[selectedIndex]?.coordinates
        if (point)
            map.setZoomAndCenter(
                Math.max(16, map.getZoom()),
                [point.longitude, point.latitude],
                true,
            )
        return () => {
            if (activeMap.current === map) map.remove(markers)
        }
    }, [view, places, selectedIndex])

    if (view === null) return <StaticMap {...props} />
    return (
        <div className={styles.interactive}>
            <div ref={container} className={styles.canvas} aria-label="高德动态地图" />
            {view ? (
                <>
                    {onNearby && (
                        <button
                            type="button"
                            className={styles.nearby}
                            onClick={() => {
                                interacted.current = true
                                onNearby(readPoint(view.map.getCenter()))
                            }}
                        >
                            <ScanSearch size={16} />
                            搜此区域
                        </button>
                    )}
                    <div className={styles.zoom}>
                        <button
                            type="button"
                            className={styles.zoomBtn}
                            aria-label="放大"
                            onClick={() => view.map.zoomIn()}
                        >
                            +
                        </button>
                        <button
                            type="button"
                            className={styles.zoomBtn}
                            aria-label="缩小"
                            onClick={() => view.map.zoomOut()}
                        >
                            −
                        </button>
                        {location && (
                            <button
                                type="button"
                                className={styles.zoomBtn}
                                aria-label="回到我的位置"
                                onClick={() =>
                                    view.map.setZoomAndCenter(
                                        16,
                                        [location.longitude, location.latitude],
                                        true,
                                    )
                                }
                            >
                                <LocateFixed size={17} />
                            </button>
                        )}
                    </div>
                </>
            ) : (
                <p role="status" className={styles.loading}>
                    地图加载中…
                </p>
            )}
        </div>
    )
}

function StaticMap({
    api,
    places,
    selectedIndex,
    enabled,
    onSelect,
    location,
    cityCenter,
}: PlaceMapProps) {
    const { center, zoom, isOverview, canZoomIn, canZoomOut, zoomIn, zoomOut, image, markError } =
        useStaticMap(api, places, selectedIndex, enabled, cityCenter ?? location)

    return (
        <div className={styles.map}>
            {image ? (
                <>
                    <img src={image} alt="高德地图" className={styles.image} onError={markError} />
                    {places.map((place, index) => {
                        if (!place.coordinates) return null
                        const { xPercent, yPercent } = projectToStaticMap(
                            place.coordinates,
                            center,
                            zoom,
                        )
                        return (
                            <button
                                key={index}
                                type="button"
                                tabIndex={-1}
                                className={styles.pin}
                                style={{ left: `${xPercent}%`, top: `${yPercent}%` }}
                                aria-label={place.placeName}
                                aria-pressed={selectedIndex === index}
                                onClick={() => onSelect(index)}
                            >
                                {index + 1}
                            </button>
                        )
                    })}
                    {!isOverview && (
                        <div className={styles.zoom}>
                            <button
                                type="button"
                                className={styles.zoomBtn}
                                disabled={!canZoomIn}
                                aria-label="放大"
                                onClick={zoomIn}
                            >
                                +
                            </button>
                            <button
                                type="button"
                                className={styles.zoomBtn}
                                disabled={!canZoomOut}
                                aria-label="缩小"
                                onClick={zoomOut}
                            >
                                −
                            </button>
                        </div>
                    )}
                </>
            ) : (
                <p className={styles.fallback}>
                    {image === null ? '地图暂不可用' : '地图加载中…'}
                </p>
            )}
        </div>
    )
}
