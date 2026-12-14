import { useState } from 'react'
import { Button, Card, Chip, Typography } from '@heroui/react'
import { Route, Users } from 'lucide-react'
import type { Client } from '@fan/client'
import type { PlanDetail, Profile, TravelRequest, TravelTime } from '@fan/contracts'
import { formatTravelDuration, getAcceptedMemberCount, MEMBER_RESPONSE_LABELS } from '@fan/core'
import { memberResponseTones } from '@fan/design-tokens'
import { useTravelTimes } from '@fan/hooks'
import { Avatar, ErrorBanner } from '../../../ui'
import { travelModes } from '../components/travel-modes'
import { TravelEditor } from './plan-travel-times'
import styles from './plan-members.module.css'

const RESPONSE_ORDER: Record<'accepted' | 'invited' | 'declined', number> = {
    accepted: 0,
    invited: 1,
    declined: 2,
}

export interface WebPlanMembersProps {
    plan: PlanDetail
    me: Profile
    friends: readonly Profile[]
    api: Client
    resolveName: (userId: string) => string
}

interface MembersCardProps extends WebPlanMembersProps {
    canTravel: boolean
    times: readonly TravelTime[]
    saving: boolean
    syncError: string
    update?: (input: TravelRequest | null) => Promise<void>
}

function formatUpdatedAt(iso: string) {
    return new Date(iso).toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    })
}

function MembersCard({
    plan,
    me,
    friends,
    api,
    resolveName,
    canTravel,
    times,
    saving,
    syncError,
    update,
}: MembersCardProps) {
    const [travelOpen, setTravelOpen] = useState(false)

    if (!plan.members) return null

    const acceptedCount = getAcceptedMemberCount(plan)
    const travelByUser = new Map(times.map((item) => [item.userId, item]))
    const mine = travelByUser.get(me.id)

    const sortedMembers = [...plan.members].sort((a, b) => {
        if (a.userId === me.id) return -1
        if (b.userId === me.id) return 1
        return RESPONSE_ORDER[a.response] - RESPONSE_ORDER[b.response]
    })
    const memberIds = new Set(plan.members.map((m) => m.userId))
    const extraTimes = times.filter((item) => !memberIds.has(item.userId))

    function getMemberDisplayName(userId: string, fallbackName?: string) {
        if (userId === me.id) return '我'
        const friend = friends.find((f) => f.id === userId)
        if (friend) return friend.displayName
        return fallbackName ?? resolveName(userId)
    }

    return (
        <Card
            render={(props) => <section {...props} />}
            variant="secondary"
            className={styles.card}
            aria-label="参加成员与行程时间"
        >
            <div className={styles.header}>
                <div className={styles.titleGroup}>
                    <Users size={17} className={styles.titleIcon} aria-hidden="true" />
                    <Typography.Heading level={4} className={styles.title}>
                        参加成员
                    </Typography.Heading>
                    <Chip size="sm" className={styles.countBadge}>
                        {acceptedCount}
                    </Chip>
                </div>
                {canTravel && (
                    <Button size="sm" variant="secondary" onPress={() => setTravelOpen(true)}>
                        <Route size={15} />
                        {mine ? '更新行程' : '计算行程'}
                    </Button>
                )}
            </div>

            {syncError && (
                <div className={styles.errorWrap}>
                    <ErrorBanner message={syncError} />
                </div>
            )}

            <div className={styles.list}>
                {sortedMembers.map((member) => {
                    const travel =
                        member.response === 'accepted' ? travelByUser.get(member.userId) : undefined
                    const displayName = getMemberDisplayName(member.userId, travel?.displayName)
                    const tone = memberResponseTones[member.response]

                    return (
                        <div className={styles.row} key={member.userId}>
                            <Avatar
                                name={displayName}
                                avatarUrl={
                                    member.avatarUrl ??
                                    friends.find((f) => f.id === member.userId)?.avatarUrl
                                }
                                size="sm"
                            />
                            <div className={styles.person}>
                                <span className={styles.name}>{displayName}</span>
                                {travel && (
                                    <time className={styles.updatedAt} dateTime={travel.updatedAt}>
                                        {formatUpdatedAt(travel.updatedAt)} 更新
                                    </time>
                                )}
                            </div>
                            {travel ? (
                                (() => {
                                    const { label, Icon } = travelModes[travel.mode]
                                    return (
                                        <div className={styles.travelInfo}>
                                            <span className={styles.mode}>
                                                <Icon size={14} aria-hidden="true" />
                                                {label}
                                            </span>
                                            <strong className={styles.duration}>
                                                {formatTravelDuration(travel.durationSeconds)}
                                            </strong>
                                        </div>
                                    )
                                })()
                            ) : (
                                <Chip
                                    size="sm"
                                    className={styles.memberBadge}
                                    style={{ backgroundColor: tone.bg, color: tone.fg }}
                                >
                                    {MEMBER_RESPONSE_LABELS[member.response]}
                                </Chip>
                            )}
                        </div>
                    )
                })}

                {extraTimes.map((travel) => {
                    const displayName = getMemberDisplayName(travel.userId, travel.displayName)
                    const { label, Icon } = travelModes[travel.mode]
                    return (
                        <div className={styles.row} key={travel.userId}>
                            <Avatar name={displayName} avatarUrl={travel.avatarUrl} size="sm" />
                            <div className={styles.person}>
                                <span className={styles.name}>{displayName}</span>
                                <time className={styles.updatedAt} dateTime={travel.updatedAt}>
                                    {formatUpdatedAt(travel.updatedAt)} 更新
                                </time>
                            </div>
                            <div className={styles.travelInfo}>
                                <span className={styles.mode}>
                                    <Icon size={14} aria-hidden="true" />
                                    {label}
                                </span>
                                <strong className={styles.duration}>
                                    {formatTravelDuration(travel.durationSeconds)}
                                </strong>
                            </div>
                        </div>
                    )
                })}
            </div>

            {canTravel && plan.mealPlace && update && (
                <TravelEditor
                    open={travelOpen}
                    api={api}
                    destination={plan.mealPlace}
                    existing={mine}
                    saving={saving}
                    update={update}
                    onClose={() => setTravelOpen(false)}
                />
            )}
        </Card>
    )
}

function PlanMembersWithTravel(props: WebPlanMembersProps & { optionId: string }) {
    const { api, plan, optionId } = props
    const { times, saving, syncError, update } = useTravelTimes(api, plan.id, optionId)
    return (
        <MembersCard
            {...props}
            canTravel
            times={times}
            saving={saving}
            syncError={syncError}
            update={update}
        />
    )
}

export function PlanMembers(props: WebPlanMembersProps) {
    const { plan } = props
    if (!plan.members) return null

    const canTravel = Boolean(
        plan.mealPlace && plan.selectedOptionId && plan.response === 'accepted' && !plan.outcome,
    )

    if (canTravel && plan.selectedOptionId) {
        return (
            <PlanMembersWithTravel
                key={plan.selectedOptionId}
                {...props}
                optionId={plan.selectedOptionId}
            />
        )
    }

    return <MembersCard {...props} canTravel={false} times={[]} saving={false} syncError="" />
}
