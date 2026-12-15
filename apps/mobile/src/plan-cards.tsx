import { useEffect, useState, type ReactNode } from 'react'
import { Image, Linking, StyleSheet, Text, View, type FlatList } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
    cancelAnimation,
    clamp,
    Easing,
    scrollTo,
    useAnimatedReaction,
    useAnimatedRef,
    useAnimatedScrollHandler,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withTiming,
    type AnimatedRef,
    type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { Card, Chip, PressableFeedback, Surface, Tabs } from 'heroui-native'
import {
    ArrowRight,
    CalendarDays,
    ChevronRight,
    Clock3,
    CloudSun,
    Flag,
    type LucideIcon,
    MapPin,
    Utensils,
} from 'lucide-react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import type { Coordinates, InvitePreview, PlanSummary } from '@fan/contracts'
import {
    EMPTY_SECTION_COPY,
    PLAN_STATUS_LABELS,
    formatDepartureTime,
    formatPlanTime,
    formatTravelDuration,
    formatWeatherSummary,
    getPlanPlaceText,
    getPlanRole,
    upcoming,
    weatherAdvice,
    type PlanGroups,
    type PlanSection,
} from '@fan/core'
import { colors, motion, radius, spacing, statusTones } from '@fan/design-tokens'
import { useMyTravelTime, usePlanWeather, type WorkspaceState } from '@fan/hooks'
import { Panel, Portrait, styles, useDelayedFlag } from './ui'
import { modes } from './account'
import { useMapImage } from './places'
import { EMPTY_PLAN_TITLES, PLAN_TABS, getPlanList, swipedPlanTab } from './navigation'

type Api = WorkspaceState['api']

function CardMap({ api, center, hero = false }: { api: Api; center: Coordinates; hero?: boolean }) {
    const { image, fail } = useMapImage(api, center)
    const bg = hero ? colors.heroBg : colors.surface
    if (!image) return null
    return (
        <Surface
            pointerEvents="none"
            variant="transparent"
            style={{
                borderRadius: 0,
                position: 'absolute',
                right: 0,
                top: 0,
                bottom: 0,
                width: '46%',
                padding: 0,
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            <Image
                style={[StyleSheet.absoluteFill, { opacity: 0.8 }]}
                source={{ uri: image }}
                onError={fail}
            />
            <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
                <Defs>
                    <LinearGradient id="fade" x1="0%" y1="0%" x2="75%" y2="0%">
                        <Stop offset="0" stopColor={bg} />
                        <Stop offset="1" stopColor={bg} stopOpacity={0} />
                    </LinearGradient>
                    <LinearGradient id="bottom" x1="0%" y1="44%" x2="0%" y2="83%">
                        <Stop offset="0" stopColor={bg} stopOpacity={0} />
                        <Stop offset="1" stopColor={bg} />
                    </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#fade)" />
                <Rect width="100%" height="100%" fill="url(#bottom)" />
            </Svg>
            <MapPin size={26} color={colors.surface} fill={colors.accent} />
        </Surface>
    )
}

export function TitleRow({ plan }: { plan: Pick<PlanSummary, 'title' | 'status'> }) {
    const tone = statusTones[plan.status]
    return (
        <View style={[styles.row, { alignItems: 'flex-start' }]}>
            <Text style={[styles.heading, styles.grow]}>{plan.title}</Text>
            <Chip size="sm" style={{ backgroundColor: tone.bg }}>
                <Chip.Label style={{ color: tone.fg }}>
                    {PLAN_STATUS_LABELS[plan.status]}
                </Chip.Label>
            </Chip>
        </View>
    )
}

function ArrangementRow({
    icon: Icon,
    label,
    children,
}: {
    icon: LucideIcon
    label: string
    children: ReactNode
}) {
    return (
        <View style={styles.row}>
            <Surface
                style={{
                    padding: spacing.small,
                    borderRadius: radius.control,
                    backgroundColor: colors.accentSoft,
                }}
            >
                <Icon size={16} color={colors.accent} />
            </Surface>
            <View style={styles.grow}>
                <Text style={styles.caption}>{label}</Text>
                {children}
            </View>
        </View>
    )
}

export function Arrangements({ plan }: { plan: PlanSummary | InvitePreview }) {
    return (
        <Panel>
            {(['meeting', 'meal'] as const).map((type) => {
                const meeting = type === 'meeting'
                const place = meeting ? plan.meetingPlace : plan.mealPlace
                const at = meeting ? plan.meetingAt : plan.mealAt
                if (meeting && !place && !at) return null
                return (
                    <ArrangementRow
                        key={type}
                        icon={meeting ? Flag : Utensils}
                        label={meeting ? '集合安排' : '用餐安排'}
                    >
                        {(!meeting || place) && (
                            <Text selectable style={styles.body}>
                                {place?.placeName ?? '地点待定'}
                            </Text>
                        )}
                        {!!place?.address && (
                            <Text selectable style={styles.muted}>
                                {place.address}
                            </Text>
                        )}
                        <Text style={styles.muted}>{formatPlanTime(at)}</Text>
                    </ArrangementRow>
                )
            })}
        </Panel>
    )
}

export function Weather({
    plan,
    api,
    detail = false,
}: {
    plan: PlanSummary
    api: Api
    detail?: boolean
}) {
    const state = usePlanWeather(plan, api)
    const message = state && 'message' in state ? state.message : ''
    const pending = message === '正在获取用餐时段天气…'
    const waiting = useDelayedFlag(pending)
    if (!state || !plan.mealAt) return null
    const forecast = 'forecast' in state ? state.forecast : undefined
    const sources = forecast?.attributions ?? []
    const provider =
        forecast &&
        'forecastTime' in forecast &&
        !sources.some((s) => s.startsWith('https://developer.qweather.com/') || s === '和风天气')
    const content = (
        <Surface
            variant="transparent"
            style={[styles.transparent, { minHeight: detail ? 64 : 43, gap: detail ? 2 : 3 }]}
        >
            {(!pending || waiting) && (
                <View style={styles.row}>
                    {!detail && <CloudSun color={colors.muted} size={15} />}
                    <Text style={[detail ? styles.body : styles.muted, styles.grow]}>
                        {forecast ? formatWeatherSummary(forecast) : message}
                    </Text>
                </View>
            )}
            {forecast && (
                <View
                    style={
                        detail
                            ? { gap: 2 }
                            : [styles.wrap, { paddingLeft: 15 + spacing.small, rowGap: 2 }]
                    }
                >
                    <Text style={detail ? styles.muted : styles.caption}>
                        {weatherAdvice(forecast, plan.mealAt)}
                    </Text>
                    <View style={styles.wrap}>
                        {provider && <Text style={styles.caption}>和风天气</Text>}
                        {sources.map((source) =>
                            source.startsWith('https://') ? (
                                <PressableFeedback
                                    key={source}
                                    accessibilityRole="link"
                                    onPress={(event) => {
                                        event.stopPropagation()
                                        void Linking.openURL(source).catch(() => undefined)
                                    }}
                                >
                                    <Text
                                        style={[
                                            styles.caption,
                                            { textDecorationLine: 'underline' },
                                        ]}
                                    >
                                        {source.startsWith('https://developer.qweather.com/')
                                            ? '和风天气'
                                            : source}
                                    </Text>
                                </PressableFeedback>
                            ) : (
                                <Text key={source} style={styles.caption}>
                                    {source}
                                </Text>
                            ),
                        )}
                    </View>
                </View>
            )}
        </Surface>
    )
    return detail ? (
        <Panel>
            <ArrangementRow icon={CloudSun} label="用餐天气">
                {content}
            </ArrangementRow>
        </Panel>
    ) : (
        content
    )
}

function Departure({ api, plan, userId }: { api: Api; plan: PlanSummary; userId: string }) {
    const travel = useMyTravelTime(api, plan.id, plan.selectedOptionId!, userId)
    const mode = travel && modes[travel.mode]
    return (
        <Surface variant="transparent" style={[styles.transparent, { minHeight: 22 }]}>
            {travel && mode && (
                <View style={styles.wrap}>
                    <mode.Icon size={15} color={colors.accent} />
                    <Text style={styles.accent}>
                        建议 {formatDepartureTime(plan.mealAt!, travel.durationSeconds)} 出发
                    </Text>
                    <Text style={styles.caption}>
                        {mode.label} · {formatTravelDuration(travel.durationSeconds)}
                    </Text>
                </View>
            )}
        </Surface>
    )
}

function Meta({ plan, children }: { plan: PlanSummary; children?: ReactNode }) {
    return (
        <Surface
            variant="transparent"
            style={[
                styles.transparent,
                { gap: 5, paddingRight: plan.mealPlace?.coordinates ? '28%' : 0 },
            ]}
        >
            <View style={styles.row}>
                <Clock3 size={15} color={colors.muted} />
                <Text style={[styles.muted, styles.grow]}>{formatPlanTime(plan.mealAt)}</Text>
            </View>
            <View style={styles.row}>
                <MapPin size={15} color={colors.muted} />
                <Text style={[styles.muted, styles.grow]}>{getPlanPlaceText(plan)}</Text>
            </View>
            {children}
        </Surface>
    )
}

function Banner({ workspace: w, next }: { workspace: WorkspaceState; next?: PlanSummary }) {
    const center = next?.mealPlace?.coordinates
    return (
        <Card
            style={[
                styles.card,
                {
                    backgroundColor: colors.heroBg,
                    borderColor: colors.heroBgAccent,
                    padding: 18,
                    overflow: 'hidden',
                    marginBottom: 16,
                },
            ]}
        >
            {center && <CardMap api={w.api} center={center} hero />}
            <PressableFeedback
                accessibilityRole="button"
                style={{ gap: 8 }}
                onPress={() => (next ? void w.showPlan(next.id) : w.setDialog('new'))}
            >
                <View style={styles.row}>
                    <CalendarDays color={colors.heroEyebrow} size={15} />
                    <Text style={[styles.accent, styles.grow]}>
                        {next ? '下一场饭局' : '约个饭吧'}
                    </Text>
                    {!next && (
                        <Chip style={{ backgroundColor: colors.surface }}>
                            <Chip.Label style={styles.accent}>发起饭局</Chip.Label>
                            <ArrowRight size={15} color={colors.accent} />
                        </Chip>
                    )}
                </View>
                <Text
                    style={[
                        styles.title,
                        { color: colors.heroFg, paddingRight: center ? '28%' : 0 },
                    ]}
                >
                    {next?.title ?? '和朋友一起吃顿好的'}
                </Text>
                {next ? (
                    <Meta plan={next}>
                        <Weather api={w.api} plan={next} />
                    </Meta>
                ) : (
                    <Text style={styles.muted}>发起一场新饭局，定好时间或让朋友投票选餐厅</Text>
                )}
                {next?.mealAt && next.selectedOptionId && w.profile && (
                    <Departure api={w.api} plan={next} userId={w.profile.id} />
                )}
            </PressableFeedback>
        </Card>
    )
}

function PlanCard({
    workspace: w,
    plan,
    role,
}: {
    workspace: WorkspaceState
    plan: PlanSummary
    role: string
}) {
    const center = plan.mealPlace?.coordinates
    return (
        <PressableFeedback accessibilityRole="button" onPress={() => void w.showPlan(plan.id)}>
            <Card style={[styles.card, { overflow: 'hidden', marginBottom: spacing.md }]}>
                {center && <CardMap api={w.api} center={center} />}
                <TitleRow plan={plan} />
                <Meta plan={plan} />
                <View
                    style={[
                        styles.row,
                        {
                            borderTopWidth: 1,
                            borderColor: colors.line,
                            paddingTop: 10,
                            marginTop: 4,
                        },
                    ]}
                >
                    <View style={{ flexDirection: 'row' }}>
                        {plan.participants?.slice(0, 4).map((name, i) => (
                            <View
                                key={i}
                                style={{
                                    marginLeft: i ? -9 : 0,
                                    borderWidth: 1,
                                    borderColor: colors.surface,
                                    borderRadius: radius.pill,
                                }}
                            >
                                <Portrait
                                    compact
                                    person={{
                                        displayName: name,
                                        avatarUrl: plan.participantAvatarUrls?.[i] ?? undefined,
                                    }}
                                />
                            </View>
                        ))}
                    </View>
                    <Text style={[styles.caption, styles.grow]}>
                        {plan.participants ? plan.participants.length + ' 人' : ''}
                    </Text>
                    <Text style={styles.caption}>{role}</Text>
                    <ChevronRight size={15} color={colors.mutedStrong} />
                </View>
            </Card>
        </PressableFeedback>
    )
}

function PlanTabs({
    section,
    navigate,
}: {
    section: Exclude<PlanSection, 'pending'>
    navigate: WorkspaceState['navigate']
}) {
    return (
        <Tabs
            value={section}
            onValueChange={(tab) => {
                if (tab === 'home' || tab === 'history') navigate(tab)
            }}
            style={{ marginBottom: spacing.md }}
        >
            <Tabs.List
                accessibilityLabel="饭局状态"
                style={{
                    alignSelf: 'stretch',
                    borderRadius: radius.control,
                    backgroundColor: colors.surfaceMuted,
                }}
            >
                <Tabs.Indicator
                    style={{
                        backgroundColor: colors.surface,
                        borderRadius: radius.control - 3,
                    }}
                />
                {PLAN_TABS.map(({ id, title }) => (
                    <Tabs.Trigger key={id} value={id} style={{ flex: 1, minHeight: 36 }}>
                        <Tabs.Label
                            style={{
                                color: section === id ? colors.accentText : colors.muted,
                                fontWeight: '600',
                                fontSize: 14,
                            }}
                        >
                            {title}
                        </Tabs.Label>
                    </Tabs.Trigger>
                ))}
            </Tabs.List>
        </Tabs>
    )
}

type PlansProps = {
    workspace: WorkspaceState
    groups: PlanGroups
    section: PlanSection
}

function PlanList({
    workspace: w,
    groups,
    section,
    listRef,
    headerHeight = 0,
    viewportHeight,
    headerOffset,
}: PlansProps & {
    listRef?: AnimatedRef<FlatList>
    headerHeight?: number
    viewportHeight?: number
    headerOffset?: SharedValue<number>
}) {
    const { plans, next } = getPlanList(groups, section)
    const active = w.page === section
    const onScroll = useAnimatedScrollHandler((event) => {
        if (active && headerOffset) {
            headerOffset.value = clamp(event.contentOffset.y, 0, headerHeight)
        }
    })

    return (
        <Animated.FlatList<PlanSummary>
            ref={listRef}
            style={{ flex: 1 }}
            pointerEvents={active ? 'auto' : 'none'}
            accessibilityElementsHidden={!active}
            importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
            onScroll={headerOffset ? onScroll : undefined}
            scrollEventThrottle={16}
            data={plans}
            keyExtractor={(plan) => plan.id}
            contentContainerStyle={{
                minHeight: viewportHeight && viewportHeight + headerHeight,
                paddingHorizontal: 16,
                paddingTop: headerHeight,
                paddingBottom: 24,
            }}
            initialNumToRender={5}
            windowSize={5}
            ListEmptyComponent={
                next && section === 'home' ? (
                    <Text style={[styles.muted, { textAlign: 'center', paddingVertical: 16 }]}>
                        没有其他未开始的饭局
                    </Text>
                ) : (
                    <Panel title={EMPTY_PLAN_TITLES[section]}>
                        <Text style={styles.muted}>{EMPTY_SECTION_COPY[section].description}</Text>
                    </Panel>
                )
            }
            renderItem={({ item }) => (
                <PlanCard
                    workspace={w}
                    plan={item}
                    role={getPlanRole(item, section, groups.owned)}
                />
            )}
        />
    )
}

const slide = { duration: motion.durationSheet, easing: Easing.out(Easing.cubic) }

function PlanPager({
    workspace: w,
    groups,
    section,
}: PlansProps & { section: 'home' | 'history' }) {
    const { navigate } = w
    const index = section === 'home' ? 0 : 1
    const progress = useSharedValue(index)
    const origin = useSharedValue(index)
    const width = useSharedValue(1)
    const home = useAnimatedRef<FlatList>()
    const history = useAnimatedRef<FlatList>()
    const headerOffset = useSharedValue(0)
    const headerOrigin = useSharedValue(0)
    const [headerHeight, setHeaderHeight] = useState(0)
    const [viewportHeight, setViewportHeight] = useState(0)
    const reducedMotion = useReducedMotion()
    const next = upcoming(groups)

    // 共用的顶部区域收起后，两页可以各自保留列表的滚动位置。
    useAnimatedReaction(
        () => headerOffset.value,
        (offset, previous) => {
            if (previous !== null && offset !== previous) {
                scrollTo(section === 'home' ? history : home, 0, offset, false)
            }
        },
    )

    const scrollHeader = usePanGesture({
        activeOffsetY: [-12, 12],
        failOffsetX: [-12, 12],
        maxPointers: 1,
        onActivate: () => {
            'worklet'
            headerOrigin.value = headerOffset.value
        },
        onUpdate: ({ translationY }) => {
            'worklet'
            const offset = clamp(headerOrigin.value - translationY, 0, headerHeight)
            scrollTo(section === 'home' ? home : history, 0, offset, false)
        },
    })

    useEffect(() => {
        progress.value = withTiming(index, slide)
    }, [index, progress])

    const swipe = usePanGesture({
        activeOffsetX: [-12, 12],
        failOffsetY: [-12, 12],
        maxPointers: 1,
        onActivate: () => {
            'worklet'
            cancelAnimation(progress)
            origin.value = progress.value
        },
        onUpdate: ({ translationX }) => {
            'worklet'
            if (!reducedMotion)
                progress.value = clamp(origin.value - translationX / width.value, 0, 1)
        },
        onDeactivate: ({ translationX, translationY, canceled }) => {
            'worklet'
            const target = canceled ? undefined : swipedPlanTab(translationX, translationY)
            if (target && target !== section) {
                scheduleOnRN(navigate, target)
            } else {
                progress.value = withTiming(index, slide)
            }
        },
    })
    const pages = useAnimatedStyle(() => ({
        transform: [{ translateX: -progress.value * width.value }],
    }))
    const header = useAnimatedStyle(() => ({
        transform: [{ translateY: -headerOffset.value }],
    }))

    return (
        <GestureDetector gesture={swipe}>
            <View
                style={[styles.grow, { overflow: 'hidden' }]}
                onLayout={(e) => {
                    width.value = Math.max(1, e.nativeEvent.layout.width)
                    setViewportHeight(e.nativeEvent.layout.height)
                }}
            >
                <Animated.View style={[{ flex: 1, flexDirection: 'row', width: '200%' }, pages]}>
                    {headerHeight > 0 &&
                        PLAN_TABS.map(({ id }) => (
                            <PlanList
                                key={id}
                                workspace={w}
                                groups={groups}
                                section={id}
                                listRef={id === 'home' ? home : history}
                                viewportHeight={viewportHeight}
                                headerHeight={headerHeight}
                                headerOffset={headerOffset}
                            />
                        ))}
                </Animated.View>
                <GestureDetector gesture={scrollHeader}>
                    <Animated.View
                        onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
                        style={[
                            {
                                position: 'absolute',
                                left: 0,
                                right: 0,
                                top: 0,
                                paddingHorizontal: 16,
                                backgroundColor: colors.background,
                            },
                            header,
                        ]}
                    >
                        <Banner workspace={w} next={next} />
                        <PlanTabs section={section} navigate={navigate} />
                    </Animated.View>
                </GestureDetector>
            </View>
        </GestureDetector>
    )
}

export function Plans({ workspace, groups, section }: PlansProps) {
    return section === 'pending' ? (
        <PlanList workspace={workspace} groups={groups} section={section} />
    ) : (
        <PlanPager workspace={workspace} groups={groups} section={section} />
    )
}
