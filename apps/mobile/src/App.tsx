import { useEffect, useState } from 'react'
import {
    BackHandler,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StatusBar,
    Text,
    View,
} from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { HeroUINativeProvider, Button, PressableFeedback, Surface } from 'heroui-native'
import {
    CalendarDays,
    ChevronLeft,
    History,
    Mail,
    Plus,
    RefreshCw,
    Soup,
    Users,
} from 'lucide-react-native'
import { Uniwind } from 'uniwind'
import type { MobileSession } from '@fan/contracts'
import { DIALOG_TITLES, NAV_TABS } from '@fan/core'
import { colors } from '@fan/design-tokens'
import { useWorkspace, type WorkspaceState } from '@fan/hooks'
import { apiBaseUrl, useMobileSession } from './session'
import { Action, Field, Panel, Portrait, styles, Waiting } from './ui'
import { Details, Plans } from './plans'
import { ScheduleForm } from './schedule'

Uniwind.setTheme('light')
const icons = { home: CalendarDays, pending: Mail, history: History, friends: Users }

function Navigation({ workspace: w }: { workspace: WorkspaceState }) {
    return (
        <Surface
            style={[
                styles.row,
                {
                    borderTopWidth: 1,
                    borderColor: colors.line,
                    paddingVertical: 8,
                    borderRadius: 0,
                },
            ]}
        >
            {NAV_TABS.map(({ id, shortTitle }) => {
                const active = w.page === id
                const Icon = icons[id]
                const color = active ? colors.accent : colors.muted
                const count = id === 'pending' ? w.plans?.pending.length : 0
                return (
                    <PressableFeedback
                        key={id}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        onPress={() => w.navigate(id)}
                        style={{ flex: 1, alignItems: 'center', gap: 4 }}
                    >
                        <Icon size={22} color={color} strokeWidth={active ? 2.5 : 1.8} />
                        <Text style={{ color, fontSize: 12, fontWeight: active ? '700' : '400' }}>
                            {shortTitle}
                            {count ? ' ' + count : ''}
                        </Text>
                    </PressableFeedback>
                )
            })}
        </Surface>
    )
}

function Friends({ workspace: w }: { workspace: WorkspaceState }) {
    const [id, setId] = useState('')
    const [remove, setRemove] = useState('')
    if (w.dialog === 'friend')
        return (
            <Panel>
                <Field
                    label="好友 ID"
                    value={id}
                    onChange={setId}
                    placeholder="请粘贴对方设置中的好友 ID"
                />
                <Action
                    label="添加好友"
                    disabled={!id.trim()}
                    onPress={() => w.addFriend(id.trim())}
                />
            </Panel>
        )
    if (!w.friends.length)
        return (
            <Panel title="还没有好友">
                <Text style={styles.muted}>添加好友后，就能直接邀请对方参加饭局。</Text>
            </Panel>
        )
    return (
        <Panel>
            {w.friends.map((friend) => (
                <View style={styles.row} key={friend.id}>
                    <Portrait person={friend} />
                    <Text style={[styles.body, { flex: 1 }]}>{friend.displayName}</Text>
                    {remove === friend.id ? (
                        <>
                            <Action
                                small
                                variant="ghost"
                                label="取消"
                                onPress={() => setRemove('')}
                            />
                            <Action
                                small
                                variant="danger-soft"
                                label="确认移除"
                                onPress={() => w.removeFriend(friend.id)}
                            />
                        </>
                    ) : (
                        <Action
                            small
                            variant="ghost"
                            label="移除"
                            onPress={() => setRemove(friend.id)}
                        />
                    )}
                </View>
            ))}
        </Panel>
    )
}

function Workspace({
    session,
    expired,
    logout,
}: {
    session: MobileSession
    expired: () => void
    logout: () => Promise<void>
}) {
    const w = useWorkspace({
        apiBaseUrl,
        mobileSession: session,
        invitationToken: '',
        onSessionExpired: expired,
    })
    const { page, dialog, profile, closeDialog } = w
    useEffect(() => {
        if (!dialog) return
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            closeDialog()
            return true
        })
        return () => sub.remove()
    }, [dialog, closeDialog])
    const title = dialog ? DIALOG_TITLES[dialog] : NAV_TABS.find((tab) => tab.id === page)?.title
    const friend = page === 'friends'
    return (
        <KeyboardAvoidingView
            style={styles.fill}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <View style={[styles.row, { paddingHorizontal: 16, height: 66 }]}>
                {dialog ? (
                    <Button
                        isIconOnly
                        variant="ghost"
                        accessibilityLabel="返回"
                        onPress={closeDialog}
                    >
                        <ChevronLeft color={colors.foreground} />
                    </Button>
                ) : (
                    <PressableFeedback
                        accessibilityRole="button"
                        accessibilityLabel="设置"
                        onPress={() => w.setDialog('account')}
                    >
                        <Portrait person={profile ?? { displayName: '我' }} />
                    </PressableFeedback>
                )}
                <Text style={[styles.title, { flex: 1 }]}>{title}</Text>
                {!dialog && (
                    <Button
                        isIconOnly
                        variant="ghost"
                        accessibilityLabel="刷新"
                        onPress={() => void w.run(w.refresh)}
                    >
                        <RefreshCw size={19} color={colors.mutedStrong} />
                    </Button>
                )}
                {!dialog && profile && (
                    <Button
                        isIconOnly
                        accessibilityLabel={friend ? '添加好友' : '发起饭局'}
                        onPress={() => w.setDialog(friend ? 'friend' : 'new')}
                    >
                        <Plus size={22} color={colors.surface} />
                    </Button>
                )}
            </View>
            {!!w.error && (
                <Text
                    accessibilityRole="alert"
                    style={[styles.error, { paddingHorizontal: 18, paddingBottom: 8 }]}
                >
                    {w.error}
                </Text>
            )}
            <ScrollView
                key={dialog || page}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 14, paddingBottom: 40 }}
            >
                {dialog === 'account' ? (
                    <>
                        <Panel title={profile?.displayName ?? '我的账号'}>
                            <Text style={styles.muted}>好友 ID · 长按复制</Text>
                            <Text selectable style={styles.body}>
                                {session.userId}
                            </Text>
                        </Panel>
                        <Action
                            label="退出饭计划"
                            variant="danger-soft"
                            onPress={() => w.run(logout)}
                        />
                    </>
                ) : !profile || !w.groups ? (
                    w.busy ? (
                        <Waiting />
                    ) : (
                        <Action label="重新加载" onPress={() => w.run(w.refresh)} />
                    )
                ) : dialog === 'new' ? (
                    <ScheduleForm workspace={w} />
                ) : dialog === 'detail' && w.detail ? (
                    <Details workspace={w} plan={w.detail} userId={session.userId} />
                ) : friend ? (
                    <Friends workspace={w} />
                ) : (
                    <Plans workspace={w} section={page} groups={w.groups} />
                )}
            </ScrollView>
            {!dialog && <Navigation workspace={w} />}
        </KeyboardAvoidingView>
    )
}

function Root() {
    const { session, ready, error, expired, login, logout } = useMobileSession()
    if (!ready)
        return (
            <View style={styles.center}>
                <Waiting />
            </View>
        )
    if (session)
        return (
            <Workspace key={session.userId} session={session} expired={expired} logout={logout} />
        )
    return (
        <View style={[styles.center, { padding: 24 }]}>
            <Surface style={{ backgroundColor: colors.heroBg, padding: 22, borderRadius: 30 }}>
                <Soup size={52} color={colors.accent} strokeWidth={1.6} />
            </Surface>
            <Text style={[styles.title, { fontSize: 34, marginTop: 8 }]}>饭计划</Text>
            <Text style={styles.muted}>约上朋友，一起定时间、选餐厅。</Text>
            <View style={{ alignSelf: 'stretch', marginTop: 32 }}>
                <Action label="使用 Rauthy 登录" onPress={login} />
                <Text
                    accessibilityLiveRegion="polite"
                    style={[styles.error, { textAlign: 'center', height: 50, marginTop: 12 }]}
                >
                    {error}
                </Text>
            </View>
        </View>
    )
}

export function App() {
    return (
        <GestureHandlerRootView style={styles.fill}>
            <SafeAreaProvider>
                <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
                    <StatusBar barStyle="dark-content" />
                    <SafeAreaView style={styles.fill}>
                        <Root />
                    </SafeAreaView>
                </HeroUINativeProvider>
            </SafeAreaProvider>
        </GestureHandlerRootView>
    )
}
