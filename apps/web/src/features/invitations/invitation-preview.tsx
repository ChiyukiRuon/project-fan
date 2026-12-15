import { Button, Link, Typography } from '@heroui/react'
import { Users } from 'lucide-react'
import type { InvitationPreviewViewProps } from '@fan/core'
import { ModalBody, ModalFooter } from '../../ui'
import { PlanScheduleSummary } from '../plans/components/plan-schedule-summary'
import { StatusBadge } from '../plans/components/status-badge'
import styles from './invitation-preview.module.css'

export function InvitationPreview({
    preview,
    isAuthenticated,
    onJoin,
    onRequireAuth,
}: InvitationPreviewViewProps) {
    return (
        <>
            <ModalBody>
                <div className={styles.root}>
                    <div className={styles.head}>
                        <Typography.Heading level={3} className={styles.title}>
                            {preview.title}
                        </Typography.Heading>
                        <StatusBadge status={preview.status} />
                    </div>

                    <div className={styles.participants}>
                        <Users size={15} aria-hidden="true" />
                        <span>{preview.participantCount} 人已加入</span>
                    </div>

                    <PlanScheduleSummary plan={preview} />
                </div>
            </ModalBody>
            <ModalFooter>
                {/Android|iPhone|iPad/i.test(navigator.userAgent) &&
                    location.pathname === '/invite' && (
                        <Link href={'top.chiyukiruon.fan://invite' + location.hash}>
                            在 App 打开
                        </Link>
                    )}
                <Button onPress={isAuthenticated ? onJoin : onRequireAuth}>
                    {isAuthenticated ? '加入饭局' : '登录后加入'}
                </Button>
            </ModalFooter>
        </>
    )
}
