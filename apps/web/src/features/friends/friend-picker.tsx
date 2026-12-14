import { Button, Checkbox, EmptyState, Input, Label } from '@heroui/react'
import { UserPlus } from 'lucide-react'
import type { FriendPickerProps } from '@fan/core'
import { useFriendPicker } from '@fan/hooks'
import { Avatar, ModalBody, ModalFooter, ModalSheet } from '../../ui'
import styles from './friend-picker.module.css'

export function FriendPicker({ friends, selected, onConfirm }: FriendPickerProps) {
    const { open, ids, query, setQuery, results, openPicker, closePicker, toggleFriend } =
        useFriendPicker(friends, selected)

    if (!friends.length) {
        return <EmptyState className={styles.emptyNotice}>暂无可邀请的好友</EmptyState>
    }

    return (
        <>
            <Button variant="secondary" type="button" onPress={openPicker}>
                <UserPlus size={16} />
                邀请好友{selected?.length ? ` · 已选 ${selected.length} 人` : ''}
            </Button>

            <ModalSheet open={open} title="邀请好友" onClose={closePicker}>
                <ModalBody>
                    <div className={styles.picker}>
                        <Input
                            aria-label="搜索好友"
                            placeholder="按昵称搜索好友"
                            enterKeyHint="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                        />

                        <div className={styles.list}>
                            {results.map((friend) => (
                                <Checkbox
                                    key={friend.id}
                                    isSelected={ids.includes(friend.id)}
                                    onChange={(checked) => toggleFriend(friend.id, checked)}
                                >
                                    <Checkbox.Content className={styles.item}>
                                        <Avatar
                                            name={friend.displayName}
                                            avatarUrl={friend.avatarUrl}
                                            size="md"
                                        />
                                        <Label className={styles.itemLabel}>
                                            {friend.displayName}
                                        </Label>
                                        <Checkbox.Control>
                                            <Checkbox.Indicator />
                                        </Checkbox.Control>
                                    </Checkbox.Content>
                                </Checkbox>
                            ))}
                            {!results.length && (
                                <EmptyState className={styles.emptyNotice}>
                                    没有匹配的好友
                                </EmptyState>
                            )}
                        </div>
                    </div>
                </ModalBody>
                <ModalFooter>
                    <div className={styles.footer}>
                        <span className={styles.count}>已选 {ids.length} 人</span>
                        <div className={styles.footerActions}>
                            <Button variant="ghost" onPress={closePicker}>
                                取消
                            </Button>
                            <Button
                                isDisabled={!selected && !ids.length}
                                onPress={() => {
                                    closePicker()
                                    onConfirm(ids)
                                }}
                            >
                                {selected ? '确定' : '发送邀请'}
                            </Button>
                        </div>
                    </div>
                </ModalFooter>
            </ModalSheet>
        </>
    )
}
