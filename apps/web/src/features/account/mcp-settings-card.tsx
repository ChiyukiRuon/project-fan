import { useEffect, useRef, useState } from 'react'
import { Button, Card, Description, Label, Spinner, Switch } from '@heroui/react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import type { Client } from '@fan/client'
import type { McpSettings } from '@fan/contracts'
import { getErrorText } from '@fan/core'
import { ErrorBanner, useDelayedFlag } from '../../ui'
import styles from './mcp-settings-card.module.css'

const settingsCache = new WeakMap<object, McpSettings>()

export interface McpSettingsProps {
    api: Pick<Client, 'mcpSettings' | 'setMcpEnabled'>
    onSessionExpired?: () => void
}

export function McpSettingsCard({ api, onSessionExpired }: McpSettingsProps) {
    const [settings, setSettings] = useState<McpSettings | undefined>(() => settingsCache.get(api))
    const [failed, setFailed] = useState(false)
    const [retry, setRetry] = useState(0)
    const [saving, setSaving] = useState(false)
    const [toggleError, setToggleError] = useState('')
    const savingRef = useRef(false)
    const mountedRef = useRef(true)

    const showInitialLoading = useDelayedFlag(!settings && !failed)
    const showSaving = useDelayedFlag(saving)

    useEffect(() => {
        mountedRef.current = true
        return () => {
            mountedRef.current = false
        }
    }, [])

    useEffect(() => {
        let active = true
        const cached = settingsCache.get(api)
        setSettings(cached)
        setFailed(false)
        api.mcpSettings().then(
            (data) => {
                settingsCache.set(api, data)
                if (active) setSettings(data)
            },
            () => {
                if (active && !settingsCache.has(api)) setFailed(true)
            },
        )
        return () => {
            active = false
        }
    }, [api, retry])

    async function toggle(enabled: boolean) {
        if (!settings || savingRef.current) return
        savingRef.current = true
        setSaving(true)
        setToggleError('')
        try {
            const next = await api.setMcpEnabled(enabled)
            settingsCache.set(api, next)
            if (mountedRef.current) setSettings(next)
        } catch (err) {
            if (mountedRef.current) setToggleError(getErrorText(err))
            if (err instanceof Error && err.message === 'unauthorized') {
                onSessionExpired?.()
            }
        } finally {
            savingRef.current = false
            if (mountedRef.current) setSaving(false)
        }
    }

    return (
        <Card variant="secondary" className={styles.card}>
            {failed ? (
                <div className={styles.row}>
                    <span role="alert">无法加载 MCP 设置</span>
                    <Button size="sm" variant="secondary" onPress={() => setRetry(retry + 1)}>
                        重试
                    </Button>
                </div>
            ) : (
                <>
                    <Switch
                        className={styles.switch}
                        aria-busy={!settings || saving}
                        isDisabled={showSaving}
                        isSelected={settings?.enabled ?? false}
                        onChange={(enabled) => void toggle(enabled)}
                    >
                        <Switch.Content className={styles.row}>
                            <Label className={styles.title}>MCP</Label>
                            <span className={styles.controlSlot}>
                                {settings ? (
                                    showSaving ? (
                                        <Spinner size="sm" aria-label="正在更新 MCP 设置" />
                                    ) : (
                                        <Switch.Control>
                                            <Switch.Thumb />
                                        </Switch.Control>
                                    )
                                ) : showInitialLoading ? (
                                    <Spinner size="sm" aria-label="正在加载 MCP 设置" />
                                ) : null}
                            </span>
                        </Switch.Content>
                        <Description className={styles.hint}>
                            {settings
                                ? settings.enabled
                                    ? '关闭后，当前 Token 将立即失效。'
                                    : '开启后生成 MCP 专用 Token。'
                                : showInitialLoading
                                  ? '正在加载设置…'
                                  : '\u00A0'}
                        </Description>
                    </Switch>
                    {toggleError && <ErrorBanner message={toggleError} />}
                    {settings?.enabled && <McpToken token={settings.token} />}
                </>
            )}
        </Card>
    )
}

function McpToken({ token }: { token: string }) {
    const [visible, setVisible] = useState(false)
    const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
    const copied = copyState === 'copied'

    useEffect(() => {
        if (!copied) return
        const timer = setTimeout(() => setCopyState('idle'), 1800)
        return () => clearTimeout(timer)
    }, [copied])

    async function copy() {
        try {
            await navigator.clipboard.writeText(token)
            setCopyState('copied')
        } catch {
            setCopyState('failed')
        }
    }

    return (
        <div className={styles.token}>
            <div className={styles.tokenRow}>
                <code className={styles.value} tabIndex={visible ? 0 : undefined}>
                    {visible ? token : '••••••••••••••••'}
                </code>
                <Button
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label={visible ? '隐藏 MCP Token' : '显示 MCP Token'}
                    onPress={() => setVisible(!visible)}
                >
                    {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                </Button>
                <Button
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label={copied ? '已复制 MCP Token' : '复制 MCP Token'}
                    onPress={() => void copy()}
                >
                    {copied ? <Check size={16} color="var(--accent)" /> : <Copy size={16} />}
                </Button>
            </div>
            {copyState === 'failed' && (
                <span role="alert" className={styles.hint}>
                    复制失败。
                </span>
            )}
        </div>
    )
}
