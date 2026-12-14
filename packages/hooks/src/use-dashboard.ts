import { useCallback, useMemo, useRef, useState } from 'react'
import type { Client } from '@fan/client'
import type { MyPlans, MyProfile, Profile, RouteMode } from '@fan/contracts'
import { getErrorText, groupPlans } from '@fan/core'

interface Dashboard {
    profile: MyProfile
    plans: MyPlans
    friends: Profile[]
}

export function useDashboard(api: Client, onSessionExpired?: () => void) {
    const [data, setData] = useState<Dashboard>()
    const [pendingMode, setPendingMode] = useState<RouteMode>()
    const [preferenceError, setPreferenceError] = useState('')
    const preferenceVersion = useRef(0)
    const plans = data?.plans
    const groups = useMemo(() => plans && groupPlans(plans), [plans])
    const refresh = useCallback(async () => {
        const version = preferenceVersion.current
        const [profile, plans, friends] = await Promise.all([api.me(), api.plans(), api.friends()])
        // A refresh started before a successful save may still contain the old mode.
        const keepMode = version !== preferenceVersion.current
        setData((current) => ({
            profile:
                keepMode && current
                    ? { ...profile, preferredRouteMode: current.profile.preferredRouteMode }
                    : profile,
            plans,
            friends,
        }))
    }, [api])

    async function addPlanFriend(userId: string) {
        try {
            const friend = await api.add(userId)
            setData((current) => {
                if (!current || current.friends.some((item) => item.id === friend.id))
                    return current
                const friends = [...current.friends, friend].sort((a, b) =>
                    a.displayName.localeCompare(b.displayName, 'zh-CN'),
                )
                return { ...current, friends }
            })
        } catch (error) {
            if (error instanceof Error && error.message === 'unauthorized') onSessionExpired?.()
            throw error
        }
    }

    async function saveRouteMode(mode: RouteMode) {
        if (!data || pendingMode || mode === data.profile.preferredRouteMode) return
        setPendingMode(mode)
        setPreferenceError('')
        try {
            await api.setPreferredRouteMode(mode)
            preferenceVersion.current++
            setData(
                (current) =>
                    current && {
                        ...current,
                        profile: { ...current.profile, preferredRouteMode: mode },
                    },
            )
        } catch (error) {
            setPreferenceError(getErrorText(error))
            if (error instanceof Error && error.message === 'unauthorized') onSessionExpired?.()
        } finally {
            setPendingMode(undefined)
        }
    }

    return {
        profile:
            pendingMode && data
                ? { ...data.profile, preferredRouteMode: pendingMode }
                : data?.profile,
        routePreference: {
            save: saveRouteMode,
            saving: Boolean(pendingMode),
            error: preferenceError,
        },
        plans,
        friends: data?.friends ?? [],
        addPlanFriend,
        groups,
        refresh,
    }
}
