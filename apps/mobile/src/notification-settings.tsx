import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Text, View } from 'react-native'
import { Separator, Spinner, Switch } from 'heroui-native'
import { notificationKeys, type NotificationKey, type NotificationSettings } from '@fan/contracts'
import type { Client } from '@fan/client'
import { Action, Panel, styles, useDelayedFlag } from './ui'

const labels: Record<NotificationKey, [string, string]> = {
    enabled: ['饭局通知', '同一账号的所有设备同步，集合动态单独设置。'],
    invitations: ['好友聚餐邀请', '好友邀请你参加饭局时通知你。'],
    changes: ['饭局安排变更', '饭局确认、时间或地点变更、取消。'],
    reminders: ['集合与用餐提醒', '集合前一小时提醒，未设集合时按用餐时间提醒。'],
}

// 状态随登录会话保留，离开设置页后仍能完成保存。
export function useNotificationSettings(api: Client, expired: () => void) {
    const [values, setValues] = useState<NotificationSettings>()
    const [loadFailed, setLoadFailed] = useState(false)
    const [errors, setErrors] = useState<Partial<Record<NotificationKey, boolean>>>({})
    const [pending, setPending] = useState<Partial<NotificationSettings>>({})
    const saving = useRef(new Set<NotificationKey>())
    const revision = useRef(0)
    const active = useRef(true)
    useEffect(() => {
        active.current = true
        return () => {
            active.current = false
        }
    }, [])

    const refresh = useCallback(async () => {
        if (saving.current.size) return
        const version = ++revision.current
        try {
            const result = await api.notificationSettings()
            if (!active.current || version !== revision.current) return
            setValues(result)
            setLoadFailed(false)
        } catch (error) {
            if (!active.current || version !== revision.current) return
            if (error instanceof Error && error.message === 'unauthorized') expired()
            else setLoadFailed(true)
        }
    }, [api, expired])

    async function change(key: NotificationKey, enabled: boolean) {
        if (!values || saving.current.has(key)) return
        // 丢弃保存前发出的旧查询，其他分类可以同时写入。
        revision.current++
        saving.current.add(key)
        setPending((old) => ({ ...old, [key]: enabled }))
        setErrors((old) => ({ ...old, [key]: false }))
        try {
            await api.setNotification(key, enabled)
            if (active.current) setValues((old) => old && { ...old, [key]: enabled })
        } catch (error) {
            if (!active.current) return
            if (error instanceof Error && error.message === 'unauthorized') expired()
            else setErrors((old) => ({ ...old, [key]: true }))
        } finally {
            saving.current.delete(key)
            if (active.current) setPending((old) => ({ ...old, [key]: undefined }))
        }
    }
    return { values, pending, errors, loadFailed, refresh, change }
}

export function PushSwitch({
    label,
    selected,
    busy,
    disabled,
    change,
}: {
    label: string
    selected?: boolean
    busy: boolean
    disabled?: boolean
    change: (value: boolean) => void
}) {
    const waiting = useDelayedFlag(busy)
    return (
        <View style={{ height: 36, width: 64, alignItems: 'center', justifyContent: 'center' }}>
            {waiting ? (
                <Spinner size="sm" />
            ) : selected !== undefined ? (
                <Switch
                    accessibilityLabel={label}
                    isSelected={selected}
                    isDisabled={disabled}
                    onSelectedChange={change}
                />
            ) : null}
        </View>
    )
}

export function NotificationPanel({
    settings,
}: {
    settings: ReturnType<typeof useNotificationSettings>
}) {
    const { values, pending, errors, loadFailed, refresh, change } = settings
    useEffect(() => {
        void refresh()
        const listener = AppState.addEventListener('change', (state) => {
            if (state === 'active') void refresh()
        })
        const timer = setInterval(() => {
            if (AppState.currentState === 'active') void refresh()
        }, 30000)
        return () => {
            listener.remove()
            clearInterval(timer)
        }
    }, [refresh])

    const enabled = pending.enabled ?? values?.enabled
    return (
        <Panel>
            {notificationKeys.map((key) => {
                const [label, hint] = labels[key]
                const master = key === 'enabled'
                return (
                    <View key={key} style={{ gap: 6 }}>
                        {!master && <Separator />}
                        <View style={styles.row}>
                            <View style={styles.grow}>
                                <Text style={master ? styles.heading : styles.body}>{label}</Text>
                                <Text style={styles.caption}>{hint}</Text>
                            </View>
                            <PushSwitch
                                label={label}
                                selected={pending[key] ?? values?.[key]}
                                busy={(!values && !loadFailed) || pending[key] !== undefined}
                                disabled={!master && !enabled}
                                change={(value) => void change(key, value)}
                            />
                        </View>
                        {errors[key] && <Text style={styles.error}>保存失败，请重试。</Text>}
                    </View>
                )
            })}
            {loadFailed && (
                <View style={styles.row}>
                    <Text style={[styles.error, styles.grow]}>无法同步通知设置。</Text>
                    <Action small label="重试" onPress={() => void refresh()} />
                </View>
            )}
        </Panel>
    )
}
