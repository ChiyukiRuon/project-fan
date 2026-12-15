import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { Button, Card, Chip } from 'heroui-native'
import { UserPlus } from 'lucide-react-native'
import type { Place, PlanDetail, TravelRequest, TravelTime } from '@fan/contracts'
import { formatTravelDuration, getErrorText, MEMBER_RESPONSE_LABELS } from '@fan/core'
import { colors, memberResponseTones } from '@fan/design-tokens'
import { useTravelTimes, type WorkspaceState } from '@fan/hooks'
import { modes, TravelModes } from './account'
import { locate } from './device'
import { PlaceField } from './places'
import { Action, Panel, Portrait, Sheet, styles } from './ui'

type Props = { workspace: WorkspaceState; plan: PlanDetail; onInvite?: () => void }
type Travel = ReturnType<typeof useTravelTimes>

function TravelEditor({
    workspace: w,
    destination,
    existing,
    travel,
    close,
}: {
    workspace: WorkspaceState
    destination: Place
    existing?: TravelTime
    travel: Travel
    close: () => void
}) {
    const [mode, setMode] = useState(existing?.mode ?? w.profile!.preferredRouteMode)
    const [origin, setOrigin] = useState<Place>()
    const [target, setTarget] = useState<Place | undefined>(destination)
    const [error, setError] = useState('')
    const pending = useRef<AbortController | null>(null)
    useEffect(() => () => pending.current?.abort(), [])
    function change(place?: Place) {
        pending.current?.abort()
        setError('')
        setOrigin(place)
    }
    async function current() {
        pending.current?.abort()
        const request = new AbortController()
        pending.current = request
        setError('')
        try {
            const coordinates = await locate(w.api, request.signal)
            if (!request.signal.aborted) setOrigin({ placeName: '当前位置', coordinates })
        } catch {
            if (!request.signal.aborted) setError('定位失败，请检查定位权限或输入出发地址')
        }
    }
    async function save(input: TravelRequest | null) {
        if (travel.saving) return
        setError('')
        try {
            await travel.update(input)
            close()
        } catch (err) {
            setError(
                err instanceof Error && err.message === 'environment_unavailable'
                    ? '路线服务暂不可用，请稍后重试'
                    : getErrorText(err),
            )
        }
    }
    return (
        <Sheet
            title="计算行程时间"
            close={close}
            error={error}
            footer={
                <Action
                    label="计算行程"
                    disabled={!origin?.coordinates || !target?.coordinates}
                    onPress={() =>
                        origin?.coordinates &&
                        target?.coordinates &&
                        save({
                            mode,
                            origin: origin.coordinates,
                            destination: destination.coordinates ? undefined : target.coordinates,
                        })
                    }
                />
            }
        >
            <Panel>
                <PlaceField workspace={w} label="出发地址" value={origin} change={change} suggest />
                <Action small variant="secondary" label="使用当前位置" onPress={current} />
                {destination.coordinates ? (
                    <>
                        <Text style={styles.body}>到达 · {destination.placeName}</Text>
                        {!!destination.address && (
                            <Text style={styles.muted}>{destination.address}</Text>
                        )}
                    </>
                ) : (
                    <>
                        <PlaceField
                            workspace={w}
                            label="确认用餐地点"
                            value={target}
                            change={setTarget}
                            suggest
                        />
                        <Text style={styles.muted}>
                            饭局地点没有坐标，请选中对应位置，仅用于本次计算。
                        </Text>
                    </>
                )}
                <TravelModes value={mode} change={setMode} />
                <Text style={styles.muted}>
                    请从搜索结果或地图中选点。成员可见交通方式与预计用时，出发地址不会共享。
                </Text>
                {existing && (
                    <Action
                        label="移除我的行程时间"
                        variant="danger-soft"
                        onPress={() => save(null)}
                    />
                )}
            </Panel>
        </Sheet>
    )
}

const order = { accepted: 0, invited: 1, declined: 2 }
function MemberList({ workspace: w, plan, travel, onInvite }: { travel?: Travel } & Props) {
    const [editor, setEditor] = useState(false)
    const [friend, setFriend] = useState<{ id: string; name: string }>()
    const [error, setError] = useState('')
    const times = travel?.times ?? []
    const me = w.profile!.id
    const members = plan.members ?? []
    const extra = times
        .filter((item) => !members.some((member) => member.userId === item.userId))
        .map((item) => ({ ...item, response: 'accepted' as const }))
    const list = [...members, ...extra].sort(
        (a, b) =>
            Number(b.userId === me) - Number(a.userId === me) ||
            order[a.response] - order[b.response],
    )
    const accepted = list.filter((item) => item.response === 'accepted').length
    const pending = list.filter((item) => item.response === 'invited').length
    return (
        <Panel>
            <Card.Header style={styles.row}>
                <Card.Title style={styles.grow}>
                    参加成员 · {accepted} 人{pending ? ' · ' + pending + ' 人待回应' : ''}
                </Card.Title>
                {onInvite && (
                    <Button
                        isIconOnly
                        variant="ghost"
                        size="sm"
                        style={{ height: 28, width: 28 }}
                        hitSlop={10}
                        accessibilityLabel="邀请好友"
                        onPress={onInvite}
                    >
                        <UserPlus size={16} color={colors.accent} />
                    </Button>
                )}
            </Card.Header>
            {!!travel?.syncError && <Text style={styles.error}>{travel.syncError}</Text>}
            {list.map((member) => {
                const mine = member.userId === me
                const canEditTravel = mine && !!travel
                const known = w.friends.find((item) => item.id === member.userId)
                const time =
                    member.response === 'accepted'
                        ? times.find((item) => item.userId === member.userId)
                        : undefined
                const name = known?.displayName ?? time?.displayName ?? member.displayName
                const tone = memberResponseTones[member.response]
                return (
                    <View key={member.userId} style={styles.row}>
                        <Portrait
                            person={{
                                displayName: name,
                                avatarUrl: member.avatarUrl ?? time?.avatarUrl ?? known?.avatarUrl,
                            }}
                        />
                        <View style={styles.grow}>
                            <View style={[styles.wrap, { rowGap: 4 }]}>
                                <Text style={styles.body}>
                                    {mine ? '我' : name}
                                    {member.userId === plan.ownerId ? ' · 发起人' : ''}
                                </Text>
                                {!time && !canEditTravel && (
                                    <Chip
                                        size="sm"
                                        style={{ alignSelf: 'center', backgroundColor: tone.bg }}
                                    >
                                        <Chip.Label style={{ color: tone.fg }}>
                                            {MEMBER_RESPONSE_LABELS[member.response]}
                                        </Chip.Label>
                                    </Chip>
                                )}
                            </View>
                            {time && (
                                <>
                                    <Text style={styles.accent}>
                                        {modes[time.mode].label} ·{' '}
                                        {formatTravelDuration(time.durationSeconds)}
                                    </Text>
                                    <Text style={styles.caption}>
                                        {new Date(time.updatedAt).toLocaleString('zh-CN', {
                                            month: 'numeric',
                                            day: 'numeric',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                        })}{' '}
                                        更新
                                    </Text>
                                </>
                            )}
                        </View>
                        {canEditTravel && (
                            <Action
                                small
                                variant="secondary"
                                label={time ? '更新行程' : '行程时间'}
                                onPress={() => setEditor(true)}
                            />
                        )}
                        {!mine && !known && (
                            <Action
                                small
                                variant="ghost"
                                label="添加好友"
                                onPress={() => {
                                    setError('')
                                    setFriend({ id: member.userId, name })
                                }}
                            />
                        )}
                    </View>
                )
            })}
            {friend && (
                <Sheet title="添加好友" close={() => setFriend(undefined)} error={error}>
                    <Text style={styles.body}>确定将「{friend.name}」添加到好友列表？</Text>
                    <Action
                        label="确认添加"
                        onPress={async () => {
                            try {
                                await w.addPlanFriend(friend.id)
                                setFriend(undefined)
                            } catch (err) {
                                setError(getErrorText(err))
                            }
                        }}
                    />
                </Sheet>
            )}
            {editor && travel && plan.mealPlace && (
                <TravelEditor
                    workspace={w}
                    destination={plan.mealPlace}
                    existing={times.find((item) => item.userId === me)}
                    travel={travel}
                    close={() => setEditor(false)}
                />
            )}
        </Panel>
    )
}

function WithTravel(props: Props & { optionId: string }) {
    const travel = useTravelTimes(props.workspace.api, props.plan.id, props.optionId)
    return <MemberList {...props} travel={travel} />
}

export function Members(props: Props) {
    const { plan } = props
    if (!plan.members) return null
    return plan.mealPlace &&
        plan.selectedOptionId &&
        plan.response === 'accepted' &&
        !plan.outcome ? (
        <WithTravel key={plan.selectedOptionId} {...props} optionId={plan.selectedOptionId} />
    ) : (
        <MemberList {...props} />
    )
}
