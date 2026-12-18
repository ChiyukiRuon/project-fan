import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Image, PanResponder, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Button, PressableFeedback, Spinner, Surface } from 'heroui-native'
import { CircleDot, LocateFixed, MapPin, MapPinned, Minus, Plus } from 'lucide-react-native'
import type { CityOption, Coordinates, Place } from '@fan/contracts'
import {
    distanceMeters,
    formatDistance,
    getErrorText,
    MAP_OVERVIEW,
    MAP_ZOOM,
    projectToStaticMap,
    STATIC_MAP_SIZE,
} from '@fan/core'
import { colors, radius } from '@fan/design-tokens'
import { usePlacePicker, usePlaceSuggestions, type WorkspaceState } from '@fan/hooks'
import { ErrorToast, Action, Field, Sheet, styles, useDelayedFlag } from './ui'
import { locate } from './device'
import { mapPoint } from './geo'
import { MapPanel } from './native-map'

type Api = WorkspaceState['api']
type Picker = ReturnType<typeof usePlacePicker>
const citiesCache = new WeakMap<Api, CityOption[]>()
function Cities({ api, picker, close }: { api: Api; picker: Picker; close: () => void }) {
    const [query, setQuery] = useState('')
    const [cities, setCities] = useState(() => citiesCache.get(api))
    const [failed, setFailed] = useState(false)
    const [retry, setRetry] = useState(0)
    const loading = useDelayedFlag(!cities && !failed)
    useEffect(() => {
        if (cities) return
        let active = true
        api.cities().then(
            (list) => {
                citiesCache.set(api, list)
                if (active) setCities(list)
            },
            () => {
                if (active) setFailed(true)
            },
        )
        return () => {
            active = false
        }
    }, [api, cities, retry])
    const matches = cities?.filter(
        (item) => item.name.includes(query.trim()) || item.province.includes(query.trim()),
    )
    function select(city: CityOption | null) {
        picker.chooseCity(city)
        close()
    }
    return (
        <Sheet title="选择城市" fixedHeight={590} close={close}>
            <Field label="搜索城市或省份" value={query} onChange={setQuery} />
            {picker.detectedCity && (
                <Action
                    variant="secondary"
                    label={picker.detectedCity.name + ' · 当前定位'}
                    onPress={() => select(null)}
                />
            )}
            <View style={{ minHeight: 320, gap: 8 }}>
                {loading && <Spinner />}
                {failed && <ErrorToast message="获取城市失败，请重试" />}
                {failed && (
                    <Action
                        label="重新加载城市"
                        onPress={() => {
                            setFailed(false)
                            setRetry(retry + 1)
                        }}
                    />
                )}
                {matches?.length === 0 && <Text style={styles.muted}>未找到相关城市</Text>}
                {matches?.map((city) => (
                    <PressableFeedback
                        key={city.region}
                        onPress={() => select(city)}
                        style={[
                            styles.row,
                            {
                                padding: 12,
                                backgroundColor:
                                    picker.city?.region === city.region
                                        ? colors.accentSoft
                                        : colors.surface,
                                borderRadius: radius.control,
                            },
                        ]}
                    >
                        <Text style={styles.body}>{city.name}</Text>
                        {city.province !== city.name && (
                            <Text style={styles.muted}>{city.province}</Text>
                        )}
                    </PressableFeedback>
                ))}
            </View>
        </Sheet>
    )
}

const maps = new WeakMap<Api, Map<string, Promise<string>>>()
export function useMapImage(api: Api, point?: Coordinates, zoom: number = MAP_ZOOM.default) {
    const { latitude, longitude } = point ?? {}
    const key = [longitude, latitude, zoom].join(',')
    const [result, setResult] = useState<{ key: string; image: string | null }>()
    useEffect(() => {
        if (latitude === undefined || longitude === undefined) return
        let active = true
        const cache = maps.get(api) ?? new Map<string, Promise<string>>()
        maps.set(api, cache)
        const timer = setTimeout(
            () => {
                let task = cache.get(key)
                if (!task) {
                    task = api.mapImage({ center: { latitude, longitude }, zoom })
                    if (cache.size >= 32) cache.delete(cache.keys().next().value!)
                    cache.set(key, task)
                    task.catch(() => {
                        if (cache.get(key) === task) cache.delete(key)
                    })
                }
                task.then(
                    (image) => {
                        if (active) setResult({ image, key })
                    },
                    () => {
                        if (active) setResult({ image: null, key })
                    },
                )
            },
            cache.has(key) ? 0 : 150,
        )
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [api, key, latitude, longitude, zoom])
    return {
        image: result?.key === key ? result.image : undefined,
        previous: result?.image,
        fail: () => setResult({ key, image: null }),
    }
}

function PlaceMap({ api, picker }: { api: Api; picker: Picker }) {
    const fallback = picker.cityCenter ?? picker.location ?? MAP_OVERVIEW
    const focus = picker.selected?.coordinates ?? fallback
    const [pan, setPan] = useState<Coordinates>()
    const center = pan ?? focus
    const [zoom, setZoom] = useState<number>(
        focus === MAP_OVERVIEW ? MAP_ZOOM.overview : MAP_ZOOM.default,
    )
    const { setMapCenter } = picker
    const size = useRef({ width: 1, height: 1 })
    useEffect(() => {
        setPan(undefined)
        if (focus !== MAP_OVERVIEW) setZoom((level) => (level < 10 ? MAP_ZOOM.default : level))
    }, [focus])
    useEffect(() => {
        setMapCenter(center === MAP_OVERVIEW ? null : center)
    }, [center, setMapCenter])
    const { image, previous, fail } = useMapImage(api, center, zoom)
    const loading = useDelayedFlag(image === undefined)
    const drag = useMemo(
        () =>
            PanResponder.create({
                onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 8,
                onPanResponderRelease: (_, g) =>
                    setPan(
                        mapPoint(
                            center,
                            zoom,
                            0.5 - g.dx / size.current.width,
                            0.5 - g.dy / size.current.height,
                        ),
                    ),
            }),
        [center, zoom],
    )
    return (
        <Surface variant="transparent" style={[styles.transparent, { gap: 8 }]}>
            <View
                {...drag.panHandlers}
                style={{
                    aspectRatio: STATIC_MAP_SIZE.width / STATIC_MAP_SIZE.height,
                    overflow: 'hidden',
                    borderRadius: radius.control,
                    backgroundColor: colors.surfaceMuted,
                }}
                onLayout={(e) => {
                    size.current = e.nativeEvent.layout
                }}
            >
                <PressableFeedback
                    animation={false}
                    accessibilityLabel="在地图上选点"
                    style={[StyleSheet.absoluteFill, styles.center]}
                    onPress={(e) => {
                        if (!image) return
                        const point = mapPoint(
                            center,
                            zoom,
                            e.nativeEvent.locationX / size.current.width,
                            e.nativeEvent.locationY / size.current.height,
                        )
                        setPan(point)
                        picker.pickPoint(point)
                    }}
                >
                    {previous && (
                        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                            <Image
                                style={StyleSheet.absoluteFill}
                                source={{ uri: previous }}
                                onError={fail}
                            />
                        </View>
                    )}
                    {loading && <Spinner />}
                    {image === null && (
                        <>
                            <ErrorToast message="地图暂不可用，请稍后重试" />
                            <Text style={styles.muted}>请切换到列表搜索</Text>
                        </>
                    )}
                </PressableFeedback>
                {!!image &&
                    picker.places.map((place, i) => {
                        if (!place.coordinates) return null
                        const { xPercent, yPercent } = projectToStaticMap(
                            place.coordinates,
                            center,
                            zoom,
                        )
                        if (xPercent < 0 || xPercent > 100 || yPercent < 0 || yPercent > 100)
                            return null
                        const active = i === picker.index
                        return (
                            <PressableFeedback
                                key={i}
                                accessibilityLabel={place.placeName}
                                onPress={() => {
                                    setPan(undefined)
                                    picker.setIndex(i)
                                }}
                                style={{
                                    position: 'absolute',
                                    left: `${xPercent}%`,
                                    top: `${yPercent}%`,
                                    marginLeft: -14,
                                    marginTop: -14,
                                    width: 28,
                                    height: 28,
                                    borderRadius: 14,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: active ? colors.accent : colors.surface,
                                    borderColor: colors.accent,
                                    borderWidth: 1,
                                    zIndex: active ? 2 : 1,
                                }}
                            >
                                <Text style={{ color: active ? colors.surface : colors.accent }}>
                                    {i + 1}
                                </Text>
                            </PressableFeedback>
                        )
                    })}
            </View>
            <View style={styles.wrap}>
                <Button
                    isIconOnly
                    size="sm"
                    variant="secondary"
                    accessibilityLabel="缩小"
                    isDisabled={zoom <= MAP_ZOOM.min}
                    onPress={() => setZoom(zoom - 1)}
                >
                    <Minus size={16} color={colors.accent} />
                </Button>
                <Button
                    isIconOnly
                    size="sm"
                    variant="secondary"
                    accessibilityLabel="放大"
                    isDisabled={zoom >= MAP_ZOOM.max}
                    onPress={() => setZoom(zoom + 1)}
                >
                    <Plus size={16} color={colors.accent} />
                </Button>
                {picker.location && (
                    <Button
                        size="sm"
                        variant="secondary"
                        isIconOnly
                        accessibilityLabel="回到当前位置"
                        onPress={() => {
                            setPan(picker.location!)
                            setZoom(MAP_ZOOM.default)
                        }}
                    >
                        <LocateFixed size={16} color={colors.accent} />
                    </Button>
                )}
                {picker.searchNearby && (
                    <Action
                        small
                        label="搜索此区域"
                        onPress={() => picker.searchNearby?.(center)}
                    />
                )}
            </View>
            <Text style={styles.caption}>拖动地图移动，轻点选址。地图数据由高德地图提供。</Text>
        </Surface>
    )
}

function PlacePicker({
    api,
    picker,
    change,
}: {
    api: Api
    picker: Picker
    change: (place: Place) => void
}) {
    const [map, setMap] = useState(false)
    const [cities, setCities] = useState(false)
    const { city, selected, status, setMapCenter } = picker
    const loading = useDelayedFlag(status === 'loading')
    const finding = useDelayedFlag(city === undefined)
    useEffect(() => {
        setMapCenter(null)
    }, [setMapCenter])
    const search = () => {
        setMap(false)
        picker.submitSearch()
    }
    return (
        <Sheet
            title="地图选点"
            fixedHeight={660}
            close={picker.closePicker}
            footer={
                <View style={styles.row}>
                    <View style={styles.grow}>
                        <Text numberOfLines={1} style={styles.accent}>
                            {selected?.placeName ?? '尚未选择地点'}
                        </Text>
                        <Text numberOfLines={1} style={styles.caption}>
                            {selected?.address ?? ' '}
                        </Text>
                    </View>
                    <Action
                        disabled={!selected}
                        label="确认选点"
                        onPress={() => {
                            if (selected) {
                                change(selected)
                                picker.closePicker()
                            }
                        }}
                    />
                </View>
            }
        >
            <View style={[styles.row, { alignItems: 'flex-end' }]}>
                <View style={styles.grow}>
                    <Field
                        label="搜索地点"
                        placeholder="输入商圈或店名"
                        maxLength={80}
                        value={picker.keyword}
                        onChange={picker.updateKeyword}
                        onSearch={search}
                    />
                </View>
                <Action
                    label="搜索"
                    onPress={search}
                    disabled={!picker.keyword.trim() || picker.noRegion}
                />
            </View>
            {picker.noRegion && <ErrorToast message="无法定位，请选择城市" />}
            <View style={styles.row}>
                <Text style={[styles.muted, styles.grow]}>
                    {city?.name ??
                        (finding ? '正在定位城市…' : picker.noRegion ? '请选择城市' : '')}
                </Text>
                <Action
                    small
                    label={city ? '切换城市' : '选择城市'}
                    variant="ghost"
                    onPress={() => setCities(true)}
                />
            </View>
            <View style={styles.row}>
                <Action
                    small
                    label="列表"
                    variant={map ? 'secondary' : 'primary'}
                    onPress={() => setMap(false)}
                />
                <Action
                    small
                    label="地图"
                    variant={map ? 'primary' : 'secondary'}
                    onPress={() => setMap(true)}
                />
                {loading && <Spinner size="sm" />}
            </View>
            <View style={{ minHeight: 265 }}>
                {map && (
                    <MapPanel picker={picker}>
                        <PlaceMap api={api} picker={picker} />
                    </MapPanel>
                )}
                {!map && (
                    <ScrollView
                        nestedScrollEnabled
                        keyboardShouldPersistTaps="handled"
                        style={{ height: 265 }}
                    >
                        {picker.places.map((item, index) => (
                            <PressableFeedback
                                key={index}
                                onPress={() => picker.setIndex(index)}
                                style={{
                                    padding: 12,
                                    borderRadius: radius.control,
                                    backgroundColor:
                                        index === picker.index ? colors.accentSoft : colors.surface,
                                }}
                            >
                                <Text style={styles.body}>
                                    {index + 1}. {item.placeName}
                                </Text>
                                {!!item.address && <Text style={styles.muted}>{item.address}</Text>}
                                {picker.location && item.coordinates && (
                                    <Text style={styles.caption}>
                                        距我{' '}
                                        {formatDistance(
                                            distanceMeters(picker.location, item.coordinates),
                                        )}
                                    </Text>
                                )}
                            </PressableFeedback>
                        ))}
                        {status === 'idle' && !selected && (
                            <Action
                                label="在地图上直接选点"
                                variant="secondary"
                                onPress={() => setMap(true)}
                            />
                        )}
                    </ScrollView>
                )}
                {status === 'error' && <ErrorToast message={getErrorText(picker.error)} />}
                <Text style={styles.muted}>{status === 'empty' ? '找不到相关地点' : ''}</Text>
            </View>
            {cities && <Cities api={api} picker={picker} close={() => setCities(false)} />}
        </Sheet>
    )
}

export function PlaceField({
    workspace: { api },
    label,
    value,
    change,
    suggest = false,
    children,
}: {
    workspace: WorkspaceState
    label: string
    value?: Place
    change: (p?: Place) => void
    suggest?: boolean
    children?: ReactNode
}) {
    const { keyword, results, status, clear, submit } = usePlaceSuggestions(api, value, suggest)
    const picker = usePlacePicker(api, value, (signal) => locate(api, signal))
    const loading = useDelayedFlag(status === 'loading')
    const suggestions = (
        <>
            {status === 'error' && <ErrorToast message="搜索暂不可用，请稍后重试" />}
            {status === 'empty' && (
                <Text style={styles.muted}>未找到地点，请补充城市名或在地图上选点</Text>
            )}
            {results.map((place, i) => (
                <PressableFeedback
                    key={i}
                    onPress={() => {
                        change(place)
                        clear()
                    }}
                >
                    <Text style={styles.accent}>{place.placeName}</Text>
                    <Text style={styles.muted}>{place.address}</Text>
                </PressableFeedback>
            ))}
        </>
    )
    return (
        <Surface variant="transparent" style={[styles.transparent, { gap: 6 }]}>
            <View
                style={[
                    styles.row,
                    suggest ? { gap: 8, minHeight: 46 } : { alignItems: 'flex-end' },
                ]}
            >
                {suggest &&
                    (children ? (
                        <CircleDot size={16} color={colors.accent} />
                    ) : (
                        <MapPin size={16} color={colors.accent} />
                    ))}
                <View style={styles.grow}>
                    <Field
                        compact={suggest}
                        label={label}
                        value={value?.placeName ?? ''}
                        placeholder={suggest ? label : '输入地点名称'}
                        onChange={(placeName) => change(placeName ? { placeName } : undefined)}
                        onSearch={submit}
                    />
                </View>
                {suggest ? (
                    <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        accessibilityLabel={label + '地图选点'}
                        onPress={picker.openPicker}
                    >
                        <MapPinned size={19} color={colors.accent} />
                    </Button>
                ) : (
                    <Action
                        label="地图选点"
                        variant="secondary"
                        icon={<MapPin size={15} color={colors.accent} />}
                        onPress={picker.openPicker}
                    />
                )}
                {children}
            </View>
            {!suggest && !!value?.address && <Text style={styles.muted}>{value.address}</Text>}
            {!suggest && !!keyword && (
                <Action small variant="ghost" label="搜索地点" onPress={submit} />
            )}
            {suggest && keyword ? (
                <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    style={{ height: 164 }}
                    contentContainerStyle={{ gap: 8 }}
                >
                    {loading && <Spinner size="sm" />}
                    {suggestions}
                </ScrollView>
            ) : (
                suggestions
            )}
            {picker.open && <PlacePicker api={api} picker={picker} change={change} />}
        </Surface>
    )
}
