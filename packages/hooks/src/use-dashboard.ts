import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Client } from '@fan/client'
import type { MyPlans, MyProfile, Profile, RouteMode } from '@fan/contracts'
import { getErrorText, groupPlans, upcoming } from '@fan/core'
import { pollPlan, usePlanProgress } from './use-plan-progress.ts'

interface Dashboard {
    profile: MyProfile
    plans: MyPlans
    friends: Profile[]
}

export function useDashboard(api: Client, onSessionExpired?: () => void) {
    const [data, setData] = useState<Dashboard>()
    const [pendingMode, setPendingMode] = useState<RouteMode>()
    const [preferenceError, setPreferenceError] = useState('')
    const profileVersion = useRef(0)
    const preferenceVersion = useRef(0)
    const plans = data?.plans
    const groups = useMemo(() => plans && groupPlans(plans), [plans])
    const active = usePlanProgress(groups && upcoming(groups))

    // 开席后不再同步行程，改为检查发起人是否已结束或改期。
    useEffect(() => {
        if (!active) return
        return pollPlan(
            api.plans,
            (latest) => {
                setData((current) =>
                    current && current.plans === plans ? { ...current, plans: latest } : current,
                )
            },
            onSessionExpired,
        )
    }, [active, api, plans, onSessionExpired])

    const refresh = useCallback(async () => {
        const modeBeforeRefresh = preferenceVersion.current
        const profileBeforeRefresh = profileVersion.current
        const [profile, plans, friends] = await Promise.all([api.me(), api.plans(), api.friends()])
        // 刷新期间可能分别保存了个人资料和交通偏好，保留各自最新的值。
        const keepProfile = profileBeforeRefresh !== profileVersion.current
        const keepMode = modeBeforeRefresh !== preferenceVersion.current
        setData((current) => ({
            profile: {
                ...(keepProfile && current ? current.profile : profile),
                preferredRouteMode:
                    keepMode && current
                        ? current.profile.preferredRouteMode
                        : profile.preferredRouteMode,
            },
            plans: keepProfile && current ? current.plans : plans,
            friends,
        }))
    }, [api])

    async function saveProfile(displayName: string, avatar?: string) {
        if (!data) return
        try {
            const saved = await api.updateProfile({
                ...(displayName !== data.profile.displayName && { displayName }),
                ...(avatar && { avatar }),
            })
            profileVersion.current++
            setData(
                (current) =>
                    current && {
                        ...current,
                        profile: {
                            ...saved,
                            preferredRouteMode: current.profile.preferredRouteMode,
                        },
                    },
            )
            // 饭局摘要没有成员 ID，不能用昵称匹配并替换同名用户。
            void api
                .plans()
                .then((plans) => {
                    setData((current) =>
                        current && current.plans === data.plans ? { ...current, plans } : current,
                    )
                })
                .catch((error) => {
                    if (error instanceof Error && error.message === 'unauthorized')
                        onSessionExpired?.()
                })
        } catch (error) {
            if (error instanceof Error && error.message === 'unauthorized') onSessionExpired?.()
            throw error
        }
    }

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
        saveProfile,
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
