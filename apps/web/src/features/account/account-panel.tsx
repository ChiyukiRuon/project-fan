import { useState } from 'react'
import { Button, Card, Link, Spinner, Typography } from '@heroui/react'
import { LogOut, Pencil } from 'lucide-react'
import type { AccountViewProps } from '@fan/core'
import type { WorkspaceState } from '@fan/hooks'
import { Avatar, ModalBody, ModalFooter, useDelayedFlag } from '../../ui'
import { TravelModePicker } from '../plans/components/travel-mode-picker'
import { McpSettingsCard, type McpSettingsProps } from './mcp-settings-card'
import { ProfileEditor } from './profile-editor'
import styles from './account-panel.module.css'

type AccountPanelProps = AccountViewProps &
    McpSettingsProps &
    Pick<WorkspaceState, 'routePreference' | 'saveProfile'>

export function AccountPanel({
    profile,
    routePreference,
    saveProfile,
    onLogout,
    api,
    onSessionExpired,
}: AccountPanelProps) {
    const [editing, setEditing] = useState(false)
    const [copiedId, setCopiedId] = useState(false)
    const showSaving = useDelayedFlag(routePreference.saving)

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
                            size="lg"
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
                        <Button
                            isIconOnly
                            variant="ghost"
                            aria-label="编辑个人信息"
                            className={styles.editButton}
                            onPress={() => setEditing(true)}
                        >
                            <Pencil size={18} />
                        </Button>
                    </Card>
                )}
                {profile && (
                    <Card variant="secondary" className={styles.preferenceCard}>
                        <Typography.Heading level={3} className={styles.preferenceTitle}>
                            偏好交通方式
                            {showSaving && <Spinner size="sm" aria-label="正在保存交通方式" />}
                        </Typography.Heading>
                        <TravelModePicker
                            label="偏好交通方式"
                            value={profile.preferredRouteMode}
                            disabled={showSaving}
                            onChange={routePreference.save}
                        />
                        {routePreference.error && (
                            <Typography.Paragraph role="alert" className={styles.preferenceError}>
                                {routePreference.error}
                            </Typography.Paragraph>
                        )}
                    </Card>
                )}
                {profile && <McpSettingsCard api={api} onSessionExpired={onSessionExpired} />}
            </ModalBody>
            <ModalFooter>
                <Link href="/privacy" target="_blank" rel="noopener noreferrer">
                    隐私政策
                </Link>
                <Button type="button" variant="ghost" onPress={onLogout}>
                    <LogOut size={16} />
                    退出饭计划
                </Button>
            </ModalFooter>
            {editing && profile && (
                <ProfileEditor
                    profile={profile}
                    saveProfile={saveProfile}
                    close={() => setEditing(false)}
                />
            )}
        </>
    )
}
