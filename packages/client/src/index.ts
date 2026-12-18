import type {
    AccessToken,
    NotificationKey,
    NotificationSettings,
    PushRegistration,
    ActivitySubscription,
    MobileSession,
    Coordinates,
    CreatePlan,
    InviteLink,
    InvitePreview,
    McpSettings,
    MyPlans,
    MyProfile,
    ProfileUpdate,
    PlanAction,
    PlanDetail,
    PlanPhoto,
    PlanSummary,
    Profile,
    Place,
    PlaceSearch,
    SearchCity,
    CityOption,
    MapQuery,
    RouteQuery,
    RouteEstimate,
    RouteMode,
    TravelRequest,
    TravelTime,
    WeatherQuery,
    WeatherForecast,
} from '@fan/contracts'

type Transport = (
    url: string,
    init: {
        method: 'GET' | 'POST' | 'PUT' | 'DELETE'
        headers: Record<string, string>
        body?: string | FormData
        credentials?: RequestCredentials
    },
) => Promise<Response>

function sessionToken(
    base: string,
    session: { userId: string } | MobileSession,
    transport: Transport,
) {
    let cached: { token: string; refreshAt: number } | undefined
    let pending: Promise<string> | undefined

    async function exchange() {
        const started = Date.now()
        const mobile = 'mobileSession' in session
        const response = await transport(
            base + (mobile ? '/v1/auth/mobile/token' : '/v1/auth/token'),
            {
                method: 'POST',
                headers: mobile
                    ? { 'Content-Type': 'application/json' }
                    : { 'x-fan-user': session.userId },
                credentials: mobile ? 'omit' : 'same-origin',
                ...(mobile && { body: JSON.stringify(session) }),
            },
        )
        if (response.status === 401) throw new Error('unauthorized')
        if (!response.ok) throw new Error('session_unavailable')
        const { accessToken, expiresIn }: AccessToken = await response.json()
        cached = { token: accessToken, refreshAt: started + (expiresIn - 30) * 1000 }
        return accessToken
    }

    return () => {
        if (cached && cached.refreshAt > Date.now()) return cached.token
        pending ??= exchange().finally(() => {
            pending = undefined
        })
        return pending
    }
}

function resolveProfile(profile: MyProfile): MyProfile {
    if (!profile.avatarPath || !profile.imageBaseUrl) return profile
    return { ...profile, avatarUrl: profile.imageBaseUrl + profile.avatarPath }
}

export function createClient(
    base: string,
    session: string | { userId: string } | MobileSession,
    transport: Transport = fetch,
) {
    const getToken =
        typeof session === 'string' ? () => session : sessionToken(base, session, transport)
    async function request<T>(
        path: string,
        body?: unknown,
        method: 'GET' | 'POST' | 'PUT' | 'DELETE' = body ? 'POST' : 'GET',
    ): Promise<T> {
        const token = await getToken()
        const multipart = typeof FormData !== 'undefined' && body instanceof FormData
        const response = await transport(base + '/v1/' + path, {
            credentials: 'omit',
            method,
            headers: {
                ...(token && { authorization: 'Bearer ' + token }),
                ...(body && !multipart ? { 'Content-Type': 'application/json' } : {}),
            },
            body: multipart ? body : JSON.stringify(body),
        })
        if (response.status === 204) return undefined as T
        const data = await response.json().catch(() => null)
        if (!response.ok || data === null) throw new Error(data?.error ?? 'network')
        return data
    }
    const travelPath = (id: string, optionId: string) => 'plans/' + id + '/travel-times/' + optionId
    return {
        notificationSettings: () => request<NotificationSettings>('me/notification-settings'),
        setNotification: (key: NotificationKey, enabled: boolean) =>
            request<void>('me/notification-settings/' + key, { enabled }, 'PUT'),
        registerDevice: (input: PushRegistration) =>
            request<{ id: string; plans: string[] }>('me/devices', input, 'PUT'),
        unregisterDevice: (id: string) => request<void>('me/devices/' + id, undefined, 'DELETE'),
        trackPlan: (device: string, plan: string, input: ActivitySubscription) =>
            request<void>('me/devices/' + device + '/activities/' + plan, input, 'PUT'),
        untrackPlan: (device: string, plan: string) =>
            request<void>('me/devices/' + device + '/activities/' + plan, undefined, 'DELETE'),
        me: () => request<MyProfile>('me').then(resolveProfile),
        updateProfile: (input: ProfileUpdate) =>
            request<MyProfile>('me/profile', input, 'PUT').then(resolveProfile),
        setPreferredRouteMode: (mode: RouteMode) =>
            request<void>('me/preferred-route-mode', { mode }),
        mcpSettings: () => request<McpSettings>('me/mcp'),
        setMcpEnabled: (enabled: boolean) => request<McpSettings>('me/mcp', { enabled }),
        plans: () => request<MyPlans>('me/plans?participants=1'),
        detail: (id: string) => request<PlanDetail>('plans/' + id),
        uploadPlanPhoto: (id: string, photo: FormData) =>
            request<PlanPhoto>('plans/' + id + '/photos', photo),
        travelTimes: (id: string, optionId: string) =>
            request<TravelTime[]>(travelPath(id, optionId)),
        shareTravelTime: (id: string, optionId: string, input: TravelRequest) =>
            request<TravelTime[]>(travelPath(id, optionId), input),
        removeTravelTime: (id: string, optionId: string) =>
            request<TravelTime[]>(travelPath(id, optionId), undefined, 'DELETE'),
        create: (input: CreatePlan) => request<PlanSummary>('plans', input),
        act: ({ id, version }: PlanSummary, action: PlanAction) =>
            request<PlanSummary>('plans/' + id + '/actions', { ...action, version }),
        friends: () => request<Profile[]>('friends'),
        add: (userId: string) => request<Profile>('friends', { userId }),
        remove: (id: string) => request<void>('friends/' + id, undefined, 'DELETE'),
        share: (id: string) => request<InviteLink>('plans/' + id + '/invite-link'),
        reset: (id: string) => request<void>('plans/' + id + '/invite-link', undefined, 'DELETE'),
        preview: (token: string) => request<InvitePreview>('invitations/preview', { token }),
        join: (token: string) =>
            request<{ id: string; version: number }>('invitations/join', { token }),
        convertGps: (point: Coordinates) => request<Coordinates>('environment/convert-gps', point),
        city: (point: Coordinates) => request<SearchCity>('environment/city', point),
        cities: () => request<CityOption[]>('environment/cities'),
        places: (query: PlaceSearch) => request<Place[]>('environment/places', query),
        mapImage: (query: MapQuery) =>
            request<{ image: string }>('environment/map', query).then((data) => data.image),
        routes: (query: RouteQuery) => request<RouteEstimate[]>('environment/routes', query),
        weather: (query: WeatherQuery) =>
            request<WeatherForecast & { validForMs: number }>('environment/weather', query),
    }
}
export type Client = ReturnType<typeof createClient>
export type PlaceClient = Pick<Client, 'places' | 'mapImage' | 'convertGps' | 'city' | 'cities'>
