import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import {
    DeviceEventEmitter,
    Image,
    Linking,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
    clamp,
    Easing,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
    Button,
    ListGroup,
    PressableFeedback,
    Separator,
    Surface,
    ToastProvider,
    useToast,
} from 'heroui-native'
import {
    ArrowLeft,
    ExternalLink,
    FileText,
    Info,
    Package,
    RefreshCw,
    ShieldCheck,
    type LucideIcon,
} from 'lucide-react-native'
import { colors, motion, radius, spacing } from '@fan/design-tokens'
import { device } from './device'
import { shouldPopPage } from './navigation'
import { PrivacyPolicy } from './privacy'
import { Action, Panel, Sheet, styles, useDelayedFlag } from './ui'
import { checkForUpdate, github, type AndroidUpdate, type UpdateResult } from './updates'

type License = { name: string; version: string; text: string }
const app: { version: string; build: number; licenses: License[] } = require('../build/about')
const logo = require('../android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png')
const groupStyle = [styles.card, { padding: 0, gap: 0 }]
const sections = [
    { title: '隐私政策', icon: ShieldCheck },
    { title: '开源组件许可', icon: FileText },
    { title: '第三方 SDK', icon: Package },
] as const

const services = [
    {
        name: '高德地图 SDK',
        detail: '北京高德图强科技有限公司提供地图展示和选点功能。加载交互地图时，可能处理地图坐标、地图操作、应用标识、设备及网络信息。',
        url: 'https://lbs.amap.com/pages/privacy/',
    },
    {
        name: 'Google Firebase Cloud Messaging',
        detail: 'Android 端通过 Google 接收饭局通知，涉及应用实例标识、推送令牌和通知内容。',
        url: 'https://firebase.google.com/support/privacy?hl=zh-cn',
    },
    {
        name: '华为 Push Kit',
        detail: '鸿蒙端通过华为推送服务接收饭局通知，涉及设备或应用标识、推送令牌和通知内容。',
        url: 'https://developer.huawei.com/consumer/cn/doc/development/HMSCore-Guides/sdk-data-security-0000001050042177',
    },
    {
        name: 'Apple 推送通知服务（APNs）',
        detail: 'iOS 端通过 Apple 系统服务接收饭局通知和集合动态，涉及设备推送令牌和通知内容。',
        url: 'https://www.apple.com.cn/legal/privacy/szh/',
    },
]

function ExternalLinkButton({
    label,
    url,
    version = false,
}: {
    label: string
    url: string
    version?: boolean
}) {
    const { toast } = useToast()
    return (
        <>
            <PressableFeedback
                accessibilityRole="link"
                accessibilityHint={version ? '打开饭计划 GitHub 仓库' : undefined}
                style={[styles.row, { minHeight: 44, justifyContent: 'center', gap: spacing.xs }]}
                onPress={() => {
                    void Linking.openURL(url).catch(() =>
                        toast.show({
                            variant: 'danger',
                            label: '无法打开链接，请稍后重试',
                            placement: 'top',
                        }),
                    )
                }}
            >
                <Text style={[version ? styles.muted : styles.accent, { flexShrink: 1 }]}>
                    {label}
                </Text>
                <ExternalLink size={14} color={version ? colors.muted : colors.accentText} />
            </PressableFeedback>
        </>
    )
}

function AboutItem({
    title,
    icon: Icon,
    description,
    onPress,
}: {
    title: string
    icon?: LucideIcon
    description?: string
    onPress: () => void
}) {
    return (
        <ListGroup.Item accessibilityRole="button" onPress={onPress}>
            {Icon && <Icon size={20} color={colors.accent} />}
            <ListGroup.ItemContent>
                <ListGroup.ItemTitle>{title}</ListGroup.ItemTitle>
                {description && (
                    <ListGroup.ItemDescription>{description}</ListGroup.ItemDescription>
                )}
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix />
        </ListGroup.Item>
    )
}

function Licenses() {
    const [selected, setSelected] = useState<License>()
    return (
        <ListGroup style={groupStyle}>
            {app.licenses.map((license, index) => (
                <Fragment key={license.name}>
                    {index > 0 && <Separator />}
                    <AboutItem
                        title={license.name}
                        description={license.version}
                        onPress={() => setSelected(license)}
                    />
                </Fragment>
            ))}
            {selected && (
                <Sheet title={selected.name} close={() => setSelected(undefined)}>
                    <Text selectable style={styles.body}>
                        {selected.text}
                    </Text>
                </Sheet>
            )}
        </ListGroup>
    )
}

function AndroidInstall({ apk, url }: { apk: AndroidUpdate; url: string }) {
    const [progress, setProgress] = useState<number>()
    const [ready, setReady] = useState(false)
    const { toast } = useToast()
    const [message, setMessage] = useState('')
    const pending = useRef(false)
    const visible = useDelayedFlag(progress !== undefined)
    useEffect(
        () => () => {
            if (pending.current) device.cancelUpdate?.()
        },
        [],
    )

    async function install() {
        if (!device.installUpdate || pending.current) return
        pending.current = true
        setProgress(0)
        const listener = DeviceEventEmitter.addListener('fanUpdateProgress', setProgress)
        try {
            const result = await device.installUpdate(apk)
            setReady(true)
            setMessage(result === 'permission' ? '允许此来源安装应用后，请点「继续安装」' : '')
        } catch (error) {
            const code = error instanceof Error && 'code' in error ? error.code : ''
            toast.show({
                placement: 'top',
                variant: code === 'cancelled' ? 'default' : 'danger',
                label:
                    code === 'cancelled'
                        ? '已取消下载'
                        : code === 'invalid_apk'
                          ? '安装包校验失败，已停止安装'
                          : code === 'installer_unavailable'
                            ? '无法打开系统安装程序'
                            : '下载失败，请重试',
            })
        } finally {
            listener.remove()
            pending.current = false
            setProgress(undefined)
        }
    }

    const label = visible
        ? `${progress === 100 ? '正在校验' : '下载中 ' + progress + '%'} · 取消`
        : ready
          ? '继续安装'
          : `下载并安装 ${apk.version}（${apk.build}）`
    return (
        <>
            <Action
                label={label}
                onPress={() => {
                    if (visible) device.cancelUpdate?.()
                    else void install()
                }}
            />
            <View
                accessibilityLiveRegion="polite"
                style={{ minHeight: 44, justifyContent: 'center' }}
            >
                <Text style={[styles.muted, { textAlign: 'center' }]}>
                    {visible ? '安装前会校验安装包和应用签名' : message || '安装时需要系统确认'}
                </Text>
                <ExternalLinkButton url={url} label="查看此版本的发布说明" />
            </View>
        </>
    )
}

function CheckUpdate() {
    const request = useRef<AbortController | null>(null)
    const { toast } = useToast()
    const [result, setResult] = useState<UpdateResult>()
    useEffect(() => () => request.current?.abort(), [])

    async function check() {
        const controller = new AbortController()
        request.current = controller
        const timeout = setTimeout(() => controller.abort(), 10000)
        try {
            setResult(
                await checkForUpdate(
                    app,
                    controller.signal,
                    Platform.OS === 'android' && !!device.installUpdate,
                ),
            )
        } catch {
            toast.show({ placement: 'top', variant: 'danger', label: '无法检查更新，请稍后重试' })
            setResult({
                message: '前往 GitHub 查看',
                url: github + '/releases',
            })
        } finally {
            clearTimeout(timeout)
            request.current = null
        }
    }

    if (result?.apk && result.url) return <AndroidInstall apk={result.apk} url={result.url} />

    return (
        <>
            <Action
                label="检查更新"
                variant="secondary"
                icon={<RefreshCw size={17} color={colors.accent} />}
                onPress={check}
            />
            <View
                accessibilityLiveRegion="polite"
                style={{ minHeight: 44, justifyContent: 'center' }}
            >
                {result?.url ? (
                    <ExternalLinkButton label={result.message} url={result.url} />
                ) : (
                    <Text style={[styles.muted, { textAlign: 'center' }]}>{result?.message}</Text>
                )}
            </View>
        </>
    )
}

type Section = (typeof sections)[number]['title']
const slide = { duration: motion.durationSheet, easing: Easing.out(Easing.cubic) }
const AnimatedSurface = Animated.createAnimatedComponent(Surface)

function AboutHome({ open }: { open: (section: Section) => void }) {
    return (
        <>
            <View
                style={{
                    alignItems: 'center',
                    paddingVertical: spacing.xl,
                    gap: spacing.md,
                }}
            >
                <Image style={{ width: 80, height: 80, borderRadius: radius.card }} source={logo} />
                <Text style={styles.title}>饭计划</Text>
            </View>
            <ListGroup style={groupStyle}>
                {sections.map(({ title, icon }, index) => (
                    <Fragment key={title}>
                        {index > 0 && <Separator />}
                        <AboutItem title={title} icon={icon} onPress={() => open(title)} />
                    </Fragment>
                ))}
            </ListGroup>
            <CheckUpdate />
            <View style={{ marginTop: 'auto' }}>
                <ExternalLinkButton
                    version
                    label={`版本 ${app.version}（${app.build}）`}
                    url={github}
                />
            </View>
        </>
    )
}

function AboutScreen({
    title,
    active,
    back,
    position,
    children,
}: {
    title: '关于' | Section
    active: boolean
    back: () => void
    position: SharedValue<number>
    children: ReactNode
}) {
    const { width } = useWindowDimensions()
    const home = title === '关于'
    const offset = useAnimatedStyle(() => {
        const distance = (home ? 1 : 2) - position.value
        return { transform: [{ translateX: width * (distance < 0 ? distance * 0.25 : distance) }] }
    })
    return (
        <AnimatedSurface
            style={[
                StyleSheet.absoluteFill,
                styles.transparent,
                { backgroundColor: colors.background },
                offset,
            ]}
            pointerEvents={active ? 'auto' : 'none'}
            accessibilityElementsHidden={!active}
            importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
            onAccessibilityEscape={active ? back : undefined}
        >
            <SafeAreaView style={styles.fill}>
                <View
                    style={[styles.row, { minHeight: 64, paddingHorizontal: 12, gap: spacing.xs }]}
                >
                    <Button
                        isIconOnly
                        variant="ghost"
                        accessibilityLabel={home ? '返回设置' : '返回关于'}
                        onPress={back}
                    >
                        <ArrowLeft color={colors.foreground} size={22} />
                    </Button>
                    <Text accessibilityRole="header" style={styles.title}>
                        {title}
                    </Text>
                </View>
                <ScrollView
                    contentContainerStyle={[
                        styles.stack,
                        { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 16 },
                    ]}
                >
                    {children}
                </ScrollView>
            </SafeAreaView>
        </AnimatedSurface>
    )
}

function AboutPage({ close }: { close: () => void }) {
    const [section, setSection] = useState<Section>()
    const { width } = useWindowDimensions()
    const reducedMotion = useReducedMotion()
    // 0 为设置，1 为关于，2 为详情。退场结束后再卸载顶层页面。
    const depth = section ? 2 : 1
    const position = useSharedValue(reducedMotion ? 1 : 0)
    const leaving = useSharedValue(false)
    const dragging = useSharedValue(false)

    useEffect(() => {
        leaving.value = false
        position.value = withTiming(depth, slide)
    }, [depth, position, leaving])

    function open(next: Section) {
        if (leaving.value || dragging.value || position.value !== 1) return
        if (Platform.OS === 'android') device.cancelUpdate?.()
        setSection(next)
    }

    function finishBack() {
        if (section) setSection(undefined)
        else close()
    }

    function back() {
        'worklet'
        if (leaving.value) return
        dragging.value = false
        leaving.value = true
        position.value = withTiming(depth - 1, slide, (finished) => {
            if (finished) scheduleOnRN(finishBack)
        })
    }

    const swipe = Gesture.Pan()
        .enabled(Platform.OS === 'ios')
        .hitSlop({ left: 0, width: 28 })
        .maxPointers(1)
        .activeOffsetX(6)
        .failOffsetX(-6)
        .failOffsetY([-10, 10])
        .onStart(() => {
            'worklet'
            dragging.value = !leaving.value && position.value === depth
        })
        .onUpdate(({ translationX }) => {
            'worklet'
            if (dragging.value && !reducedMotion)
                position.value = depth - clamp(translationX / width, 0, 1)
        })
        .onEnd(({ translationX, velocityX }, success) => {
            'worklet'
            if (!dragging.value) return
            dragging.value = false
            if (success && shouldPopPage(translationX, velocityX, width)) back()
            else position.value = withTiming(depth, slide)
        })

    return (
        <Modal transparent animationType="none" onRequestClose={back} statusBarTranslucent>
            <GestureHandlerRootView style={styles.grow}>
                <ToastProvider disableFullWindowOverlay>
                    <GestureDetector gesture={swipe}>
                        <View style={styles.grow}>
                            <AboutScreen
                                title="关于"
                                active={!section}
                                back={back}
                                position={position}
                            >
                                <AboutHome open={open} />
                            </AboutScreen>
                            {section && (
                                <AboutScreen title={section} active back={back} position={position}>
                                    {section === '隐私政策' && <PrivacyPolicy />}
                                    {section === '开源组件许可' && <Licenses />}
                                    {section === '第三方 SDK' &&
                                        services.map(({ name, detail, url }) => (
                                            <Panel key={name} title={name}>
                                                <Text selectable style={styles.body}>
                                                    {detail}
                                                </Text>
                                                <ExternalLinkButton
                                                    label="查看隐私说明"
                                                    url={url}
                                                />
                                            </Panel>
                                        ))}
                                </AboutScreen>
                            )}
                        </View>
                    </GestureDetector>
                </ToastProvider>
            </GestureHandlerRootView>
        </Modal>
    )
}

export function AboutLink() {
    const [open, setOpen] = useState(false)
    return (
        <>
            <ListGroup style={groupStyle}>
                <AboutItem title="关于" icon={Info} onPress={() => setOpen(true)} />
            </ListGroup>
            {open && <AboutPage close={() => setOpen(false)} />}
        </>
    )
}
