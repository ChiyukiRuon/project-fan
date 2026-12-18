import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, Spinner, ToggleButton } from '@heroui/react'
import { LocateFixed, ScanSearch } from 'lucide-react'
import type { Client } from '@fan/client'
import type { Coordinates, Place } from '@fan/contracts'
import { projectToStaticMap } from '@fan/core'
import type { StaticMapPosition } from '@fan/core'
import { useStaticMap } from '@fan/hooks'
import { ErrorToast } from '../../ui'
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

interface MapPinProps {
    index: number
    label: string
    selected: boolean
    onSelect: (index: number) => void
    position?: StaticMapPosition
}

function MapPin({ index, label, selected, onSelect, position }: MapPinProps) {
    return (
        <ToggleButton
            variant="ghost"
            isIconOnly
            excludeFromTabOrder
            className={position ? styles.pin : styles.marker}
            style={
                position
                    ? { left: position.xPercent + '%', top: position.yPercent + '%' }
                    : undefined
            }
            aria-label={label}
            isSelected={selected}
            onPress={() => onSelect(index)}
        >
            {index + 1}
        </ToggleButton>
    )
}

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
    // The SDK positions the hosts. React owns the controls inside them.
    const pins = useMemo(() => {
        if (!view) return []
        return places.flatMap(({ coordinates, placeName }, index) => {
            if (!coordinates) return []
            const host = document.createElement('span')
            host.title = placeName
            return [{ coordinates, placeName, index, host }]
        })
    }, [view, places])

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
        const markers = pins.map(
            ({ coordinates, host, index }) =>
                new sdk.Marker({
                    position: [coordinates.longitude, coordinates.latitude],
                    content: host,
                    anchor: 'center',
                    bubble: false,
                    zIndex: index === selectedIndex ? 200 : 100,
                }),
        )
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
    }, [view, pins, places, selectedIndex])

    if (view === null) return <StaticMap {...props} />
    return (
        <div className={styles.interactive}>
            <div ref={container} className={styles.canvas} aria-label="高德动态地图" />
            {view ? (
                <>
                    {pins.map(({ host, placeName, index }) =>
                        createPortal(
                            <MapPin
                                index={index}
                                label={placeName}
                                selected={selectedIndex === index}
                                onSelect={onSelect}
                            />,
                            host,
                            index,
                        ),
                    )}
                    {onNearby && (
                        <Button
                            variant="ghost"
                            type="button"
                            className={styles.nearby}
                            onPress={() => {
                                interacted.current = true
                                onNearby(readPoint(view.map.getCenter()))
                            }}
                        >
                            <ScanSearch size={16} />
                            搜此区域
                        </Button>
                    )}
                    <div className={styles.zoom}>
                        <Button
                            variant="ghost"
                            isIconOnly
                            type="button"
                            className={styles.zoomBtn}
                            aria-label="放大"
                            onPress={() => view.map.zoomIn()}
                        >
                            +
                        </Button>
                        <Button
                            variant="ghost"
                            isIconOnly
                            type="button"
                            className={styles.zoomBtn}
                            aria-label="缩小"
                            onPress={() => view.map.zoomOut()}
                        >
                            −
                        </Button>
                        {location && (
                            <Button
                                variant="ghost"
                                isIconOnly
                                type="button"
                                className={styles.zoomBtn}
                                aria-label="回到我的位置"
                                onPress={() =>
                                    view.map.setZoomAndCenter(
                                        16,
                                        [location.longitude, location.latitude],
                                        true,
                                    )
                                }
                            >
                                <LocateFixed size={17} />
                            </Button>
                        )}
                    </div>
                </>
            ) : (
                <p role="status" className={styles.loading}>
                    <Spinner aria-label="地图加载中" />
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
                        return (
                            <MapPin
                                key={index}
                                index={index}
                                label={place.placeName}
                                selected={selectedIndex === index}
                                onSelect={onSelect}
                                position={projectToStaticMap(place.coordinates, center, zoom)}
                            />
                        )
                    })}
                    {!isOverview && (
                        <div className={styles.zoom}>
                            <Button
                                variant="ghost"
                                isIconOnly
                                type="button"
                                className={styles.zoomBtn}
                                isDisabled={!canZoomIn}
                                aria-label="放大"
                                onPress={zoomIn}
                            >
                                +
                            </Button>
                            <Button
                                variant="ghost"
                                isIconOnly
                                type="button"
                                className={styles.zoomBtn}
                                isDisabled={!canZoomOut}
                                aria-label="缩小"
                                onPress={zoomOut}
                            >
                                −
                            </Button>
                        </div>
                    )}
                </>
            ) : (
                <p className={styles.fallback}>
                    {image === null ? (
                        <>
                            <ErrorToast message="地图暂不可用，请稍后重试" />
                            请从列表中选择地点
                        </>
                    ) : (
                        <Spinner aria-label="地图加载中" />
                    )}
                </p>
            )}
        </div>
    )
}
