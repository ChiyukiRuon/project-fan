import { useState } from 'react'
import { Fieldset, Spinner } from '@heroui/react'
import { DIALOG_TITLES } from '@fan/core'
import { ErrorBanner, ModalSheet } from '../ui'
import { AccountPanel } from '../features/account'
import { AddFriendForm } from '../features/friends'
import { InvitationPreview } from '../features/invitations'
import { NewPlanForm, PlanDetailView } from '../features/plans'
import { DEMO_TOKEN } from './use-browser-session'
import { useWorkspaceContext } from './workspace-provider'
import styles from './app.module.css'

export function DialogHost() {
    const {
        dialog: currentDialog,
        detail: currentDetail,
        busy,
        closeDialog,
        run,
        profile,
        token,
        authenticated,
        logout,
        loginError,
        isDemo,
        changeAccount,
        friends,
        api,
        preview,
        error,
        setDialog,
        createPlan,
        submitPlanAction,
        joinInvitation,
        addFriend,
    } = useWorkspaceContext()

    // Keep the current dialog content mounted while HeroUI plays its exit animation.
    const [view, setView] = useState({ dialog: currentDialog, detail: currentDetail })
    if (currentDialog && (currentDialog !== view.dialog || currentDetail !== view.detail)) {
        setView({ dialog: currentDialog, detail: currentDetail })
    }

    const { dialog, detail } = view
    if (!dialog) return null

    const message = error || (!busy && dialog === 'invite' && loginError)
    const sheetSize =
        dialog === 'account' ? 'compact' : dialog === 'detail' || dialog === 'new' ? 'lg' : 'md'

    return (
        <ModalSheet
            open={Boolean(currentDialog)}
            title={DIALOG_TITLES[dialog]}
            size={sheetSize}
            onClose={closeDialog}
        >
            {(busy || message) && (
                <div className={styles.feedback}>
                    {busy && (
                        <div className={styles.busyRow}>
                            <Spinner size="sm" aria-label="处理中" />
                        </div>
                    )}
                    {message && <ErrorBanner message={message} />}
                </div>
            )}
            <Fieldset className={styles.fieldset} disabled={busy}>
                {dialog === 'account' && (
                    <AccountPanel
                        profile={profile}
                        token={token}
                        isDemo={isDemo}
                        demoToken={DEMO_TOKEN}
                        onChangeAccount={changeAccount}
                        onLogout={logout && (() => void run(logout))}
                    />
                )}

                {dialog === 'friend' && <AddFriendForm onSubmit={addFriend} />}

                {dialog === 'invite' && preview && (
                    <InvitationPreview
                        preview={preview}
                        isAuthenticated={authenticated}
                        onJoin={() => void joinInvitation()}
                        onRequireAuth={() => setDialog('')}
                    />
                )}

                {dialog === 'new' && (
                    <NewPlanForm
                        api={api}
                        friends={friends}
                        onSubmit={(input) => void createPlan(input)}
                    />
                )}

                {dialog === 'detail' && detail && profile && (
                    <PlanDetailView
                        key={detail.id}
                        plan={detail}
                        api={api}
                        me={profile}
                        friends={friends}
                        run={run}
                        onAct={submitPlanAction}
                    />
                )}
            </Fieldset>
        </ModalSheet>
    )
}
