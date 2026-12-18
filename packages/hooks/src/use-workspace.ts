import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@fan/client'
import type { CreatePlan, InvitePreview, MobileSession, PlanAction } from '@fan/contracts'
import { getErrorText, type DialogId, type NavTabId } from '@fan/core'
import { useDashboard } from './use-dashboard.ts'
import { usePlanDetail } from './use-plan-detail.ts'

export interface WorkspaceAdapter {
    token?: string
    mobileSession?: MobileSession
    browserUserId?: string
    onSessionExpired?: () => void
    apiBaseUrl: string
    invitationToken: string
    onClearInvitation?: () => void
}

export function useWorkspace({
    token = '',
    mobileSession,
    browserUserId,
    onSessionExpired,
    apiBaseUrl,
    invitationToken,
    onClearInvitation,
}: WorkspaceAdapter) {
    const authenticated = Boolean(token || browserUserId || mobileSession)
    const api = useMemo(
        () =>
            createClient(
                apiBaseUrl,
                mobileSession ?? (browserUserId ? { userId: browserUserId } : token),
            ),
        [apiBaseUrl, token, browserUserId, mobileSession],
    )
    const {
        plans,
        groups,
        friends,
        addPlanFriend,
        refresh,
        profile,
        saveProfile,
        routePreference,
    } = useDashboard(api, onSessionExpired)
    const {
        detail,
        load,
        act: submitAction,
        clear,
        uploadPlanPhoto,
    } = usePlanDetail(api, refresh, onSessionExpired)

    const [page, setPage] = useState<NavTabId>('home')
    const [dialog, setDialog] = useState<DialogId>(invitationToken ? 'invite' : '')
    const [invitation, setInvitation] = useState<{ token: string; preview: InvitePreview }>()
    const preview = invitation?.token === invitationToken ? invitation.preview : undefined
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(authenticated)
    const busyRef = useRef(false)

    const navigate = useCallback((next: NavTabId) => {
        setPage(next)
        setError('')
    }, [])

    const closeDialog = useCallback(() => {
        if (busyRef.current) return
        if (invitationToken) onClearInvitation?.()
        setDialog('')
        setError('')
        clear()
    }, [clear, invitationToken, onClearInvitation])

    const run = useCallback(
        async (task: () => Promise<void>): Promise<boolean> => {
            if (busyRef.current) return false
            busyRef.current = true
            setBusy(true)
            setError('')
            try {
                await task()
                return true
            } catch (err) {
                setError(getErrorText(err))
                if (err instanceof Error && err.message === 'unauthorized') {
                    onSessionExpired?.()
                }
                return false
            } finally {
                busyRef.current = false
                setBusy(false)
            }
        },
        [onSessionExpired],
    )

    useEffect(() => {
        if (authenticated) void run(refresh)
    }, [authenticated, refresh, run])

    // An invitation may arrive while the mobile workspace is already open.
    useEffect(() => {
        if (!invitationToken) {
            setInvitation(undefined)
            return
        }
        let active = true
        setDialog('invite')
        setError('')
        api.preview(invitationToken).then(
            (preview) => {
                if (active) setInvitation({ token: invitationToken, preview })
            },
            (err) => {
                if (active) setError(getErrorText(err))
            },
        )
        return () => {
            active = false
        }
    }, [api, invitationToken])

    const openPlan = useCallback(
        async (id: string) => {
            await load(id)
            setDialog('detail')
        },
        [load],
    )

    const showPlan = useCallback((id: string) => run(() => openPlan(id)), [openPlan, run])

    const act = useCallback(
        async (action: PlanAction) => {
            await submitAction(action)
            if (action.kind === 'respond' && action.response === 'declined') {
                if (invitationToken) onClearInvitation?.()
                setDialog('')
                setError('')
                clear()
            }
        },
        [clear, invitationToken, onClearInvitation, submitAction],
    )

    const submitPlanAction = useCallback((action: PlanAction) => run(() => act(action)), [act, run])

    const createPlan = useCallback(
        (input: CreatePlan) =>
            run(async () => {
                const plan = await api.create(input)
                setPage('home')
                await openPlan(plan.id)
                await refresh()
            }),
        [api, openPlan, refresh, run],
    )

    const joinInvitation = useCallback(
        () =>
            run(async () => {
                const plan = await api.join(invitationToken)
                await openPlan(plan.id)
                onClearInvitation?.()
                await refresh()
            }),
        [api, invitationToken, onClearInvitation, openPlan, refresh, run],
    )

    const addFriend = useCallback(
        (userId: string) =>
            run(async () => {
                await api.add(userId)
                await refresh()
                setDialog('')
                setError('')
            }),
        [api, refresh, run],
    )

    const removeFriend = useCallback(
        (userId: string) =>
            run(async () => {
                await api.remove(userId)
                await refresh()
            }),
        [api, refresh, run],
    )

    return {
        authenticated,
        api,
        profile,
        saveProfile,
        routePreference,
        plans,
        groups,
        friends,
        refresh,
        detail,
        uploadPlanPhoto,
        preview,
        page,
        navigate,
        dialog,
        setDialog,
        closeDialog,
        busy,
        error,
        run,
        openPlan,
        showPlan,
        act,
        submitPlanAction,
        createPlan,
        joinInvitation,
        addPlanFriend,
        addFriend,
        removeFriend,
        invitationToken,
    }
}

export type WorkspaceState = ReturnType<typeof useWorkspace>
