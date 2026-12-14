import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
    Button,
    Card,
    Checkbox,
    EmptyState,
    Input,
    Label,
    Link,
    Spinner,
    Tabs,
    Typography,
} from '@heroui/react'
import { Check, Copy, Link2, QrCode, RotateCcw, Users } from 'lucide-react'
import type { Client } from '@fan/client'
import type { InviteLink, PlanDetail, Profile } from '@fan/contracts'
import { filterFriends, getErrorText, getInvitableFriends } from '@fan/core'
import { Avatar, ConfirmDialog, ErrorBanner, ModalBody, ModalFooter, ModalSheet } from '../../../ui'
import styles from './plan-modals.module.css'

export interface PlanInviteModalProps {
    open: boolean
    plan: PlanDetail
    friends: readonly Profile[]
    allowReset: boolean
    api: Pick<Client, 'share' | 'reset'>
    onInviteFriends: (inviteeIds: string[]) => Promise<boolean> | void
    onClose: () => void
}

type InviteTab = 'friends' | 'share'

function PlanInviteContent({
    plan,
    friends,
    allowReset,
    api,
    onInviteFriends,
    onClose,
}: Omit<PlanInviteModalProps, 'open'>) {
    const invitableFriends = useMemo(() => getInvitableFriends(plan, friends), [plan, friends])
    const [tab, setTab] = useState<InviteTab>(invitableFriends.length > 0 ? 'friends' : 'share')

    // In-app friend selection state
    const [query, setQuery] = useState('')
    const [selectedIds, setSelectedIds] = useState<string[]>([])
    const [submitting, setSubmitting] = useState(false)
    const results = useMemo(() => filterFriends(invitableFriends, query), [invitableFriends, query])

    // QR & share link state
    const [link, setLink] = useState<InviteLink>()
    const [shareLoading, setShareLoading] = useState(false)
    const [shareError, setShareError] = useState('')
    const [copied, setCopied] = useState(false)
    const [confirmReset, setConfirmReset] = useState(false)
    const [resetDone, setResetDone] = useState(false)
    const mountedRef = useRef(true)

    useEffect(() => {
        mountedRef.current = true
        return () => {
            mountedRef.current = false
        }
    }, [])

    const fetchShareLink = useCallback(async () => {
        setShareLoading(true)
        setShareError('')
        try {
            const result = await api.share(plan.id)
            if (!mountedRef.current) return
            setLink(result)
            setCopied(false)
            setResetDone(false)
        } catch (err) {
            if (!mountedRef.current) return
            setShareError(getErrorText(err))
        } finally {
            if (mountedRef.current) setShareLoading(false)
        }
    }, [api, plan.id])

    useEffect(() => {
        if (tab === 'share' && !link && !shareLoading && !shareError && !resetDone) {
            void fetchShareLink()
        }
    }, [tab, link, shareLoading, shareError, resetDone, fetchShareLink])

    function toggleFriend(friendId: string, checked: boolean) {
        setSelectedIds((prev) =>
            checked
                ? prev.includes(friendId)
                    ? prev
                    : [...prev, friendId]
                : prev.filter((id) => id !== friendId),
        )
    }

    async function handleInviteSubmit() {
        if (!selectedIds.length) return
        setSubmitting(true)
        try {
            const ok = await onInviteFriends(selectedIds)
            if (ok !== false) onClose()
        } finally {
            if (mountedRef.current) setSubmitting(false)
        }
    }

    async function handleCopy() {
        if (!link || typeof navigator === 'undefined' || !navigator.clipboard) return
        setShareError('')
        try {
            await navigator.clipboard.writeText(link.url)
            if (mountedRef.current) setCopied(true)
        } catch (err) {
            if (mountedRef.current) setShareError(getErrorText(err))
        }
    }

    async function handleReset() {
        setConfirmReset(false)
        setShareLoading(true)
        setShareError('')
        try {
            await api.reset(plan.id)
            if (!mountedRef.current) return
            setLink(undefined)
            setCopied(false)
            setResetDone(true)
        } catch (err) {
            if (!mountedRef.current) return
            setShareError(getErrorText(err))
        } finally {
            if (mountedRef.current) setShareLoading(false)
        }
    }

    const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard)

    return (
        <>
            <ModalBody>
                <Tabs
                    selectedKey={tab}
                    onSelectionChange={(key) => {
                        if (key === 'friends' || key === 'share') setTab(key)
                    }}
                >
                    <Tabs.List aria-label="邀请方式" className={styles.tabs}>
                        <Tabs.Tab id="friends" className={styles.tab}>
                            <Users size={15} aria-hidden="true" />
                            应用内好友
                            <Tabs.Indicator />
                        </Tabs.Tab>
                        <Tabs.Tab id="share" className={styles.tab}>
                            <QrCode size={15} aria-hidden="true" />
                            二维码与链接
                            <Tabs.Indicator />
                        </Tabs.Tab>
                    </Tabs.List>
                    <Tabs.Panel id="friends" className={styles.panel}>
                        {invitableFriends.length === 0 ? (
                            <EmptyState className={styles.emptyBox}>
                                <Typography.Paragraph align="center" className={styles.emptyText}>
                                    暂无可邀请的应用内好友
                                </Typography.Paragraph>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onPress={() => setTab('share')}
                                >
                                    <QrCode size={15} />
                                    使用二维码或链接邀请
                                </Button>
                            </EmptyState>
                        ) : (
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
                                            isSelected={selectedIds.includes(friend.id)}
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
                                        <EmptyState
                                            className={styles.emptyText}
                                            style={{ padding: '18px 12px', textAlign: 'center' }}
                                        >
                                            没有匹配的好友
                                        </EmptyState>
                                    )}
                                </div>
                            </div>
                        )}
                    </Tabs.Panel>
                    <Tabs.Panel id="share" className={styles.sharePanel}>
                        <ErrorBanner message={shareError} />

                        {shareLoading ? (
                            <div className={styles.shareLoading}>
                                <Spinner aria-label="正在生成分享链接" />
                                <span>正在生成分享链接与二维码…</span>
                            </div>
                        ) : link ? (
                            <Card variant="secondary" className={styles.shareCard}>
                                <img className={styles.qr} src={link.qrCode} alt="饭局邀请二维码" />
                                <Link className={styles.url} href={link.url}>
                                    {link.url}
                                </Link>
                                <Typography.Paragraph align="center" className={styles.shareHint}>
                                    扫码或打开链接即可预览并加入这场饭局
                                </Typography.Paragraph>
                                <div className={styles.shareActions}>
                                    {allowReset && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            onPress={() => setConfirmReset(true)}
                                        >
                                            <RotateCcw size={15} />
                                            重置链接
                                        </Button>
                                    )}
                                    {canCopy && (
                                        <Button size="sm" onPress={() => void handleCopy()}>
                                            {copied ? <Check size={15} /> : <Copy size={15} />}
                                            {copied ? '已复制链接' : '复制分享链接'}
                                        </Button>
                                    )}
                                </div>
                            </Card>
                        ) : (
                            <EmptyState className={styles.emptyBox}>
                                <Typography.Paragraph align="center" className={styles.emptyText}>
                                    {resetDone
                                        ? '原邀请链接已失效，可重新生成新链接'
                                        : '点击生成饭局分享链接与二维码'}
                                </Typography.Paragraph>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onPress={() => void fetchShareLink()}
                                >
                                    <Link2 size={15} />
                                    {resetDone ? '生成新链接' : '生成分享链接'}
                                </Button>
                            </EmptyState>
                        )}
                        <ConfirmDialog
                            request={
                                confirmReset
                                    ? {
                                          title: '重置邀请链接',
                                          description:
                                              '重置后，所有旧的分享链接和二维码都会立即失效。已加入的成员不受影响。',
                                          confirmLabel: '确认重置',
                                          tone: 'danger',
                                      }
                                    : null
                            }
                            onCancel={() => setConfirmReset(false)}
                            onConfirm={() => void handleReset()}
                        />
                    </Tabs.Panel>
                </Tabs>
            </ModalBody>

            {tab === 'friends' && invitableFriends.length > 0 && (
                <ModalFooter>
                    <div className={styles.footerRow}>
                        <span className={styles.count}>已选 {selectedIds.length} 人</span>
                        <div className={styles.footerEnd}>
                            <Button variant="ghost" isDisabled={submitting} onPress={onClose}>
                                取消
                            </Button>
                            <Button
                                isDisabled={!selectedIds.length || submitting}
                                onPress={() => void handleInviteSubmit()}
                            >
                                {submitting ? '发送中…' : '发送邀请'}
                            </Button>
                        </div>
                    </div>
                </ModalFooter>
            )}
        </>
    )
}

export function PlanInviteModal({
    open,
    plan,
    friends,
    allowReset,
    api,
    onInviteFriends,
    onClose,
}: PlanInviteModalProps) {
    return (
        <ModalSheet open={open} title="邀请好友" onClose={onClose} size="md">
            <PlanInviteContent
                plan={plan}
                friends={friends}
                allowReset={allowReset}
                api={api}
                onInviteFriends={onInviteFriends}
                onClose={onClose}
            />
        </ModalSheet>
    )
}
