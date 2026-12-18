import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
    requireNativeComponent,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
    type NativeSyntheticEvent,
    type ViewProps,
} from 'react-native'
import { Button, Spinner, Surface } from 'heroui-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Scan } from 'lucide-react-native'
import { colors } from '@fan/design-tokens'
import type { Coordinates } from '@fan/contracts'
import { MAP_OVERVIEW, MAP_ZOOM, travelCamera, type travelMap } from '@fan/core'
import type { usePlacePicker } from '@fan/hooks'
import { hasMap } from './device'
import { ErrorToast, Action, styles, useDelayedFlag } from './ui'

type Pin = Coordinates & { index: number; active: boolean }
type MapEvent =
    | ({ kind: 'move' | 'pick' } & Coordinates)
    | { kind: 'select'; index: number }
    | { kind: 'ready' | 'error' }
interface MapProps extends ViewProps {
    scene: Coordinates & {
        zoom: number
        recenter: number
        pins: Pin[]
        lines: { active: boolean; points: number[] }[]
    }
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
            lines: [],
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

export function TravelMap({
    map,
    index,
    bottom,
}: {
    map: ReturnType<typeof travelMap>
    index: number
    bottom: number
}) {
    const { width, height } = useWindowDimensions()
    const { top } = useSafeAreaInsets()
    const [home, setHome] = useState(0)
    const [attempt, retry] = useState(0)
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
    const waiting = useDelayedFlag(status === 'loading')
    const lines = useMemo(
        () => map.paths.map(({ points, index }) => ({ index, points: points.flat() })),
        [map],
    )
    const scene = useMemo(
        () => ({
            ...travelCamera(map, width, height, bottom, top),
            recenter: home,
            pins: map.pins,
            lines: lines
                .map((line) => ({ points: line.points, active: line.index === index }))
                .sort((a, b) => Number(a.active) - Number(b.active)),
        }),
        [map, width, height, bottom, top, home, lines, index],
    )
    useEffect(() => {
        if (!NativeMap || status !== 'loading') return
        const timer = setTimeout(() => setStatus('error'), 12000)
        return () => clearTimeout(timer)
    }, [status])
    return (
        <Surface
            variant="transparent"
            style={[
                StyleSheet.absoluteFill,
                styles.transparent,
                { backgroundColor: colors.surfaceMuted },
            ]}
        >
            {NativeMap && status !== 'error' && (
                <NativeMap
                    key={attempt}
                    style={StyleSheet.absoluteFill}
                    scene={scene}
                    onMapEvent={({ nativeEvent: e }) => {
                        if (e.kind === 'ready' || e.kind === 'error') setStatus(e.kind)
                    }}
                />
            )}
            <View style={{ position: 'absolute', top: top + 12, right: 16 }}>
                {status === 'error' && <ErrorToast message="动态地图加载失败，请重试" />}
                {!NativeMap ? (
                    <Text style={styles.muted}>此设备暂不支持动态地图</Text>
                ) : status === 'error' ? (
                    <Action
                        small
                        variant="secondary"
                        label="重新加载地图"
                        onPress={() => {
                            retry((n) => n + 1)
                            setStatus('loading')
                        }}
                    />
                ) : status === 'ready' ? (
                    <Button
                        variant="secondary"
                        isIconOnly
                        accessibilityLabel="显示完整路线"
                        style={{ backgroundColor: colors.surface }}
                        onPress={() => setHome((n) => n + 1)}
                    >
                        <Scan size={19} color={colors.accent} />
                    </Button>
                ) : (
                    waiting && <Spinner size="sm" />
                )}
            </View>
        </Surface>
    )
}
