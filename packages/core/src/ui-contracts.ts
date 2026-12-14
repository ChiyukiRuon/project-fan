import type {
    CreatePlan,
    InviteLink,
    InvitePreview,
    Place,
    PlanAction,
    PlanDetail,
    PlanStatus,
    PlanSummary,
    Profile,
} from '@fan/contracts'
import type { Permissions, PlanGroups, PlanSection } from './plans.ts'

/**
 * Platform-agnostic component prop contracts shared between Web and React Native.
 * Each platform implements its own view layer adhering to these interfaces.
 */

export interface AvatarProps {
    name: string
    avatarUrl?: string | null
    size?: 'sm' | 'md' | 'lg'
}

export interface StatusBadgeProps {
    status: PlanStatus
}

export interface PlanCardProps {
    plan: PlanSummary
    role: string
    onOpen: (id: string) => void
}

export interface UpcomingBannerProps {
    next?: PlanSummary
    onPress: () => void
}

export interface PlanListProps {
    groups: PlanGroups
    section: PlanSection
    onOpen: (id: string) => void
    onCreateNew?: () => void
}

export interface PlanScheduleSummaryProps {
    plan: InvitePreview | PlanSummary
}

export interface PlanActionsProps {
    can: Permissions
    onAct: (action: PlanAction) => void
}

export interface PlanHistoryProps {
    plan: PlanDetail
    resolveName: (userId: string) => string
}

export interface PlanMembersProps {
    plan: PlanDetail
    can: Permissions
    friends: readonly Profile[]
    resolveName: (userId: string) => string
    onAct: (action: PlanAction) => void
}

export interface PlaceVotingProps {
    plan: PlanDetail
    can: Permissions
    onAct: (action: PlanAction) => Promise<boolean> | void
}

export interface FriendPickerProps {
    friends: readonly Profile[]
    selected?: readonly string[]
    onConfirm: (ids: string[]) => void
}

export interface FriendsViewProps {
    friends: readonly Profile[]
    onRemove: (friend: Profile) => void
    onAddNew: () => void
}

export interface ShareLinkViewProps {
    link?: InviteLink
    copied: boolean
    allowReset: boolean
    canCopy: boolean
    onGenerate: () => void
    onCopy: () => void
    onReset: () => void
}

export interface InvitationPreviewViewProps {
    preview: InvitePreview
    isAuthenticated: boolean
    onJoin: () => void
    onRequireAuth: () => void
}

export interface AccountViewProps {
    profile?: Profile
    token: string
    isDemo: boolean
    demoToken: string
    onChangeAccount: (token: string) => void
    onLogin?: () => void
    onLogout?: () => void
}

export interface NewPlanFormProps {
    friends: readonly Profile[]
    onSubmit: (input: CreatePlan) => void
}

export interface ConfirmRequest {
    title: string
    description: string
    confirmLabel: string
    tone?: 'primary' | 'danger'
}
