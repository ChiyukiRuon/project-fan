import { useState } from 'react'
import { Button, Card, Typography } from '@heroui/react'
import { LogOut } from 'lucide-react'
import type { AccountViewProps } from '@fan/core'
import { Avatar, ModalBody, ModalFooter } from '../../ui'
import styles from './account-panel.module.css'

export function AccountPanel({ profile, onLogout }: AccountViewProps) {
    const [copiedId, setCopiedId] = useState(false)

    async function copyFriendId(target: Element) {
        if (!profile || copiedId) return
        try {
            await navigator.clipboard.writeText(profile.id)
        } catch {
            // React Aria restores text selection after the press handler returns.
            await Promise.resolve()
            const selection = window.getSelection()
            if (!selection || !target.isConnected) return
            selection.selectAllChildren(target)
            if (selection.toString() !== profile.id || !document.execCommand?.('copy')) return
            selection.removeAllRanges()
        }
        setCopiedId(true)
        setTimeout(() => setCopiedId(false), 1800)
    }

    return (
        <>
            <ModalBody>
                {profile && (
                    <Card
                        render={(props) => <section {...props} />}
                        variant="secondary"
                        className={styles.profileCard}
                    >
                        <Avatar
                            name={profile.displayName}
                            avatarUrl={profile.avatarUrl}
                            size="md"
                        />
                        <div className={styles.profileInfo}>
                            <Typography.Heading level={3} className={styles.displayName}>
                                {profile.displayName}
                            </Typography.Heading>
                            <Button
                                type="button"
                                variant="ghost"
                                className={styles.idButton}
                                aria-label={copiedId ? '已复制好友 ID' : '复制好友 ID'}
                                onPress={(event) => void copyFriendId(event.target)}
                            >
                                <span className={styles.idText}>
                                    {copiedId ? (
                                        '已复制'
                                    ) : (
                                        <>
                                            <span className={styles.idPrefix}>
                                                {profile.id.slice(0, -6)}
                                            </span>
                                            <span className={styles.idSuffix}>
                                                {profile.id.slice(-6)}
                                            </span>
                                        </>
                                    )}
                                </span>
                            </Button>
                        </div>
                    </Card>
                )}
            </ModalBody>
            <ModalFooter>
                <Button type="button" variant="ghost" onPress={onLogout}>
                    <LogOut size={16} />
                    退出饭计划
                </Button>
            </ModalFooter>
        </>
    )
}
