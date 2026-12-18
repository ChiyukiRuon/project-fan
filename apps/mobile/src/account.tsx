import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { Button, PressableFeedback, Spinner, Switch } from 'heroui-native'
import { Bike, BusFront, Car, Footprints, Pencil } from 'lucide-react-native'
import { mcpPath, routeModes, type McpSettings, type RouteMode } from '@fan/contracts'
import { getErrorText } from '@fan/core'
import { colors, radius } from '@fan/design-tokens'
import type { WorkspaceState } from '@fan/hooks'
import { PushControl, type PushState } from './push'
import { NotificationPanel } from './notification-settings'
import { AboutLink } from './about'
import { apiBaseUrl } from './session'
import { ProfileEditor } from './profile-editor'
import { Action, CopyAction, Panel, Portrait, styles, useCopyText, useDelayedFlag } from './ui'

export const modes = {
    walking: { label: '步行', Icon: Footprints },
    bicycling: { label: '骑行', Icon: Bike },
    transit: { label: '公交地铁', Icon: BusFront },
    driving: { label: '驾车', Icon: Car },
}

export function TravelModes({
    value,
    change,
    saving = false,
    compact = false,
}: {
    compact?: boolean
    value: RouteMode
    change: (mode: RouteMode) => void
    saving?: boolean
}) {
    const waiting = useDelayedFlag(saving)
    return (
        <View
            style={
                compact
                    ? [
                          styles.row,
                          {
                              gap: 0,
                              height: 38,
                              backgroundColor: colors.line,
                              padding: 3,
                              borderRadius: radius.pill,
                          },
                      ]
                    : styles.wrap
            }
        >
            {routeModes.map((mode) => {
                const { Icon, label } = modes[mode]
                const active = value === mode
                return (
                    <Button
                        key={mode}
                        accessibilityLabel={label}
                        accessibilityState={{ selected: active }}
                        variant={compact ? 'ghost' : active ? 'primary' : 'secondary'}
                        size={compact ? 'sm' : 'md'}
                        style={
                            compact
                                ? {
                                      flex: 1,
                                      minWidth: 0,
                                      paddingHorizontal: 0,
                                      height: 32,
                                      backgroundColor: active ? colors.surface : 'transparent',
                                      borderRadius: radius.pill,
                                  }
                                : { flexGrow: 1, flexBasis: '44%', borderRadius: radius.control }
                        }
                        onPress={() => change(mode)}
                        isDisabled={waiting}
                    >
                        {active && waiting ? (
                            <Spinner size="sm" color={colors.surface} />
                        ) : (
                            <Icon
                                size={compact ? 19 : 16}
                                color={
                                    compact
                                        ? active
                                            ? colors.accentText
                                            : colors.mutedStrong
                                        : active
                                          ? colors.surface
                                          : colors.accent
                                }
                            />
                        )}
                        {!compact && <Button.Label>{label}</Button.Label>}
                    </Button>
                )
            })}
        </View>
    )
}

const cache = new WeakMap<WorkspaceState['api'], McpSettings>()

function McpPanel({ api, expired }: { api: WorkspaceState['api']; expired: () => void }) {
    const [settings, setSettings] = useState(() => cache.get(api))
    const [error, setError] = useState('')
    const [visible, setVisible] = useState(false)
    const [retry, setRetry] = useState(0)
    const [saving, setSaving] = useState(false)
    const lock = useRef(false)
    const waiting = useDelayedFlag(saving || (!settings && !error))
    useEffect(() => {
        let active = true
        const previous = cache.get(api)
        api.mcpSettings().then(
            (result) => {
                if (!active) return
                const current = cache.get(api)
                const next = current && current !== previous ? current : result
                cache.set(api, next)
                setSettings(next)
            },
            (err) => {
                if (!active) return
                if (err instanceof Error && err.message === 'unauthorized') expired()
                else if (!previous) setError('无法加载 MCP 设置')
            },
        )
        return () => {
            active = false
        }
    }, [api, retry, expired])
    async function toggle(enabled: boolean) {
        if (!settings || lock.current) return
        lock.current = true
        setSaving(true)
        setError('')
        setVisible(false)
        try {
            const next = await api.setMcpEnabled(enabled)
            cache.set(api, next)
            setSettings(next)
        } catch (err) {
            if (err instanceof Error && err.message === 'unauthorized') expired()
            else setError(getErrorText(err))
        } finally {
            lock.current = false
            setSaving(false)
        }
    }
    return (
        <Panel>
            <View style={styles.row}>
                <Text style={[styles.heading, styles.grow]}>MCP</Text>
                <View
                    style={{
                        height: 36,
                        width: 64,
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    {waiting ? (
                        <Spinner size="sm" />
                    ) : settings ? (
                        <Switch
                            accessibilityLabel="启用 MCP"
                            isSelected={settings.enabled}
                            onSelectedChange={toggle}
                        />
                    ) : error ? (
                        <Action
                            small
                            label="重试"
                            onPress={() => {
                                setError('')
                                setRetry(retry + 1)
                            }}
                        />
                    ) : null}
                </View>
            </View>
            {!!error && <Text style={styles.error}>{error}</Text>}
            {settings?.enabled ? (
                <>
                    <Text style={styles.muted}>关闭后 Token 立即失效。</Text>
                    <View style={styles.row}>
                        <Text style={[styles.muted, styles.grow]}>Streamable HTTP</Text>
                        <CopyAction label="复制地址" value={apiBaseUrl + mcpPath} />
                    </View>
                    <Text selectable style={styles.body}>
                        {apiBaseUrl + mcpPath}
                    </Text>
                    <View style={styles.row}>
                        <Text style={[styles.muted, styles.grow]}>Bearer Token</Text>
                        <Action
                            small
                            variant="ghost"
                            label={visible ? '隐藏' : '显示'}
                            onPress={() => setVisible(!visible)}
                        />
                        <CopyAction label="复制 Token" value={settings.token} sensitive />
                    </View>
                    <Text selectable={visible} style={styles.body}>
                        {visible ? settings.token : '••••••••••••••••'}
                    </Text>
                </>
            ) : (
                <>
                    <Text style={styles.muted}>开启后生成 MCP 专用 Token。</Text>
                </>
            )}
        </Panel>
    )
}

export function Account({
    push,
    workspace: w,
    expired,
    logout,
}: {
    workspace: WorkspaceState
    push: PushState
    expired: () => void
    logout: () => Promise<void>
}) {
    const { profile, routePreference } = w
    const [editing, setEditing] = useState(false)
    const { message, copy } = useCopyText(profile?.id ?? '')
    if (!profile) return null
    return (
        <>
            <Panel>
                <View style={styles.row}>
                    <Portrait person={profile} size={44} />
                    <View style={[styles.grow, { justifyContent: 'center', gap: 2 }]}>
                        <Text numberOfLines={1} style={[styles.heading, { lineHeight: 22 }]}>
                            {profile.displayName}
                        </Text>
                        <PressableFeedback
                            animation={false}
                            accessibilityRole="button"
                            accessibilityLabel={message || '复制用户 ID ' + profile.id}
                            hitSlop={{ top: 4, bottom: 10 }}
                            onPress={copy}
                        >
                            <Text numberOfLines={1} ellipsizeMode="middle" style={styles.caption}>
                                {message || profile.id}
                            </Text>
                        </PressableFeedback>
                    </View>
                    <Button
                        isIconOnly
                        variant="ghost"
                        size="sm"
                        hitSlop={4}
                        accessibilityLabel="编辑个人信息"
                        onPress={() => setEditing(true)}
                    >
                        <Pencil size={18} color={colors.mutedStrong} />
                    </Button>
                </View>
            </Panel>
            {editing && (
                <ProfileEditor
                    profile={profile}
                    saveProfile={w.saveProfile}
                    close={() => setEditing(false)}
                />
            )}
            <Panel title="偏好交通方式">
                <TravelModes
                    value={profile.preferredRouteMode}
                    change={routePreference.save}
                    saving={routePreference.saving}
                />
                {!!routePreference.error && (
                    <Text style={styles.error}>{routePreference.error}</Text>
                )}
            </Panel>
            <PushControl push={push} />
            <NotificationPanel settings={push.settings} />
            <McpPanel api={w.api} expired={expired} />
            <AboutLink />
            <Action label="退出饭计划" variant="danger-soft" onPress={() => w.run(logout)} />
        </>
    )
}
