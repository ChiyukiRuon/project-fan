import { useState } from 'react'
import { Button, Card, Chip, Form, Typography } from '@heroui/react'
import { Check, Copy, LogOut, Sparkles, UserRoundCheck } from 'lucide-react'
import type { AccountViewProps } from '@fan/core'
import { Avatar, ModalBody, ModalFooter } from '../../ui'
import { TokenField } from './token-field'
import styles from './account-panel.module.css'

export function AccountPanel({
    profile,
    token,
    isDemo,
    demoToken,
    onChangeAccount,
    onLogout,
}: AccountViewProps) {
    const [loginToken, setLoginToken] = useState('')
    const [copiedId, setCopiedId] = useState(false)

    const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard)

    async function copyFriendId() {
        if (!profile || !canCopy) return
        try {
            await navigator.clipboard.writeText(profile.id)
            setCopiedId(true)
            setTimeout(() => setCopiedId(false), 1800)
        } catch {
            // Clipboard permission may be unavailable in non-secure contexts
        }
    }

    return (
        <Form
            className={styles.form}
            onSubmit={(event) => {
                event.preventDefault()
                const next = loginToken.trim()
                if (next) onChangeAccount(next)
            }}
        >
            <ModalBody>
                <div className={styles.root}>
                    {profile && (
                        <Card
                            render={(props) => <section {...props} />}
                            variant="secondary"
                            className={styles.profileCard}
                        >
                            <div className={styles.profileHead}>
                                <Avatar
                                    name={profile.displayName}
                                    avatarUrl={profile.avatarUrl}
                                    size="lg"
                                />
                                <div className={styles.profileInfo}>
                                    <div className={styles.nameRow}>
                                        <Typography.Heading
                                            level={3}
                                            className={styles.displayName}
                                        >
                                            {profile.displayName}
                                        </Typography.Heading>
                                        {isDemo && (
                                            <Chip size="sm" className={styles.demoTag}>
                                                演示账号
                                            </Chip>
                                        )}
                                    </div>
                                    <span className={styles.idLabel}>我的好友 ID</span>
                                </div>
                            </div>
                            <div className={styles.idBox}>
                                <Typography.Code className={styles.idCode}>
                                    {profile.id}
                                </Typography.Code>
                                {canCopy && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        aria-label="复制好友 ID"
                                        onPress={() => void copyFriendId()}
                                    >
                                        {copiedId ? <Check size={15} /> : <Copy size={15} />}
                                        {copiedId ? '已复制' : '复制'}
                                    </Button>
                                )}
                            </div>
                        </Card>
                    )}

                    {demoToken && <TokenField value={loginToken} onChange={setLoginToken} />}
                </div>
            </ModalBody>
            <ModalFooter>
                {(token || onLogout) && (
                    <Button
                        type="button"
                        variant="ghost"
                        onPress={onLogout ?? (() => onChangeAccount(''))}
                    >
                        <LogOut size={16} />
                        {onLogout ? '退出饭计划' : '退出登录'}
                    </Button>
                )}
                {demoToken && token !== demoToken && (
                    <Button
                        type="button"
                        variant="secondary"
                        onPress={() => onChangeAccount(demoToken)}
                    >
                        <Sparkles size={16} />
                        使用演示账号
                    </Button>
                )}
                {isDemo && token !== 'demo6' && (
                    <Button
                        type="button"
                        variant="secondary"
                        onPress={() => onChangeAccount('demo6')}
                    >
                        <UserRoundCheck size={16} />
                        切换到演示好友「柚子」
                    </Button>
                )}
                {demoToken && (
                    <Button
                        type="submit"
                        isDisabled={!loginToken.trim() || loginToken.trim() === token}
                    >
                        登录
                    </Button>
                )}
            </ModalFooter>
        </Form>
    )
}
