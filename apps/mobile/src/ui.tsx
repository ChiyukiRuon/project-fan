import {
    createContext,
    useContext,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type ReactNode,
} from 'react'
import {
    Keyboard,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    View,
    type HostInstance,
    type KeyboardEvent,
} from 'react-native'
import {
    Avatar,
    Button,
    Card,
    Input,
    Label,
    PressableFeedback,
    Spinner,
    Surface,
    TextField,
    ToastProvider,
    useToast,
    type ButtonVariant,
} from 'heroui-native'
import { getAvatarInitial } from '@fan/core'
import { colors, fontSize, getAvatarTint, motion, radius, spacing } from '@fan/design-tokens'
import type { Profile } from '@fan/contracts'
import { X } from 'lucide-react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { device } from './device'
import { inputScrollDelta, sheetBounds } from './sheet-layout'

export const styles = StyleSheet.create({
    fill: { flex: 1, backgroundColor: colors.background },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
    stack: { gap: spacing.md },
    card: {
        borderRadius: radius.card,
        padding: 16,
        gap: spacing.small,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        boxShadow: '0 2px 6px rgba(25,63,40,0.035)',
    },
    caption: { fontSize: fontSize.caption, color: colors.muted, lineHeight: 18 },
    grow: { flex: 1, minWidth: 0 },
    transparent: { padding: 0, borderRadius: 0, overflow: 'visible' },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.small },
    wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
    title: { fontSize: fontSize.title, fontWeight: '700', color: colors.foreground },
    heading: { fontSize: fontSize.subtitle, fontWeight: '700', color: colors.foreground },
    body: { fontSize: fontSize.body, lineHeight: 22, color: colors.foreground },
    muted: { fontSize: fontSize.sm, lineHeight: 20, color: colors.muted },
    accent: { fontSize: 14, fontWeight: '600', color: colors.accentText },
})

export function ErrorToast({ message }: { message?: string | null }) {
    const { toast } = useToast()
    const last = useRef<string | null | undefined>(undefined)
    useEffect(() => {
        if (message && last.current !== message)
            toast.show({ variant: 'danger', label: message, placement: 'top' })
        last.current = message
    }, [message, toast])
    return null
}

export function Action({
    label,
    onPress,
    variant = 'primary',
    icon,
    disabled = false,
    small = false,
}: {
    label: string
    onPress: () => unknown
    variant?: ButtonVariant
    icon?: ReactNode
    disabled?: boolean
    small?: boolean
}) {
    const lock = useRef(false)
    const [pending, setPending] = useState(false)
    async function submit() {
        if (lock.current || disabled) return
        lock.current = true
        const timer = setTimeout(() => setPending(true), 150)
        try {
            await onPress()
        } finally {
            clearTimeout(timer)
            lock.current = false
            setPending(false)
        }
    }
    return (
        <Button
            style={{ borderRadius: radius.control }}
            variant={variant}
            size={small ? 'sm' : 'md'}
            isDisabled={disabled || pending}
            accessibilityLabel={label}
            onPress={submit}
        >
            <View style={[styles.row, { opacity: pending ? 0 : 1 }]}>
                {icon}
                <Button.Label>{label}</Button.Label>
            </View>
            {pending && (
                <View style={StyleSheet.absoluteFill}>
                    <View style={styles.center}>
                        <Spinner
                            size="sm"
                            color={variant === 'primary' ? colors.surface : colors.accent}
                        />
                    </View>
                </View>
            )}
        </Button>
    )
}

export function Waiting() {
    const visible = useDelayedFlag(true)
    return <View style={{ height: 52, justifyContent: 'center' }}>{visible && <Spinner />}</View>
}

export function Panel({ title, children }: { title?: string; children: ReactNode }) {
    return (
        <Card style={styles.card}>
            {title && <Card.Title>{title}</Card.Title>}
            {children}
        </Card>
    )
}

const supportsSheetKeyboard = Platform.OS === 'ios' || Platform.OS === 'android'
const SheetInput = createContext<((input: HostInstance | null) => void) | null>(null)

export function Field({
    label,
    value,
    onChange,
    placeholder,
    maxLength = 160,
    onSearch,
    compact,
}: {
    label: string
    value: string
    onChange: (s: string) => void
    placeholder?: string
    maxLength?: number
    onSearch?: () => void
    compact?: boolean
}) {
    const setInput = useContext(SheetInput)
    return (
        <TextField>
            {!compact && <Label>{label}</Label>}
            <Input
                accessibilityLabel={compact ? label : undefined}
                variant={compact ? 'secondary' : 'primary'}
                background={compact ? null : undefined}
                style={
                    compact
                        ? {
                              backgroundColor: 'transparent',
                              paddingHorizontal: 0,
                              paddingVertical: 0,
                              color: colors.foreground,
                              fontSize: fontSize.body,
                              minHeight: 0,
                              height: 40,
                              borderRadius: 0,
                              borderWidth: 0,
                              outlineWidth: 0,
                          }
                        : { borderRadius: radius.control, borderWidth: 1, borderColor: colors.line }
                }
                returnKeyType={onSearch ? 'search' : 'done'}
                onFocus={(event) => setInput?.(event.currentTarget)}
                onBlur={() => setInput?.(null)}
                onSubmitEditing={onSearch}
                value={value}
                autoCapitalize="none"
                maxLength={maxLength}
                placeholder={placeholder}
                onChangeText={onChange}
            />
        </TextField>
    )
}

export function Portrait({
    person,
    compact = false,
    size = compact ? 28 : 36,
}: {
    person: Pick<Profile, 'avatarUrl' | 'displayName'>
    size?: number
    compact?: boolean
}) {
    const tint = getAvatarTint(person.displayName)
    return (
        <Avatar
            alt={person.displayName}
            size="sm"
            style={{
                backgroundColor: tint.background,
                width: size,
                height: size,
                borderRadius: size / 2,
            }}
        >
            {person.avatarUrl && <Avatar.Image source={{ uri: person.avatarUrl }} />}
            <Avatar.Fallback>
                <Text
                    style={{
                        color: tint.color,
                        fontSize: compact
                            ? fontSize.caption
                            : Math.max(fontSize.body, Math.round(size * 0.38)),
                    }}
                >
                    {getAvatarInitial(person.displayName)}
                </Text>
            </Avatar.Fallback>
        </Avatar>
    )
}

const AnimatedSurface = Animated.createAnimatedComponent(Surface)
const sheetEntrance = {
    animationName: {
        from: { transform: [{ translateY: '100%' }] },
        to: { transform: [{ translateY: '0%' }] },
    },
    animationDuration: motion.durationSheet,
    animationTimingFunction: cubicBezier(0.32, 0.72, 0, 1),
} as const

function useSheetKeyboard(top: number) {
    const setParentInput = useContext(SheetInput)
    const [input, setInput] = useState<HostInstance | null>(null)
    const [windowHeight, setWindowHeight] = useState(0)
    const [keyboardTop, setKeyboardTop] = useState<number>()
    const scroll = useRef<ScrollView>(null)

    // 打开子弹窗时释放上一层的焦点，避免多层同时响应同一个键盘。
    useLayoutEffect(() => {
        if (setParentInput) {
            setParentInput(null)
            Keyboard.dismiss()
        }
    }, [setParentInput])

    useLayoutEffect(() => {
        if (!input) {
            setKeyboardTop(undefined)
            return
        }
        setKeyboardTop(Keyboard.metrics()?.screenY)
        function update(event: KeyboardEvent) {
            setKeyboardTop(event.endCoordinates.screenY)
        }
        const shown = Keyboard.addListener('keyboardDidShow', update)
        const changing =
            Platform.OS === 'ios' &&
            Keyboard.addListener('keyboardWillChangeFrame', (event) => {
                Keyboard.scheduleLayoutAnimation(event)
                update(event)
            })
        const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardTop(undefined))
        return () => {
            shown.remove()
            if (changing) changing.remove()
            hidden.remove()
        }
    }, [input])

    function revealInput() {
        const viewport = scroll.current?.getNativeScrollRef()
        if (!input || !viewport) return
        const delta = inputScrollDelta(
            viewport.getBoundingClientRect(),
            input.getBoundingClientRect(),
            spacing.sm,
        )
        if (delta)
            scroll.current?.scrollTo({
                y: Math.max(0, viewport.scrollTop + delta),
                animated: false,
            })
    }
    useLayoutEffect(revealInput, [input])

    return {
        scroll,
        revealInput,
        setInput: supportsSheetKeyboard ? setInput : null,
        setWindowHeight,
        ...sheetBounds(windowHeight, top, keyboardTop),
    }
}

export function Sheet({
    title,
    close,
    children,
    footer,
    error,
    fixedHeight,
    horizontalInset = 16,
    background,
    onPanelHeight,
    leading,
}: {
    title: string
    close: () => void
    children: ReactNode
    footer?: ReactNode
    error?: string
    fixedHeight?: number
    horizontalInset?: number
    background?: ReactNode
    onPanelHeight?: (height: number) => void
    leading?: ReactNode
}) {
    const insets = useSafeAreaInsets()
    const reduceMotion = useReducedMotion()
    const top = insets.top + spacing.sm
    const keyboard = useSheetKeyboard(top)
    // 地图面板允许相邻卡片延伸至屏幕边缘，普通面板只给 iOS 输入框描边留空间。
    const scrollInset = background ? horizontalInset : Platform.OS === 'ios' ? spacing.xs : 0
    return (
        <Modal transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
            <GestureHandlerRootView style={styles.grow}>
                <ToastProvider disableFullWindowOverlay maxVisibleToasts={2}>
                    <View
                        onLayout={(event) =>
                            keyboard.setWindowHeight(event.nativeEvent.layout.height)
                        }
                        style={{
                            flex: 1,
                            justifyContent: 'flex-end',
                            alignItems: 'center',
                            paddingTop: top,
                            paddingBottom: keyboard.paddingBottom,
                        }}
                    >
                        {background ?? (
                            <PressableFeedback
                                animation={false}
                                accessibilityLabel="关闭面板"
                                onPress={close}
                                style={[
                                    StyleSheet.absoluteFill,
                                    { backgroundColor: 'rgba(12,30,19,0.35)' },
                                ]}
                            />
                        )}
                        <AnimatedSurface
                            onLayout={
                                onPanelHeight
                                    ? (e) => onPanelHeight(e.nativeEvent.layout.height)
                                    : undefined
                            }
                            style={{
                                ...(!reduceMotion && sheetEntrance),
                                width: '100%',
                                maxWidth: 640,
                                maxHeight:
                                    background && !keyboard.paddingBottom && keyboard.maxHeight
                                        ? keyboard.maxHeight * 0.85
                                        : keyboard.maxHeight || '100%',
                                flexShrink: 1,
                                height: fixedHeight,
                                borderRadius: 0,
                                borderTopLeftRadius: radius.sheet,
                                borderTopRightRadius: radius.sheet,
                                paddingHorizontal: horizontalInset,
                                paddingTop: background ? 4 : spacing.md,
                                paddingBottom: Math.max(insets.bottom, 16),
                                backgroundColor: colors.background,
                            }}
                        >
                            <View
                                style={[styles.row, { paddingBottom: background ? 0 : spacing.sm }]}
                            >
                                {background && <View style={{ width: 36 }}>{leading}</View>}
                                <Text
                                    accessibilityRole="header"
                                    style={[
                                        styles.heading,
                                        styles.grow,
                                        background
                                            ? { textAlign: 'center', fontSize: 16 }
                                            : undefined,
                                    ]}
                                >
                                    {title}
                                </Text>
                                <Button
                                    isIconOnly
                                    variant="ghost"
                                    accessibilityLabel="关闭"
                                    size={background ? 'sm' : 'md'}
                                    onPress={close}
                                >
                                    <X color={colors.mutedStrong} size={21} />
                                </Button>
                            </View>
                            <ErrorToast message={error} />
                            <ScrollView
                                ref={keyboard.scroll}
                                onLayout={keyboard.revealInput}
                                keyboardShouldPersistTaps="handled"
                                style={{
                                    flexGrow: fixedHeight ? 1 : 0,
                                    marginHorizontal: -scrollInset,
                                }}
                                contentContainerStyle={[
                                    styles.stack,
                                    {
                                        paddingVertical: background ? 4 : spacing.small,
                                        paddingHorizontal: scrollInset,
                                    },
                                    background ? { gap: 8 } : undefined,
                                ]}
                            >
                                <SheetInput.Provider value={keyboard.setInput}>
                                    {children}
                                </SheetInput.Provider>
                            </ScrollView>
                            {footer && <View style={{ paddingTop: spacing.sm }}>{footer}</View>}
                        </AnimatedSurface>
                    </View>
                </ToastProvider>
            </GestureHandlerRootView>
        </Modal>
    )
}

export function useCopyText(value: string, sensitive = false) {
    const { toast } = useToast()
    const [message, setMessage] = useState('')
    useEffect(() => {
        if (!message) return
        const timer = setTimeout(() => setMessage(''), 1800)
        return () => clearTimeout(timer)
    }, [message])
    async function copy() {
        try {
            await device.copyText(value, sensitive)
            setMessage('已复制')
        } catch {
            toast.show({ variant: 'danger', label: '复制失败，请重试', placement: 'top' })
        }
    }
    return { message, copy }
}

export function CopyAction({
    value,
    label,
    sensitive = false,
}: {
    value: string
    label: string
    sensitive?: boolean
}) {
    const { message, copy } = useCopyText(value, sensitive)
    return (
        <View style={{ minWidth: 96 }}>
            <Action small variant="secondary" label={message || label} onPress={copy} />
        </View>
    )
}

export function useDelayedFlag(active: boolean) {
    const [visible, setVisible] = useState(false)
    useEffect(() => {
        if (!active) {
            setVisible(false)
            return
        }
        const timer = setTimeout(() => setVisible(true), 150)
        return () => clearTimeout(timer)
    }, [active])
    return active && visible
}
