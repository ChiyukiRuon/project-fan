export interface LoginProviderInfo {
    id: string
    name: string
}

export const mobileCallback = 'top.chiyukiruon.fan://auth/callback'

export interface MobileLogin {
    url: string
    verifier: string
}

export interface MobileSession {
    userId: string
    mobileSession: string
}

export interface BrowserSessionStatus {
    providers: LoginProviderInfo[]
    webOrigin?: string
    userId: string | null
}

export interface AccessToken {
    tokenType: 'Bearer'
    accessToken: string
    expiresIn: number
}

export type McpSettings = { enabled: false } | { enabled: true; token: string }
export const mcpPath = '/v1/mcp'

export const transitions = {
    draft: ['discussing', 'confirmed', 'cancelled'],
    discussing: ['draft', 'confirmed', 'cancelled'],
    confirmed: ['completed', 'cancelled'],
    completed: ['archived'],
    cancelled: ['archived'],
    archived: [],
} as const

export type PlanStatus = keyof typeof transitions

export interface InviteLink {
    id: string
    url: string
    qrCode: string
}

export type InviteMethod = 'friend' | 'link' | 'qr'

interface PreviewPlace {
    placeName: string
    address: string | null
}

export interface InvitePreview {
    title: string
    status: Extract<PlanStatus, 'draft' | 'discussing' | 'confirmed'>
    meetingAt: string | null
    mealAt: string | null
    timeZone: string
    meetingPlace: PreviewPlace | null
    mealPlace: PreviewPlace | null
    participantCount: number
}

export interface Coordinates {
    longitude: number
    latitude: number
}

export interface SearchCity {
    name: string
    region: string
}

export interface CityOption extends SearchCity {
    province: string
    center: Coordinates
}

export type PlaceSearch =
    | { keyword: string; city?: string; origin?: Coordinates }
    | { center: Coordinates; keyword?: string }
    | { point: Coordinates }

export const routeModes = ['walking', 'bicycling', 'transit', 'driving'] as const
export type RouteMode = (typeof routeModes)[number]

export interface RouteQuery {
    origin: Coordinates
    destination: Coordinates
    mode: RouteMode
}

export interface TravelRequest {
    origin: Coordinates
    mode: RouteMode
    routeId?: string
    // Only for a destination without a saved map point.
    destination?: Coordinates
}

export interface TravelTime {
    userId: string
    displayName: string
    avatarUrl?: string
    mode: RouteMode
    durationSeconds: number
    updatedAt: string
}

export interface RouteEstimate {
    routeId?: string
    summary?: string
    // Each segment is an independent GCJ-02 line, in longitude/latitude order.
    lines?: [number, number][][]
    distanceMeters: number
    durationSeconds: number
}

export interface WeatherQuery {
    coordinates: Coordinates
    date: string
    mealAt?: string
}

export interface HourlyForecast {
    date: string
    forecastTime: string
    condition: string
    temperatureC: number
    feelsLikeC?: number
    precipitationProbability?: number
    windScale?: number
    attributions: string[]
}

export type WeatherForecast = DailyForecast | HourlyForecast

export interface DailyForecast {
    date: string
    day: string
    night: string
    dayTemperatureC: number
    nightTemperatureC: number
    attributions: string[]
}

export interface MapQuery {
    center: Coordinates
    zoom: number
}

export interface Place {
    placeName: string
    address?: string
    reference?: { provider: string; id: string }
    coordinates?: Coordinates
}

export interface CreatePlan {
    title: string
    timeZone?: string
    meetingAt?: string
    meetingPlace?: Place
    mealAt?: string
    mealPlace?: Place
    options?: Place[]
    inviteeIds?: string[]
}

export interface PlanSummary {
    participants?: string[] | null
    participantAvatarUrls?: (string | null)[]
    id: string
    title: string
    status: PlanStatus
    version: number
    timeZone: string
    meetingAt: string | null
    mealAt: string | null
    meetingPlace: Place | null
    mealPlace: Place | null
    selectedOptionId: string | null
    travelDestinationId?: string | null
    outcome: 'completed' | 'cancelled' | null
}

export interface MyPlans {
    created: PlanSummary[]
    pending: PlanSummary[]
    joined: PlanSummary[]
    past: PlanSummary[]
}

export function isValidDisplayName(name: string) {
    return (
        name.length > 0 &&
        Array.from(name).length <= 64 &&
        !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff\u2028\u2029]/u.test(name)
    )
}

export interface Profile {
    id: string
    displayName: string
    avatarUrl?: string
}

export const avatarMaxBytes = 1024 * 1024
export const avatarMaxSide = 1024
export const planPhotoOriginalLifetimeMs = 72 * 60 * 60 * 1000
export const planPhotoMaxBytes = 32 * 1024 * 1024
export const planPhotoPreviewSide = 1536
export const planPhotoThumbnailSide = 256

export interface ProfileUpdate {
    displayName?: string
    avatar?: string
}

export interface MyProfile extends Profile {
    imageBaseUrl?: string
    avatarPath?: string
    preferredRouteMode: RouteMode
}

export interface PlanPhoto {
    thumbnailUrl: string
    previewDownloadUrl: string
    originalUrl?: string
    downloadUrl?: string
    id: string
    userId: string
    createdAt: string
    url: string
}

export interface PlanDetail extends PlanSummary {
    photos?: PlanPhoto[]
    ownerId: string
    response: 'accepted' | 'invited'
    options: {
        id: string
        proposedBy: string
        placeName: string
        address: string | null
        reference: Place['reference'] | null
        coordinates: Coordinates | null
        votes: number
        supported: boolean
    }[]
    members?: {
        userId: string
        displayName: string
        avatarUrl?: string
        response: 'invited' | 'accepted' | 'declined'
        inviterId: string | null
        inviteMethod: InviteMethod | null
    }[]
    history?: {
        version: number
        actorId: string
        kind: string
        createdAt: string
        payload: unknown
    }[]
}

export type PlanAction =
    | { kind: 'invite'; userId: string }
    | { kind: 'invite'; inviteeIds: string[] }
    | { kind: 'respond'; response: 'accepted' | 'declined' }
    | { kind: 'transition'; status: 'discussing' | 'completed' | 'cancelled' | 'archived' }
    | {
          kind: 'setSchedule'
          timeZone?: string
          mealAt?: string
          mealPlace?: Place
          optionId?: string
          meetingAt?: string | null
          meetingPlace?: Place | null
      }
    | { kind: 'propose'; places: Place[] }
    | { kind: 'vote'; optionId: string; support: boolean }
    | { kind: 'confirm'; optionId: string }
    | { kind: 'confirm'; mealPlace: Place }

export const notificationKeys = ['enabled', 'invitations', 'changes', 'reminders'] as const
export type NotificationKey = (typeof notificationKeys)[number]
export type NotificationSettings = Record<NotificationKey, boolean>

export type PushRegistration = {
    installationId: string
    endpoint: string
} & ({ provider: 'apns' | 'apns-sandbox'; startToken?: string } | { provider: 'fcm' | 'huawei' })
export type ActivitySubscription = { mode: 'scheduled' } | { mode: 'active'; token?: string }
