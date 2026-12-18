import { useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Button, Card, Spinner, Surface } from 'heroui-native'
import { LocateFixed, MapPin, Trash2 } from 'lucide-react-native'
import type { TravelRequest, TravelTime } from '@fan/contracts'
import { formatDistance, formatRouteDuration } from '@fan/core'
import { colors, radius } from '@fan/design-tokens'
import { useTravelRoutes, type useTravelTimes, type WorkspaceState } from '@fan/hooks'
import { modes, TravelModes } from './account'
import type { MobileTravel } from './travel'
import { locate } from './device'
import { PlaceField } from './places'
import { TravelMap } from './native-map'
import { Action, Sheet, styles, useDelayedFlag } from './ui'

const routeInset = 26

function RouteCards({
    preview,
    choose,
    waiting,
}: {
    preview: ReturnType<typeof useTravelRoutes>
    choose: (input: TravelRequest) => Promise<void>
    waiting: boolean
}) {
    const { routes, index, mode } = preview
    const [width, setWidth] = useState(0)
    const track = useRef<ScrollView>(null)
    const gap = 12
    const cardWidth = width - 2 * routeInset
    const stride = cardWidth + gap
    return (
        <Surface
            variant="transparent"
            style={[styles.transparent, { height: 110, marginHorizontal: -routeInset }]}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        >
            {cardWidth > 0 && (
                <ScrollView
                    ref={track}
                    horizontal
                    snapToInterval={stride}
                    decelerationRate="fast"
                    disableIntervalMomentum
                    contentContainerStyle={{ paddingHorizontal: routeInset, gap }}
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    style={{ height: 86, flexGrow: 0 }}
                    onContentSizeChange={() =>
                        track.current?.scrollTo({ x: index * stride, animated: false })
                    }
                    onMomentumScrollEnd={(e) =>
                        preview.select(Math.round(e.nativeEvent.contentOffset.x / stride))
                    }
                >
                    {routes.map((route, i) => (
                        <Card
                            key={route.routeId ?? i}
                            style={[styles.card, styles.row, local.route, { width: cardWidth }]}
                            accessibilityElementsHidden={i !== index}
                            importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}
                            pointerEvents={i === index ? 'auto' : 'none'}
                            accessibilityLabel={'方案 ' + (i + 1)}
                        >
                            <View style={[styles.grow, { gap: 2 }]}>
                                <Text numberOfLines={1} adjustsFontSizeToFit style={styles.heading}>
                                    {formatRouteDuration(route.durationSeconds)}
                                </Text>
                                <Text style={styles.caption}>
                                    {formatDistance(route.distanceMeters)}
                                </Text>
                                <Text numberOfLines={1} style={local.summary}>
                                    {route.summary ?? modes[mode].label + ' · 方案 ' + (i + 1)}
                                </Text>
                            </View>
                            <Action
                                small
                                label="选这条"
                                disabled={waiting}
                                onPress={() => {
                                    const input = preview.requestFor(i)
                                    if (input) return choose(input)
                                }}
                            />
                        </Card>
                    ))}
                </ScrollView>
            )}
            {routes.length > 1 && (
                <View style={[styles.row, { gap: 0, justifyContent: 'center' }]}>
                    {routes.map((route, i) => (
                        <Button
                            key={route.routeId}
                            variant="ghost"
                            isIconOnly
                            size="sm"
                            accessibilityLabel={
                                '方案 ' +
                                (i + 1) +
                                '，' +
                                formatRouteDuration(route.durationSeconds)
                            }
                            accessibilityState={{ selected: index === i }}
                            style={{ height: 24, width: 24, minWidth: 0, padding: 0 }}
                            onPress={() => {
                                track.current?.scrollTo({ x: i * stride, animated: true })
                                preview.select(i)
                            }}
                        >
                            <View
                                style={{
                                    width: 7,
                                    height: 7,
                                    borderRadius: 4,
                                    backgroundColor:
                                        index === i ? colors.accent : colors.lineStrong,
                                }}
                            />
                        </Button>
                    ))}
                </View>
            )}
        </Surface>
    )
}

export function TravelEditor({
    workspace: w,
    existing,
    travel,
    close,
}: {
    workspace: WorkspaceState
    existing?: TravelTime
    travel: Pick<ReturnType<typeof useTravelTimes>, 'saving' | 'update'> & { target: MobileTravel }
    close: () => void
}) {
    const { place, meeting, id } = travel.target
    const preview = useTravelRoutes(w.api, place, existing?.mode ?? w.profile!.preferredRouteMode)
    const { origin, mode, routes, index, error } = preview
    const [bottom, setBottom] = useState(350)
    const loading = useDelayedFlag(preview.loading)
    const locating = useDelayedFlag(preview.locating)
    const waiting = useDelayedFlag(travel.saving)
    const targetLabel = meeting ? '集合地点' : '用餐地点'
    async function save(value: TravelRequest | null) {
        if (travel.saving) return
        try {
            await travel.update(value)
            close()
        } catch (err) {
            preview.failed(err)
        }
    }
    return (
        <Sheet
            title="计算行程时间"
            horizontalInset={routeInset}
            close={close}
            background={<TravelMap map={preview.map} index={index} bottom={bottom} />}
            onPanelHeight={setBottom}
            leading={
                existing && (
                    <Button
                        variant="ghost"
                        isIconOnly
                        size="sm"
                        accessibilityLabel="移除我的行程时间"
                        isDisabled={waiting}
                        onPress={() => void save(null)}
                    >
                        <Trash2 size={16} color={colors.mutedStrong} />
                    </Button>
                )
            }
        >
            <TravelModes compact value={mode} change={preview.changeMode} />
            <Card style={[styles.card, local.stops]}>
                <PlaceField
                    workspace={w}
                    label="出发地点"
                    value={origin}
                    change={preview.changeOrigin}
                    suggest
                >
                    <Button
                        size="sm"
                        variant="ghost"
                        isIconOnly
                        accessibilityLabel="使用当前位置"
                        isDisabled={locating}
                        onPress={() =>
                            void preview.locate(
                                (signal) => locate(w.api, signal),
                                '定位失败，请检查定位权限或输入出发地址',
                            )
                        }
                    >
                        {locating ? (
                            <Spinner size="sm" />
                        ) : (
                            <LocateFixed size={19} color={colors.accent} />
                        )}
                    </Button>
                </PlaceField>
                <View style={local.divider}>
                    {place.coordinates ? (
                        <View style={[styles.row, { minHeight: 46 }]}>
                            <MapPin size={16} color={colors.accent} />
                            <Text style={styles.caption}>{targetLabel}</Text>
                            <Text style={[styles.body, styles.grow]} numberOfLines={1}>
                                {place.placeName}
                            </Text>
                        </View>
                    ) : (
                        <PlaceField
                            workspace={w}
                            label={targetLabel}
                            value={preview.target}
                            change={preview.changeTarget}
                            suggest
                        />
                    )}
                </View>
            </Card>
            {error ? (
                <View style={styles.row}>
                    <Text accessibilityRole="alert" style={[styles.error, styles.grow]}>
                        {error}
                    </Text>
                    <Action small variant="secondary" label="重试" onPress={preview.retry} />
                </View>
            ) : (
                !preview.searching && (
                    <View style={{ height: 110, justifyContent: 'center' }}>
                        {routes.length > 0 && !loading ? (
                            <RouteCards
                                key={routes.map((r) => r.routeId).join('-') + mode}
                                preview={preview}
                                choose={save}
                                waiting={waiting || locating}
                            />
                        ) : loading ? (
                            <Spinner size="sm" />
                        ) : (
                            !preview.loading && (
                                <Text style={[styles.muted, local.center]}>
                                    {preview.target?.coordinates
                                        ? '选择出发地点后查看路线'
                                        : '请选择行程终点'}
                                </Text>
                            )
                        )}
                    </View>
                )
            )}
            <Text style={[styles.caption, local.center]}>
                {id
                    ? '仅共享交通方式和预计用时，不共享出发地点。'
                    : '当前服务暂不支持共享此行程，结果仅在本次使用期间可见。'}
            </Text>
        </Sheet>
    )
}

const local = StyleSheet.create({
    route: { height: 86, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.md },
    summary: { fontSize: 13, color: colors.accentText, fontWeight: '500', lineHeight: 18 },
    stops: { borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 0, gap: 0 },
    divider: { borderTopWidth: 1, borderTopColor: colors.line },
    center: { textAlign: 'center' },
})
