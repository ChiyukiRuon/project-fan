import { useState } from 'react'
import { Button } from '@heroui/react'
import { Check, Copy, LogOut, Sparkles, UserRoundCheck } from 'lucide-react'
import type { AccountViewProps } from '@fan/core'
import { Avatar, ModalBody, ModalFooter, TextField } from '../../ui'
import styles from './account-panel.module.css'

export function AccountPanel({
    profile,
    token,
    isDemo,
    demoToken,
    onChangeAccount,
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
        <form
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
                        <section className={styles.profileCard}>
                            <div className={styles.profileHead}>
                                <Avatar
                                    name={profile.displayName}
                                    avatarUrl={profile.avatarUrl}
                                    size="lg"
                                />
                                <div className={styles.profileInfo}>
                                    <div className={styles.nameRow}>
                                        <h3 className={styles.displayName}>
                                            {profile.displayName}
                                        </h3>
                                        {isDemo && <span className={styles.demoTag}>演示账号</span>}
                                    </div>
                                    <span className={styles.idLabel}>我的好友 ID</span>
                                </div>
                            </div>
                            <div className={styles.idBox}>
                                <code className={styles.idCode}>{profile.id}</code>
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
                        </section>
                    )}

                    <TextField
                        label="开发会话令牌"
                        type="password"
                        autoCapitalize="none"
                        autoCorrect="off"
                        placeholder="粘贴 pnpm seed 输出的 token"
                        required
                        value={loginToken}
                        onChange={(event) => setLoginToken(event.target.value)}
                    />
                </div>
            </ModalBody>
            <ModalFooter>
                {token && (
                    <Button type="button" variant="ghost" onPress={() => onChangeAccount('')}>
                        <LogOut size={16} />
                        退出登录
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
                <Button
                    type="submit"
                    isDisabled={!loginToken.trim() || loginToken.trim() === token}
                >
                    登录
                </Button>
            </ModalFooter>
        </form>
    )
}
