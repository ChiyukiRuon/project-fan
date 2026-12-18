import { Button, Spinner } from '@heroui/react'
import { LogIn, RefreshCw } from 'lucide-react'
import { NAV_TABS } from '@fan/core'
import { AppShell, PageHeader } from '../layout'
import { EmptyState, ErrorToast } from '../ui'
import { LoginPage, PrivacyPage } from '../features/account'
import { FriendsView } from '../features/friends'
import { PlansView } from '../features/plans'
import { DialogHost } from './dialog-host'
import { useBrowserSession } from './use-browser-session'
import { useWorkspaceContext, WorkspaceProvider } from './workspace-provider'
import styles from './app.module.css'

function WorkspaceScreen() {
    const {
        dialog,
        api,
        error,
        plans,
        groups,
        friends,
        profile,
        page,
        busy,
        authenticated,
        login,
        loginError,
        providers,
        invitationToken,
        navigate,
        setDialog,
        run,
        refresh,
        showPlan,
        uploadPlanPhoto,
        removeFriend,
    } = useWorkspaceContext()

    if (!authenticated) {
        return (
            <LoginPage
                busy={busy}
                error={error || loginError}
                hasInvitation={Boolean(invitationToken)}
                providers={providers}
                onLogin={(id) => void run(() => login(id))}
            />
        )
    }

    const currentTab = NAV_TABS.find((tab) => tab.id === page) ?? NAV_TABS[0]

    return (
        <AppShell
            navigation={{
                activePage: page,
                pendingCount: plans?.pending.length ?? 0,
                profile,
                onNavigate: navigate,
                onOpenAccount: () => setDialog('account'),
            }}
            header={
                <PageHeader
                    title={currentTab.title}
                    busy={busy}
                    canRefresh={authenticated}
                    primaryLabel={page === 'friends' ? '添加好友' : '发起饭局'}
                    onRefresh={() => void run(refresh)}
                    onPrimaryAction={() =>
                        setDialog(profile ? (page === 'friends' ? 'friend' : 'new') : 'account')
                    }
                />
            }
        >
            {!dialog && error && <ErrorToast message={error} />}

            {plans && groups ? (
                page === 'friends' ? (
                    <FriendsView
                        friends={friends}
                        onRemove={(friend) => void removeFriend(friend.id)}
                        onAddNew={() => setDialog('friend')}
                    />
                ) : (
                    <PlansView
                        api={api}
                        uploadPlanPhoto={uploadPlanPhoto}
                        userId={profile?.id}
                        groups={groups}
                        section={page}
                        onOpen={(id) => void showPlan(id)}
                        onCreateNew={() => setDialog('new')}
                    />
                )
            ) : busy ? (
                <div className={styles.centered}>
                    <Spinner size="lg" aria-label="加载工作区" />
                </div>
            ) : (
                <EmptyState
                    icon={<RefreshCw size={24} />}
                    title="请重新加载工作区"
                    action={<Button onPress={() => void run(refresh)}>重新加载</Button>}
                />
            )}
        </AppShell>
    )
}

export function App() {
    const session = useBrowserSession()
    const target = session.configuredUrl
    if (target)
        return (
            <EmptyState
                icon={<LogIn size={24} />}
                title="请从配置的地址打开饭计划"
                description={`登录和回调需要使用同一地址。当前配置为 ${target.origin}。`}
                action={<Button onPress={() => location.replace(target.href)}>前往饭计划</Button>}
            />
        )
    if (session.unavailable)
        return (
            <>
                <ErrorToast message="无法获取登录状态，请检查网络后重试" />
                <EmptyState
                    icon={<LogIn size={24} />}
                    title="请重新加载饭计划"
                    action={<Button onPress={() => location.reload()}>重新加载</Button>}
                />
            </>
        )
    if (session.pending)
        return (
            <div className={styles.centered}>
                <Spinner aria-label="检查登录状态" />
            </div>
        )
    if (session.needsConsent)
        return <PrivacyPage onAccept={session.acceptPrivacy} onLogout={session.logout} />
    return (
        <WorkspaceProvider key={session.browserUserId ?? 'anonymous'} {...session}>
            <WorkspaceScreen />
            <DialogHost />
        </WorkspaceProvider>
    )
}
