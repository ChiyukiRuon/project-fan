import type {
    Coordinates,
    CreatePlan,
    InviteLink,
    InvitePreview,
    MyPlans,
    PlanAction,
    PlanDetail,
    PlanSummary,
    Profile,
    Place,
    PlaceSearch,
    SearchCity,
    CityOption,
    MapQuery,
    RouteQuery,
    RouteEstimate,
    TravelRequest,
    TravelTime,
    WeatherQuery,
    WeatherForecast,
} from '@fan/contracts'

type Transport = (
    url: string,
    init: { method: 'GET' | 'POST' | 'DELETE'; headers: Record<string, string>; body?: string },
) => Promise<Response>
export function createClient(
    base: string,
    session: string | { userId: string },
    transport: Transport = fetch,
) {
    async function request<T>(
        path: string,
        body?: unknown,
        method: 'GET' | 'POST' | 'DELETE' = body ? 'POST' : 'GET',
    ): Promise<T> {
        const response = await transport(base + '/v1/' + path, {
            method,
            headers: {
                ...(typeof session === 'string'
                    ? session && { authorization: 'Bearer ' + session }
                    : { 'x-fan-user': session.userId }),
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            body: JSON.stringify(body),
        })
        if (response.status === 204) return undefined as T
        const data = await response.json().catch(() => null)
        if (!response.ok || data === null) throw new Error(data?.error ?? 'network')
        return data
    }
    const travelPath = (id: string, optionId: string) => 'plans/' + id + '/travel-times/' + optionId
    return {
        me: () => request<Profile>('me'),
        plans: () => request<MyPlans>('me/plans?participants=1'),
        detail: (id: string) => request<PlanDetail>('plans/' + id),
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
