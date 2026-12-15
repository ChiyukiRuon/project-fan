import { useEffect, useRef, useState } from 'react'
import { Button, Card, Description, Label, Spinner, Switch } from '@heroui/react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import type { Client } from '@fan/client'
import { mcpPath, type McpSettings } from '@fan/contracts'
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

    const showSpinner = useDelayedFlag(saving || (!settings && !failed))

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
                if (!active) return
                const current = settingsCache.get(api)
                const next = current && current !== cached ? current : data
                settingsCache.set(api, next)
                setSettings(next)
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
                        isDisabled={showSpinner}
                        isSelected={settings?.enabled ?? false}
                        onChange={(enabled) => void toggle(enabled)}
                    >
                        <Switch.Content className={styles.row}>
                            <Label className={styles.title}>MCP</Label>
                            <span className={styles.controlSlot}>
                                {showSpinner ? (
                                    <Spinner
                                        size="sm"
                                        aria-label={
                                            settings ? '正在更新 MCP 设置' : '正在加载 MCP 设置'
                                        }
                                    />
                                ) : settings ? (
                                    <Switch.Control>
                                        <Switch.Thumb />
                                    </Switch.Control>
                                ) : null}
                            </span>
                        </Switch.Content>
                        {settings?.enabled ? (
                            <Description className={styles.hint}>
                                关闭后 Token 立即失效。
                            </Description>
                        ) : (
                            <Description className={styles.hint}>
                                开启后生成 MCP 专用 Token。
                            </Description>
                        )}
                    </Switch>
                    {toggleError && <ErrorBanner message={toggleError} />}
                    {settings?.enabled && (
                        <>
                            <McpField
                                label="Streamable HTTP"
                                value={window.location.origin + mcpPath}
                            />
                            <McpField label="Bearer Token" sensitive value={settings.token} />
                        </>
                    )}
                </>
            )}
        </Card>
    )
}

function McpField({
    label,
    value,
    sensitive = false,
}: {
    label: string
    value: string
    sensitive?: boolean
}) {
    const [visible, setVisible] = useState(false)
    const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
    const copied = copyState === 'copied'
    useEffect(() => {
        setVisible(false)
        setCopyState('idle')
    }, [value])

    useEffect(() => {
        if (!copied) return
        const timer = setTimeout(() => setCopyState('idle'), 1800)
        return () => clearTimeout(timer)
    }, [copied])

    async function copy() {
        try {
            await navigator.clipboard.writeText(value)
            setCopyState('copied')
        } catch {
            setCopyState('failed')
        }
    }

    return (
        <div className={styles.token}>
            <span className={styles.hint}>{label}</span>
            <div className={styles.tokenRow}>
                <code className={styles.value} tabIndex={!sensitive || visible ? 0 : undefined}>
                    {!sensitive || visible ? value : '••••••••••••••••'}
                </code>
                {sensitive && (
                    <Button
                        size="sm"
                        variant="ghost"
                        isIconOnly
                        aria-label={visible ? '隐藏 MCP Token' : '显示 MCP Token'}
                        onPress={() => setVisible(!visible)}
                    >
                        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                    </Button>
                )}
                <Button
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label={
                        (copied ? '已复制' : '复制') + (sensitive ? ' MCP Token' : ' MCP 服务地址')
                    }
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
