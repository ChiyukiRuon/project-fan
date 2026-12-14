import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@fan/client'
import type { CreatePlan, InvitePreview, PlanAction } from '@fan/contracts'
import { getErrorText, type DialogId, type NavTabId } from '@fan/core'
import { useDashboard } from './use-dashboard.ts'
import { usePlanDetail } from './use-plan-detail.ts'

export interface WorkspaceAdapter {
    token: string
    browserUserId?: string
    onSessionExpired?: () => void
    isDemo: boolean
    apiBaseUrl: string
    fallbackBaseUrl?: string
    invitationToken: string
    onChangeAccount: (nextToken: string) => void
    onClearInvitation?: () => void
}

export function useWorkspace({
    token,
    browserUserId,
    onSessionExpired,
    isDemo,
    apiBaseUrl,
    fallbackBaseUrl,
    invitationToken,
    onChangeAccount,
    onClearInvitation,
}: WorkspaceAdapter) {
    const authenticated = Boolean(token || browserUserId)
    const api = useMemo(
        () => createClient(apiBaseUrl, browserUserId ? { userId: browserUserId } : token),
        [apiBaseUrl, token, browserUserId],
    )
    const { plans, groups, friends, refresh, profile } = useDashboard(api)
    const { detail, load, act: submitAction, clear } = usePlanDetail(api, refresh)

    const [page, setPage] = useState<NavTabId>('home')
    const [dialog, setDialog] = useState<DialogId>(invitationToken ? 'invite' : '')
    const [preview, setPreview] = useState<InvitePreview>()
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(authenticated || Boolean(invitationToken))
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
        if (!authenticated && !invitationToken) return
        void run(async () => {
            if (invitationToken && dialog === 'invite') {
                try {
                    setPreview(await api.preview(invitationToken))
                } catch (err) {
                    if (
                        !isDemo ||
                        fallbackBaseUrl === undefined ||
                        !(err instanceof Error) ||
                        err.message !== 'invite_unavailable'
                    ) {
                        throw err
                    }
                    // A fresh client defaults to demo mode, but may have opened a real invite link.
                    await createClient(fallbackBaseUrl, '').preview(invitationToken)
                    onChangeAccount('')
                    return
                }
            }
            if (authenticated) await refresh()
        })
        // Intentionally triggered when the API client identity changes (e.g. token switch).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [api])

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
                onClearInvitation?.()
                await openPlan(plan.id)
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
        token,
        authenticated,
        isDemo,
        changeAccount: onChangeAccount,
        api,
        profile,
        plans,
        groups,
        friends,
        refresh,
        detail,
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
        addFriend,
        removeFriend,
        invitationToken,
    }
}

export type WorkspaceState = ReturnType<typeof useWorkspace>
