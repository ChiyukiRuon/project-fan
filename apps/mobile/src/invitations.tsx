import { useEffect, useState } from 'react'
import { Image, Share, Text, View } from 'react-native'
import { Checkbox, PressableFeedback, Spinner } from 'heroui-native'
import type { InviteLink, PlanDetail, Profile } from '@fan/contracts'
import { getErrorText, getInvitableFriends, planPermissions } from '@fan/core'
import { useFriendPicker, type WorkspaceState } from '@fan/hooks'
import {
    ErrorToast,
    Action,
    CopyAction,
    Field,
    Panel,
    Portrait,
    Sheet,
    styles,
    useDelayedFlag,
} from './ui'

function Selection({ picker }: { picker: ReturnType<typeof useFriendPicker> }) {
    const { ids, query, setQuery, results, toggleFriend } = picker
    return (
        <Panel>
            <Field
                label="搜索好友"
                placeholder="按昵称搜索好友"
                value={query}
                onChange={setQuery}
            />
            {results.map((friend) => {
                const checked = ids.includes(friend.id)
                return (
                    <PressableFeedback
                        key={friend.id}
                        style={styles.row}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                        onPress={() => toggleFriend(friend.id, !checked)}
                    >
                        <Portrait person={friend} />
                        <Text style={[styles.body, styles.grow]}>{friend.displayName}</Text>
                        <View pointerEvents="none">
                            <Checkbox isSelected={checked} />
                        </View>
                    </PressableFeedback>
                )
            })}
            {!results.length && <Text style={styles.muted}>没有匹配的好友</Text>}
        </Panel>
    )
}

export function FriendPicker({
    friends,
    selected,
    confirm,
}: {
    friends: Profile[]
    selected: string[]
    confirm: (ids: string[]) => void
}) {
    const picker = useFriendPicker(friends, selected)
    return (
        <>
            <Action
                variant="secondary"
                label={'邀请好友' + (selected.length ? ' · 已选 ' + selected.length + ' 人' : '')}
                onPress={picker.openPicker}
            />
            {picker.open && (
                <Sheet
                    title="邀请好友"
                    close={picker.closePicker}
                    footer={
                        <Action
                            label={'确定 · 已选 ' + picker.ids.length + ' 人'}
                            onPress={() => {
                                confirm(picker.ids)
                                picker.closePicker()
                            }}
                        />
                    }
                >
                    <Selection picker={picker} />
                </Sheet>
            )}
        </>
    )
}

function ShareLink({
    api,
    plan,
    owner,
}: {
    api: WorkspaceState['api']
    plan: PlanDetail
    owner: boolean
}) {
    const [link, setLink] = useState<InviteLink>()
    const [confirm, setConfirm] = useState(false)
    const [error, setError] = useState('')
    const [reload, setReload] = useState(0)
    const [reset, setReset] = useState(false)
    const loading = useDelayedFlag(!reset && !error && !link)
    useEffect(() => {
        let active = true
        api.share(plan.id).then(
            (value) => {
                if (active) setLink(value)
            },
            (err) => {
                if (active) setError(getErrorText(err))
            },
        )
        return () => {
            active = false
        }
    }, [api, plan.id, reload])
    return (
        <Panel>
            <View
                style={{
                    minHeight: owner ? 410 : 365,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                }}
            >
                {loading && <Spinner />}
                {!!error && <ErrorToast message={error} />}
                {!link && (reset || error) ? (
                    <>
                        {reset && <Text style={styles.muted}>所有旧链接和二维码已失效。</Text>}
                        <Action
                            label={reset ? '生成新链接' : '重试'}
                            onPress={() => {
                                setReset(false)
                                setError('')
                                setReload(reload + 1)
                            }}
                        />
                    </>
                ) : null}
                {link && (
                    <>
                        <Image
                            accessibilityLabel="饭局邀请二维码"
                            style={{ width: 192, height: 192 }}
                            source={{ uri: link.qrCode }}
                        />
                        <Text style={styles.muted}>扫码或打开链接可预览并加入这场饭局</Text>
                        <Text selectable style={styles.caption}>
                            {link.url}
                        </Text>
                        <View style={styles.wrap}>
                            <CopyAction label="复制链接" value={link.url} />
                            <Action
                                small
                                label="分享邀请"
                                onPress={async () => {
                                    try {
                                        await Share.share({ message: plan.title + '\n' + link.url })
                                    } catch {
                                        setError('分享失败，请复制链接后重试')
                                    }
                                }}
                            />
                        </View>
                        {owner && (
                            <Action
                                variant="ghost"
                                small
                                label="重置链接"
                                onPress={() => setConfirm(true)}
                            />
                        )}
                    </>
                )}
            </View>
            {confirm && (
                <Sheet title="重置邀请链接" close={() => setConfirm(false)}>
                    <Text style={styles.body}>
                        重置后，所有旧的分享链接和二维码都会立即失效。已加入的成员不受影响。
                    </Text>
                    <Action
                        label="确认重置"
                        variant="danger"
                        onPress={async () => {
                            setError('')
                            try {
                                await api.reset(plan.id)
                                setLink(undefined)
                                setReset(true)
                            } catch (err) {
                                setError(getErrorText(err))
                            } finally {
                                setConfirm(false)
                            }
                        }}
                    />
                </Sheet>
            )}
        </Panel>
    )
}

export function Invite({
    workspace: w,
    plan,
    close,
}: {
    workspace: WorkspaceState
    plan: PlanDetail
    close: () => void
}) {
    const friends = getInvitableFriends(plan, w.friends)
    const picker = useFriendPicker(friends)
    const [share, setShare] = useState(!friends.length)
    const owner = planPermissions(plan, w.profile!.id).edit
    const ids = picker.ids.filter((id) => friends.some((friend) => friend.id === id))
    return (
        <Sheet
            title="邀请好友"
            close={close}
            error={w.error}
            footer={
                !share && (
                    <Action
                        label={'发送邀请 · ' + ids.length + ' 人'}
                        disabled={!ids.length}
                        onPress={async () => {
                            if (await w.submitPlanAction({ kind: 'invite', inviteeIds: ids }))
                                close()
                        }}
                    />
                )
            }
        >
            <View style={styles.wrap}>
                <Action
                    small
                    variant={!share ? 'primary' : 'secondary'}
                    label="好友"
                    onPress={() => setShare(false)}
                />
                <Action
                    small
                    variant={share ? 'primary' : 'secondary'}
                    label="二维码与链接"
                    onPress={() => setShare(true)}
                />
            </View>
            {share ? (
                <ShareLink api={w.api} plan={plan} owner={owner} />
            ) : friends.length ? (
                <Selection picker={picker} />
            ) : (
                <Text style={styles.muted}>暂无可邀请的好友</Text>
            )}
        </Sheet>
    )
}
