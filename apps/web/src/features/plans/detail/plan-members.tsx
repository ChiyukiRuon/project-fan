import { useState } from 'react'
import { Badge, Button, Card, Chip, Typography } from '@heroui/react'
import { Plus, RefreshCw, Spline, Users } from 'lucide-react'
import type { Client } from '@fan/client'
import type { MyProfile, PlanDetail, Profile, TravelRequest, TravelTime } from '@fan/contracts'
import {
    formatTravelDuration,
    getAcceptedMemberCount,
    getErrorText,
    MEMBER_RESPONSE_LABELS,
} from '@fan/core'
import { memberResponseTones } from '@fan/design-tokens'
import { useTravelTimes } from '@fan/hooks'
import { Avatar, ConfirmDialog, ErrorBanner } from '../../../ui'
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
    me: MyProfile
    friends: readonly Profile[]
    api: Client
    onAddFriend: (userId: string) => Promise<void>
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
    onAddFriend,
    canTravel,
    times,
    saving,
    syncError,
    update,
}: MembersCardProps) {
    const [travelOpen, setTravelOpen] = useState(false)
    const [pendingFriend, setPendingFriend] = useState<Profile>()
    const [adding, setAdding] = useState(false)
    const [addError, setAddError] = useState('')

    if (!plan.members) return null

    const pendingCount = plan.members.filter((member) => member.response === 'invited').length
    const travelByUser = new Map(times.map((item) => [item.userId, item]))
    const mine = travelByUser.get(me.id)

    const friendsById = new Map(friends.map((friend) => [friend.id, friend]))
    const memberIds = new Set(plan.members.map((member) => member.userId))
    // Travel times can include people who joined after the detail was opened.
    const extraMembers = times
        .filter((item) => !memberIds.has(item.userId))
        .map(({ userId, displayName, avatarUrl }) => ({
            userId,
            displayName,
            avatarUrl,
            response: 'accepted' as const,
        }))
    const acceptedCount = getAcceptedMemberCount(plan) + extraMembers.length
    const sortedMembers = [...plan.members, ...extraMembers].sort((a, b) => {
        if (a.userId === me.id) return -1
        if (b.userId === me.id) return 1
        return RESPONSE_ORDER[a.response] - RESPONSE_ORDER[b.response]
    })

    async function confirmAddFriend() {
        if (!pendingFriend || adding) return
        setAdding(true)
        setAddError('')
        try {
            await onAddFriend(pendingFriend.id)
            setPendingFriend(undefined)
        } catch (error) {
            setAddError(getErrorText(error))
        } finally {
            setAdding(false)
        }
    }

    return (
        <Card
            render={(props) => <section {...props} />}
            variant="secondary"
            className={styles.card}
            aria-label="参加成员与行程时间"
        >
            <div className={styles.header}>
                <Users size={17} className={styles.titleIcon} aria-hidden="true" />
                <Typography.Heading level={4} className={styles.title}>
                    参加成员
                </Typography.Heading>
                <Chip
                    size="sm"
                    className={styles.countBadge}
                    aria-label={
                        pendingCount > 0
                            ? `已加入 ${acceptedCount} 人，待回应 ${pendingCount} 人`
                            : `已加入 ${acceptedCount} 人`
                    }
                >
                    {pendingCount > 0
                        ? `${acceptedCount}/${acceptedCount + pendingCount}`
                        : acceptedCount}
                </Chip>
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
                    const mode = travel && travelModes[travel.mode]
                    const friend = friendsById.get(member.userId)
                    const isMe = member.userId === me.id
                    const canEditTravel = canTravel && isMe
                    const canAdd = !isMe && !friend
                    const displayName = isMe
                        ? '我'
                        : (friend?.displayName ?? travel?.displayName ?? member.displayName)
                    const tone = memberResponseTones[member.response]
                    const avatar = (
                        <Avatar
                            name={displayName}
                            avatarUrl={member.avatarUrl ?? travel?.avatarUrl ?? friend?.avatarUrl}
                            size="md"
                        />
                    )
                    const identity = (
                        <>
                            {canAdd ? (
                                <Badge.Anchor>
                                    {avatar}
                                    <Badge
                                        color="accent"
                                        placement="bottom-right"
                                        size="sm"
                                        className={styles.addBadge}
                                        aria-hidden="true"
                                    >
                                        <Plus size={10} strokeWidth={3} aria-hidden="true" />
                                    </Badge>
                                </Badge.Anchor>
                            ) : (
                                avatar
                            )}
                            <span className={styles.person}>
                                <span className={styles.name}>{displayName}</span>
                                {travel && (
                                    <time className={styles.updatedAt} dateTime={travel.updatedAt}>
                                        {formatUpdatedAt(travel.updatedAt)} 更新
                                    </time>
                                )}
                            </span>
                        </>
                    )

                    return (
                        <div
                            className={styles.row}
                            key={member.userId}
                            data-response={member.response}
                        >
                            {canAdd ? (
                                <Button
                                    className={styles.identity}
                                    variant="ghost"
                                    aria-label={`添加「${displayName}」为好友`}
                                    onPress={() => {
                                        setAddError('')
                                        setPendingFriend({ id: member.userId, displayName })
                                    }}
                                >
                                    {identity}
                                </Button>
                            ) : (
                                <span className={styles.identity}>{identity}</span>
                            )}
                            {travel && mode && (
                                <div className={styles.travelInfo}>
                                    <span className={styles.mode}>
                                        <mode.Icon size={14} aria-hidden="true" />
                                        {mode.label}
                                    </span>
                                    <strong className={styles.duration}>
                                        {formatTravelDuration(travel.durationSeconds)}
                                    </strong>
                                </div>
                            )}
                            {canEditTravel && (
                                <Button
                                    size="sm"
                                    variant={travel ? 'ghost' : 'secondary'}
                                    isIconOnly={!!travel}
                                    aria-label={travel ? '刷新行程' : '计算行程时间'}
                                    onPress={() => setTravelOpen(true)}
                                >
                                    {travel ? (
                                        <RefreshCw size={16} aria-hidden="true" />
                                    ) : (
                                        <>
                                            <Spline size={15} aria-hidden="true" />
                                            行程时间
                                        </>
                                    )}
                                </Button>
                            )}
                            {!travel && !canEditTravel && (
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
            </div>

            <ConfirmDialog
                request={
                    pendingFriend
                        ? {
                              title: '添加好友',
                              description: `确定将「${pendingFriend.displayName}」添加到好友列表？`,
                              confirmLabel: '确认添加',
                          }
                        : null
                }
                busy={adding}
                error={addError}
                onCancel={() => setPendingFriend(undefined)}
                onConfirm={confirmAddFriend}
            />

            {canTravel && plan.mealPlace && update && (
                <TravelEditor
                    open={travelOpen}
                    api={api}
                    destination={plan.mealPlace}
                    preferredMode={me.preferredRouteMode}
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
