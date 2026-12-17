import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
    requireNativeComponent,
    View,
    type NativeSyntheticEvent,
    type ViewProps,
} from 'react-native'
import { Surface } from 'heroui-native'
import type { Coordinates } from '@fan/contracts'
import { MAP_OVERVIEW, MAP_ZOOM } from '@fan/core'
import type { usePlacePicker } from '@fan/hooks'
import { hasMap } from './device'
import { Action, styles } from './ui'

type Pin = Coordinates & { index: number; active: boolean }
type MapEvent =
    | ({ kind: 'move' | 'pick' } & Coordinates)
    | { kind: 'select'; index: number }
    | { kind: 'ready' | 'error' }
interface MapProps extends ViewProps {
    scene: Coordinates & { zoom: number; recenter: number; pins: Pin[] }
    onMapEvent: (event: NativeSyntheticEvent<MapEvent>) => void
}
const NativeMap = hasMap ? requireNativeComponent<MapProps>('FanMap') : null

export function MapPanel({
    picker,
    children,
}: {
    picker: ReturnType<typeof usePlacePicker>
    children: ReactNode
}) {
    const [failed, setFailed] = useState(false)
    const [ready, setReady] = useState(false)
    const [home, setHome] = useState(0)
    const focus =
        picker.selected?.coordinates ?? picker.cityCenter ?? picker.location ?? MAP_OVERVIEW
    const [center, setCenter] = useState(focus)
    const { places, index, setMapCenter } = picker
    const target = home && picker.location ? picker.location : focus
    const scene = useMemo(
        () => ({
            ...target,
            recenter: home,
            zoom: target === MAP_OVERVIEW ? MAP_ZOOM.overview : MAP_ZOOM.default,
            pins: places.flatMap((place, i) =>
                place.coordinates ? [{ ...place.coordinates, index: i, active: i === index }] : [],
            ),
        }),
        [target, places, index, home],
    )
    useEffect(() => {
        setHome(0)
    }, [focus])
    useEffect(() => {
        if (!NativeMap || ready || failed) return
        const timer = setTimeout(() => setFailed(true), 12000)
        return () => clearTimeout(timer)
    }, [ready, failed])
    if (!NativeMap || failed) return <>{children}</>
    return (
        <Surface variant="transparent" style={[styles.transparent, { gap: 8 }]}>
            <NativeMap
                style={{ height: 245, width: '100%' }}
                scene={scene}
                onMapEvent={({ nativeEvent: e }) => {
                    if (e.kind === 'ready') setReady(true)
                    if (e.kind === 'error') setFailed(true)
                    if (e.kind === 'select') {
                        setHome(0)
                        picker.setIndex(e.index)
                    }
                    if (e.kind === 'pick') {
                        setHome(0)
                        picker.pickPoint({ latitude: e.latitude, longitude: e.longitude })
                    }
                    if (e.kind === 'move') {
                        const point = { latitude: e.latitude, longitude: e.longitude }
                        setCenter(point)
                        setMapCenter(point)
                    }
                }}
            />
            {(picker.location || picker.searchNearby) && (
                <View style={styles.wrap}>
                    {picker.location && (
                        <Action
                            small
                            label="定位"
                            variant="secondary"
                            onPress={() => setHome((n) => n + 1)}
                        />
                    )}
                    {picker.searchNearby && (
                        <Action
                            small
                            label="搜索此区域"
                            onPress={() => picker.searchNearby?.(center)}
                        />
                    )}
                </View>
            )}
        </Surface>
    )
}
