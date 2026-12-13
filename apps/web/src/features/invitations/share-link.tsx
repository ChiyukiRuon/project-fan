import { useState } from 'react'
import { Button } from '@heroui/react'
import { Check, Copy, Link2, RotateCcw } from 'lucide-react'
import type { Client } from '@fan/client'
import { useShareLink } from '@fan/hooks'
import { ConfirmDialog } from '../../ui'
import styles from './share-link.module.css'

export interface ShareLinkProps {
    planId: string
    api: Pick<Client, 'share' | 'reset'>
    run: (task: () => Promise<void>) => void
    allowReset: boolean
}

export function ShareLink({ planId, api, run, allowReset }: ShareLinkProps) {
    const { link, copied, generate, copy, reset } = useShareLink(planId, api, run)
    const [confirmReset, setConfirmReset] = useState(false)

    const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard)

    return (
        <div className={styles.root}>
            <Button variant="secondary" onPress={generate}>
                <Link2 size={16} />
                分享链接与二维码
            </Button>

            {link && (
                <div className={styles.card}>
                    <img className={styles.qr} src={link.qrCode} alt="饭局邀请二维码" />
                    <a className={styles.url} href={link.url}>
                        {link.url}
                    </a>
                    <div className={styles.actions}>
                        {canCopy && (
                            <Button
                                size="sm"
                                variant="secondary"
                                onPress={() =>
                                    copy((text) => navigator.clipboard.writeText(text))
                                }
                            >
                                {copied ? <Check size={15} /> : <Copy size={15} />}
                                {copied ? '已复制' : '复制链接'}
                            </Button>
                        )}
                        {allowReset && (
                            <Button
                                size="sm"
                                variant="ghost"
                                onPress={() => setConfirmReset(true)}
                            >
                                <RotateCcw size={15} />
                                重置邀请链接
                            </Button>
                        )}
                    </div>
                </div>
            )}

            <ConfirmDialog
                request={
                    confirmReset
                        ? {
                              title: '重置邀请链接',
                              description: '重置后，所有旧的分享链接和二维码都会立即失效。已加入的成员不受影响。',
                              confirmLabel: '确认重置',
                              tone: 'danger',
                          }
                        : null
                }
                onCancel={() => setConfirmReset(false)}
                onConfirm={() => {
                    setConfirmReset(false)
                    reset()
                }}
            />
        </div>
    )
}
