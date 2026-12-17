import { useState } from 'react'
import { Image, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { HeroUINativeProvider, Button, Card, PressableFeedback, Surface } from 'heroui-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'
import {
    Inbox,
    LayoutGrid,
    Link2,
    LogIn,
    Plus,
    RefreshCw,
    Settings,
    UserRoundPlus,
    UsersRound,
} from 'lucide-react-native'
import { Uniwind } from 'uniwind'
import { DIALOG_TITLES } from '@fan/core'
import type { CreatePlan } from '@fan/contracts'
import { colors, fontSize, layout, radius, spacing } from '@fan/design-tokens'
import { useWorkspace, type WorkspaceState } from '@fan/hooks'
import { apiBaseUrl, useMobileSession } from './session'
import { Action, Field, Panel, Portrait, Sheet, styles, useDelayedFlag, Waiting } from './ui'
import { Details } from './plans'
import { Arrangements, Plans, TitleRow } from './plan-cards'
import { ScheduleForm } from './schedule'
import { usePush } from './push'
import { PrivacyLink } from './privacy'
import { Account } from './account'
import { invitationToken } from './invite-link'
import { NAV_ITEMS, NAV_TABS, type MobileTab } from './navigation'

Uniwind.setTheme('light')
const icons = {
    home: LayoutGrid,
    pending: Inbox,
    friends: UsersRound,
    account: Settings,
}
const logo = require('../android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png')
type Session = ReturnType<typeof useMobileSession>

function useMobileWorkspace(auth: Session) {
    const workspace = useWorkspace({
        apiBaseUrl,
        mobileSession: auth.session,
        onSessionExpired: auth.expired,
        invitationToken: auth.invitation,
        onClearInvitation: () => auth.setInvitation(''),
    })
    const push = usePush(workspace, apiBaseUrl, auth.expired)
    const [account, setAccount] = useState(false)
    const activeTab: MobileTab = account
        ? 'account'
        : workspace.page === 'history'
          ? 'home'
          : workspace.page

    function openTab(tab: MobileTab) {
        setAccount(tab === 'account')
        workspace.navigate(tab === 'account' ? workspace.page : tab)
    }

    async function createPlan(input: CreatePlan) {
        const created = await workspace.createPlan(input)
        if (created) setAccount(false)
        return created
    }

    return { ...workspace, push, activeTab, openTab, createPlan }
}

type MobileWorkspace = ReturnType<typeof useMobileWorkspace>

function Navigation({ workspace: w }: { workspace: MobileWorkspace }) {
    const { bottom } = useSafeAreaInsets()
    const unavailable = useDelayedFlag(!w.profile)
    return (
        <Surface
            style={[
                styles.row,
                {
                    borderTopWidth: 1,
                    borderColor: colors.line,
                    height: layout.bottomNavHeight + bottom,
                    paddingTop: spacing.xs,
                    paddingBottom: spacing.xs + bottom,
                    paddingHorizontal: 8,
                    gap: 0,
                    borderRadius: 0,
                },
            ]}
        >
            {NAV_ITEMS.map((item) => {
                const { id } = item
                if (id === 'new') {
                    return (
                        <View key={id} style={{ flex: 1, alignItems: 'center' }}>
                            <Button
                                isIconOnly
                                accessibilityLabel={item.title}
                                isDisabled={unavailable}
                                onPress={() => w.profile && w.setDialog('new')}
                                style={{
                                    width: 48,
                                    height: 40,
                                    borderRadius: radius.control,
                                    backgroundColor: colors.accent,
                                }}
                            >
                                <Plus size={24} color={colors.surface} strokeWidth={2.5} />
                            </Button>
                        </View>
                    )
                }
                const active = w.activeTab === id
                const Icon = icons[id]
                const color = active ? colors.accent : colors.muted
                const count = id === 'pending' ? w.plans?.pending.length : 0
                return (
                    <PressableFeedback
                        key={id}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        onPress={() => w.openTab(id)}
                        style={{
                            flex: 1,
                            alignSelf: 'stretch',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: spacing.xs,
                            overflow: 'visible',
                        }}
                    >
                        <Icon size={22} color={color} strokeWidth={active ? 2.5 : 1.8} />
                        <Text
                            style={{
                                color,
                                fontSize: fontSize.xs,
                                fontWeight: active ? '700' : '400',
                            }}
                        >
                            {item.shortTitle}
                        </Text>
                        {!!count && (
                            <View
                                pointerEvents="none"
                                style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: '50%',
                                    marginLeft: 9,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    paddingHorizontal: spacing.xs,
                                    minWidth: 17,
                                    minHeight: 17,
                                    backgroundColor: colors.badgeAlert,
                                    borderRadius: radius.pill,
                                }}
                            >
                                <Text
                                    numberOfLines={1}
                                    style={{
                                        fontSize: 10,
                                        fontWeight: '600',
                                        includeFontPadding: false,
                                        color: colors.surface,
                                    }}
                                >
                                    {count > 99 ? '99+' : count}
                                </Text>
                            </View>
                        )}
                    </PressableFeedback>
                )
            })}
        </Surface>
    )
}

function AddFriend({ workspace: w }: { workspace: WorkspaceState }) {
    const [id, setId] = useState('')
    return (
        <Panel>
            <Field
                label="好友 ID"
                value={id}
                onChange={setId}
                placeholder="请粘贴对方设置中的好友 ID"
            />
            <Action label="添加好友" disabled={!id.trim()} onPress={() => w.addFriend(id.trim())} />
        </Panel>
    )
}

function Friends({ workspace: w }: { workspace: WorkspaceState }) {
    const [remove, setRemove] = useState('')
    if (!w.friends.length)
        return (
            <Panel title="还没有好友">
                <Text style={styles.muted}>添加好友后，就能直接邀请对方参加饭局。</Text>
                <Action label="添加第一位好友" onPress={() => w.setDialog('friend')} />
            </Panel>
        )
    return (
        <>
            {w.friends.map((friend) => (
                <Card style={[styles.card, styles.row]} key={friend.id}>
                    <Portrait person={friend} />
                    <View style={styles.grow}>
                        <Text style={styles.body}>{friend.displayName}</Text>
                        <Text style={styles.caption}>{friend.id.slice(0, 8)}</Text>
                    </View>
                    {remove === friend.id ? (
                        <Sheet title="移除好友" close={() => setRemove('')} error={w.error}>
                            <Text style={styles.body}>
                                确定将「{friend.displayName}
                                」移出好友列表？已发出的饭局邀请不受影响。
                            </Text>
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
                        </Sheet>
                    ) : (
                        <Action
                            small
                            variant="ghost"
                            label="移除"
                            onPress={() => setRemove(friend.id)}
                        />
                    )}
                </Card>
            ))}
        </>
    )
}

function Login({
    auth,
    enter,
    workspace,
}: {
    auth: Session
    enter: () => void
    workspace: MobileWorkspace
}) {
    const [accepted, setAccepted] = useState(false)
    const error = auth.error || workspace.error
    return (
        <ScrollView
            contentContainerStyle={{
                flexGrow: 1,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 12,
                paddingVertical: 24,
            }}
        >
            <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
                <Defs>
                    <RadialGradient id="glow" cx="50%" cy="0%" rx="82%" ry="72%">
                        <Stop offset="0" stopColor={colors.heroBg} />
                        <Stop offset="1" stopColor={colors.background} />
                    </RadialGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#glow)" />
            </Svg>
            <View style={{ width: '100%', paddingHorizontal: 16, alignItems: 'center' }}>
                <Card
                    style={[
                        styles.card,
                        {
                            padding: 24,
                            width: '100%',
                            maxWidth: 400,
                            borderRadius: radius.sheet,
                            gap: spacing.lg,
                            boxShadow: '0 14px 48px rgba(25,63,40,0.07)',
                        },
                    ]}
                >
                    <View style={{ alignItems: 'center', gap: 8 }}>
                        <Image style={{ width: 68, height: 68, borderRadius: 16 }} source={logo} />
                        <Text style={[styles.title, { fontSize: fontSize.heading, marginTop: 8 }]}>
                            {auth.needsConsent ? '确认隐私政策' : '登录饭计划'}
                        </Text>
                        <Text style={styles.muted}>
                            {auth.needsConsent
                                ? '请先阅读并同意当前版本的隐私政策。'
                                : auth.invitation
                                  ? '登录以继续接受邀请。'
                                  : '和好友约时间、选餐厅，一起吃顿饭。'}
                        </Text>
                    </View>
                    {!!error && <Text style={styles.error}>{error}</Text>}
                    <Action
                        disabled={!accepted}
                        label={auth.needsConsent ? '继续使用当前账号' : '使用 Rauthy 登录'}
                        icon={<LogIn size={18} color={colors.surface} />}
                        onPress={() => auth.login(accepted)}
                    />
                    <PrivacyLink accepted={accepted} onChange={setAccepted} />
                </Card>
            </View>
            {auth.needsConsent ? (
                <Action
                    variant="ghost"
                    label="退出饭计划"
                    onPress={() => workspace.run(auth.logout)}
                />
            ) : (
                <Action variant="ghost" label="打开饭局邀请链接" onPress={enter} />
            )}
        </ScrollView>
    )
}

function Dashboard({
    workspace: w,
    enter,
    auth,
}: {
    workspace: MobileWorkspace
    enter: () => void
    auth: Session
}) {
    const { groups, profile } = w
    const page = w.activeTab === 'account' ? 'account' : w.page
    const friends = page === 'friends'
    return (
        <>
            <View
                style={[
                    styles.row,
                    { paddingHorizontal: 16, paddingVertical: 12, minHeight: 64, gap: 4 },
                ]}
            >
                <Text accessibilityRole="header" style={[styles.title, styles.grow]}>
                    {NAV_TABS.find((tab) => tab.id === w.activeTab)?.title}
                </Text>
                {page !== 'account' && (
                    <Button
                        isIconOnly
                        size="sm"
                        hitSlop={4}
                        variant="ghost"
                        accessibilityLabel="刷新"
                        onPress={() => void w.run(w.refresh)}
                    >
                        <RefreshCw size={17} color={colors.mutedStrong} />
                    </Button>
                )}
                {friends && (
                    <Button
                        isIconOnly
                        size="sm"
                        hitSlop={4}
                        variant="ghost"
                        accessibilityLabel="添加好友"
                        onPress={() => profile && w.setDialog('friend')}
                    >
                        <UserRoundPlus size={19} color={colors.mutedStrong} />
                    </Button>
                )}
                {page === 'pending' && (
                    <Button
                        isIconOnly
                        size="sm"
                        hitSlop={4}
                        variant="ghost"
                        accessibilityLabel="通过邀请链接加入"
                        onPress={enter}
                    >
                        <Link2 size={19} color={colors.mutedStrong} />
                    </Button>
                )}
            </View>
            {!w.dialog && !!w.error && (
                <Text style={[styles.error, { paddingHorizontal: 16 }]}>{w.error}</Text>
            )}
            {!profile || !groups ? (
                <View style={styles.center}>
                    {w.busy ? (
                        <Waiting />
                    ) : (
                        <Action label="重新加载" onPress={() => w.run(w.refresh)} />
                    )}
                </View>
            ) : friends || page === 'account' ? (
                <ScrollView
                    key={page}
                    contentContainerStyle={[
                        styles.stack,
                        { paddingHorizontal: 16, paddingBottom: 24 },
                    ]}
                >
                    {friends ? (
                        <Friends workspace={w} />
                    ) : (
                        <Account
                            push={w.push}
                            workspace={w}
                            expired={auth.expired}
                            logout={auth.logout}
                        />
                    )}
                </ScrollView>
            ) : (
                <Plans key={w.activeTab} workspace={w} section={page} groups={groups} />
            )}
            <Navigation workspace={w} />
        </>
    )
}

function Workspace({ auth }: { auth: Session }) {
    const [paste, setPaste] = useState(false)
    const [input, setInput] = useState('')
    const enter = () => {
        setInput('')
        setPaste(true)
    }
    const w = useMobileWorkspace(auth)
    const { dialog, preview } = w
    return (
        <>
            {auth.session ? (
                <Dashboard workspace={w} enter={enter} auth={auth} />
            ) : (
                <Login
                    key={auth.needsConsent ? 'resume' : 'login'}
                    auth={auth}
                    enter={enter}
                    workspace={w}
                />
            )}
            {paste && (
                <Sheet title="打开饭局邀请" close={() => setPaste(false)}>
                    <Field
                        label="邀请链接"
                        value={input}
                        maxLength={1024}
                        placeholder="粘贴好友分享的链接"
                        onChange={setInput}
                    />
                    {!!input && !invitationToken(input) && (
                        <Text style={styles.error}>请粘贴完整的饭局邀请链接</Text>
                    )}
                    <Action
                        label="预览饭局"
                        disabled={!invitationToken(input)}
                        onPress={() => {
                            setPaste(false)
                            auth.setInvitation(invitationToken(input))
                        }}
                    />
                </Sheet>
            )}
            {!!dialog && (
                <Sheet
                    title={DIALOG_TITLES[dialog]}
                    fixedHeight={dialog === 'invite' ? 465 : undefined}
                    close={w.closeDialog}
                    error={w.error || (!auth.session ? auth.error : '')}
                >
                    {dialog === 'invite' &&
                        (preview ? (
                            <>
                                <TitleRow plan={preview} />
                                <Text style={styles.muted}>
                                    {preview.participantCount} 人已加入
                                </Text>
                                <Arrangements plan={preview} />
                                <Action
                                    label={auth.session ? '加入饭局' : '登录后加入'}
                                    onPress={
                                        auth.session ? w.joinInvitation : () => w.setDialog('')
                                    }
                                />
                            </>
                        ) : !w.error ? (
                            <Waiting />
                        ) : null)}
                    {dialog === 'friend' && <AddFriend workspace={w} />}
                    {dialog === 'new' && <ScheduleForm workspace={w} />}
                    {dialog === 'detail' && w.detail && w.profile && (
                        <Details
                            key={w.detail.id}
                            push={w.push}
                            workspace={w}
                            plan={w.detail}
                            userId={w.profile.id}
                        />
                    )}
                </Sheet>
            )}
        </>
    )
}

function Root() {
    const auth = useMobileSession()
    return auth.ready ? (
        <Workspace key={auth.session?.userId ?? 'anonymous'} auth={auth} />
    ) : (
        <View style={styles.center}>
            <Waiting />
        </View>
    )
}

export function App() {
    return (
        <GestureHandlerRootView style={styles.fill}>
            <SafeAreaProvider>
                <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
                    <StatusBar barStyle="dark-content" />
                    <SafeAreaView edges={['top', 'left', 'right']} style={styles.fill}>
                        <Root />
                    </SafeAreaView>
                </HeroUINativeProvider>
            </SafeAreaProvider>
        </GestureHandlerRootView>
    )
}
