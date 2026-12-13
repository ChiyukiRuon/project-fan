import type { ReactNode } from 'react'
import {
    getAcceptedMemberCount,
    getInvitableFriends,
    MEMBER_RESPONSE_LABELS,
    type PlanMembersProps,
} from '@fan/core'
import { memberResponseTones } from '@fan/design-tokens'
import { Avatar, Disclosure } from '../../../ui'
import { FriendPicker } from '../../friends'
import styles from './plan-detail.module.css'

export interface WebPlanMembersProps extends PlanMembersProps {
    shareSlot?: ReactNode
}

export function PlanMembers({
    plan,
    can,
    friends,
    resolveName,
    onAct,
    shareSlot,
}: WebPlanMembersProps) {
    if (!plan.members) return null

    const acceptedCount = getAcceptedMemberCount(plan)
    const invitableFriends = getInvitableFriends(plan, friends)

    return (
        <Disclosure title="成员与邀请" badge={`${acceptedCount} 人参加`}>
            <div className={styles.memberList}>
                {plan.members.map((member) => {
                    const displayName = resolveName(member.userId)
                    const tone = memberResponseTones[member.response]
                    return (
                        <div className={styles.memberRow} key={member.userId}>
                            <Avatar name={displayName} size="sm" />
                            <span className={styles.memberName}>{displayName}</span>
                            <span
                                className={styles.memberBadge}
                                style={{ backgroundColor: tone.bg, color: tone.fg }}
                            >
                                {MEMBER_RESPONSE_LABELS[member.response]}
                            </span>
                        </div>
                    )
                })}
            </div>

            {can.invite && (
                <div className={styles.inviteBlock}>
                    <FriendPicker
                        key={plan.version}
                        friends={invitableFriends}
                        onConfirm={(inviteeIds) => onAct({ kind: 'invite', inviteeIds })}
                    />
                    {shareSlot}
                </div>
            )}
        </Disclosure>
    )
}
