import { useState } from 'react'
import { Spinner } from '@heroui/react'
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

    const sheetSize = dialog === 'detail' || dialog === 'new' ? 'lg' : 'md'

    return (
        <ModalSheet
            open={Boolean(currentDialog)}
            title={DIALOG_TITLES[dialog]}
            size={sheetSize}
            onClose={closeDialog}
        >
            {(busy || error) && (
                <div className={styles.feedback}>
                    {busy && (
                        <div className={styles.busyRow}>
                            <Spinner size="sm" aria-label="处理中" />
                        </div>
                    )}
                    {error && <ErrorBanner message={error} />}
                </div>
            )}
            <fieldset className={styles.fieldset} disabled={busy}>
                {dialog === 'account' && (
                    <AccountPanel
                        profile={profile}
                        token={token}
                        isDemo={isDemo}
                        demoToken={DEMO_TOKEN}
                        onChangeAccount={changeAccount}
                    />
                )}

                {dialog === 'friend' && <AddFriendForm onSubmit={addFriend} />}

                {dialog === 'invite' && preview && (
                    <InvitationPreview
                        preview={preview}
                        isAuthenticated={Boolean(token)}
                        onJoin={() => void joinInvitation()}
                        onRequireAuth={() => setDialog('account')}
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
            </fieldset>
        </ModalSheet>
    )
}
