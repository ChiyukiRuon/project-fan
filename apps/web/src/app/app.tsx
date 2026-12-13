import { Button, Spinner } from '@heroui/react'
import { LogIn } from 'lucide-react'
import { NAV_TABS } from '@fan/core'
import { AppShell, PageHeader } from '../layout'
import { EmptyState, ErrorBanner } from '../ui'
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
        isDemo,
        page,
        busy,
        token,
        navigate,
        setDialog,
        run,
        refresh,
        showPlan,
        removeFriend,
    } = useWorkspaceContext()

    const currentTab = NAV_TABS.find((tab) => tab.id === page) ?? NAV_TABS[0]

    return (
        <>
            <AppShell
                navigation={{
                    activePage: page,
                    pendingCount: plans?.pending.length ?? 0,
                    profile,
                    isDemo,
                    onNavigate: navigate,
                    onOpenAccount: () => setDialog('account'),
                }}
                header={
                    <PageHeader
                        title={currentTab.title}
                        busy={busy}
                        canRefresh={Boolean(token)}
                        primaryLabel={page === 'friends' ? '添加好友' : '发起饭局'}
                        onRefresh={() => void run(refresh)}
                        onPrimaryAction={() =>
                            setDialog(profile ? (page === 'friends' ? 'friend' : 'new') : 'account')
                        }
                    />
                }
            >
                {!dialog && error && <ErrorBanner message={error} />}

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
                        icon={<LogIn size={24} />}
                        title="登录以管理你的饭局"
                        description="输入开发会话令牌，或使用内置演示账号快速体验完整聚餐流程。"
                        action={
                            <Button onPress={() => setDialog('account')}>登录账号</Button>
                        }
                    />
                )}
            </AppShell>

            <DialogHost />
        </>
    )
}

export function App() {
    const session = useBrowserSession()
    return (
        <WorkspaceProvider key={session.token} {...session}>
            <WorkspaceScreen />
        </WorkspaceProvider>
    )
}
