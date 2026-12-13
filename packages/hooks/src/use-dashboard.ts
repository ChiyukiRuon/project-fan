import { useCallback, useMemo, useState } from 'react'
import type { Client } from '@fan/client'
import type { MyPlans, Profile } from '@fan/contracts'
import { groupPlans } from '@fan/core'

interface Dashboard {
    profile: Profile
    plans: MyPlans
    friends: Profile[]
}

export function useDashboard(api: Client) {
    const [data, setData] = useState<Dashboard>()
    const groups = useMemo(() => data && groupPlans(data.plans), [data])
    const refresh = useCallback(async () => {
        const [profile, plans, friends] = await Promise.all([api.me(), api.plans(), api.friends()])
        setData({ profile, plans, friends })
    }, [api])
    return {
        profile: data?.profile,
        plans: data?.plans,
        friends: data?.friends ?? [],
        groups,
        refresh,
    }
}
