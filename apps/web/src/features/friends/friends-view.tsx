import { useState } from 'react'
import { Button, Card } from '@heroui/react'
import { UserPlus, UsersRound } from 'lucide-react'
import type { Profile } from '@fan/contracts'
import type { FriendsViewProps } from '@fan/core'
import { Avatar, ConfirmDialog, EmptyState } from '../../ui'
import styles from './friends-view.module.css'

export function FriendsView({ friends, onRemove, onAddNew }: FriendsViewProps) {
    const [pendingRemove, setPendingRemove] = useState<Profile | null>(null)

    if (!friends.length) {
        return (
            <EmptyState
                icon={<UsersRound size={24} />}
                title="还没有添加好友"
                description="添加好友后，发起饭局时可以直接勾选邀请他们。"
                action={
                    <Button onPress={onAddNew}>
                        <UserPlus size={17} />
                        添加第一位好友
                    </Button>
                }
            />
        )
    }

    return (
        <>
            <section className={styles.grid} aria-label="好友列表">
                {friends.map((friend) => (
                    <Card
                        render={(props) => <article {...props} />}
                        className={styles.card}
                        key={friend.id}
                    >
                        <Avatar name={friend.displayName} avatarUrl={friend.avatarUrl} size="md" />
                        <div className={styles.meta}>
                            <strong className={styles.name}>{friend.displayName}</strong>
                            <span className={styles.id}>{friend.id.slice(0, 8)}</span>
                        </div>
                        <Button size="sm" variant="ghost" onPress={() => setPendingRemove(friend)}>
                            移除
                        </Button>
                    </Card>
                ))}
            </section>

            <ConfirmDialog
                request={
                    pendingRemove
                        ? {
                              title: '移除好友',
                              description: `确定将「${pendingRemove.displayName}」从好友列表中移除？已发出的饭局邀请不受影响。`,
                              confirmLabel: '移除',
                              tone: 'danger',
                          }
                        : null
                }
                onCancel={() => setPendingRemove(null)}
                onConfirm={() => {
                    if (pendingRemove) onRemove(pendingRemove)
                    setPendingRemove(null)
                }}
            />
        </>
    )
}
