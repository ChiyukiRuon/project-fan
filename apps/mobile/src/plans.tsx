import { useState } from 'react'
import { Share, Text, View } from 'react-native'
import { Card, Chip, PressableFeedback } from 'heroui-native'
import { Clock3, MapPin } from 'lucide-react-native'
import type { Place, PlanDetail, PlanSummary } from '@fan/contracts'
import {
    EMPTY_SECTION_COPY,
    MEMBER_RESPONSE_LABELS,
    PLAN_STATUS_LABELS,
    formatPlanTime,
    formatWeatherSummary,
    getInvitableFriends,
    getPlanPlaceText,
    getPlanRole,
    getPlansForSection,
    planPermissions,
    upcoming,
    type PlanGroups,
    type PlanSection,
} from '@fan/core'
import { colors, statusTones } from '@fan/design-tokens'
import { usePlanWeather, type WorkspaceState } from '@fan/hooks'
import { Action, Panel, Portrait, styles } from './ui'
import { PlaceField, ScheduleForm } from './schedule'

function Summary({
    plan,
    role,
    next = false,
}: {
    plan: PlanSummary
    role: string
    next?: boolean
}) {
    const tone = statusTones[plan.status]
    return (
        <Card style={[styles.stack, next && { backgroundColor: colors.heroBg, padding: 22 }]}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Text style={next ? styles.accent : styles.muted}>
                    {next ? '下一场饭局' : role}
                </Text>
                <Chip size="sm" style={{ backgroundColor: tone.bg }}>
                    <Chip.Label style={{ color: tone.fg }}>
                        {PLAN_STATUS_LABELS[plan.status]}
                    </Chip.Label>
                </Chip>
            </View>
            <Text style={next ? styles.title : styles.heading}>{plan.title}</Text>
            {!!(plan.meetingAt || plan.meetingPlace) && (
                <Text style={styles.muted}>
                    集合 ·{' '}
                    {[
                        plan.meetingAt && formatPlanTime(plan.meetingAt),
                        plan.meetingPlace?.placeName,
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </Text>
            )}
            <View style={styles.row}>
                <Clock3 size={17} color={colors.accent} />
                <Text style={styles.body}>{formatPlanTime(plan.mealAt)}</Text>
            </View>
            <View style={styles.row}>
                <MapPin size={17} color={colors.accent} />
                <Text style={[styles.body, { flex: 1 }]}>{getPlanPlaceText(plan)}</Text>
            </View>
            {!!plan.participants?.length && (
                <Text style={styles.muted} numberOfLines={1}>
                    {plan.participants.join('、')}
                </Text>
            )}
        </Card>
    )
}

export function Plans({
    workspace: w,
    groups,
    section,
}: {
    workspace: WorkspaceState
    groups: PlanGroups
    section: PlanSection
}) {
    const plans = getPlansForSection(groups, section)
    const next = section === 'home' ? upcoming(groups) : undefined
    const copy = EMPTY_SECTION_COPY[section]
    if (!plans.length)
        return (
            <Panel title={copy.title}>
                <Text style={styles.muted}>{copy.description}</Text>
                {section === 'home' && (
                    <Action label="发起饭局" onPress={() => w.setDialog('new')} />
                )}
            </Panel>
        )
    const ordered = next ? [next, ...plans.filter((p) => p.id !== next.id)] : plans
    return (
        <>
            {ordered.map((plan) => (
                <PressableFeedback
                    key={plan.id}
                    accessibilityRole="button"
                    onPress={() => void w.showPlan(plan.id)}
                >
                    <Summary
                        plan={plan}
                        role={getPlanRole(plan, section, groups.owned)}
                        next={plan === next}
                    />
                </PressableFeedback>
            ))}
        </>
    )
}

type DetailProps = { workspace: WorkspaceState; plan: PlanDetail; userId: string }

function Voting({ workspace: w, plan, userId }: DetailProps) {
    const [proposal, setProposal] = useState<Place>()
    const { vote, confirm } = planPermissions(plan, userId)
    async function propose() {
        if (proposal && (await w.submitPlanAction({ kind: 'propose', places: [proposal] })))
            setProposal(undefined)
    }
    return (
        <Panel title="候选地点">
            {plan.options.map((option) => (
                <View key={option.id} style={styles.stack}>
                    <Text style={styles.body}>
                        {option.placeName} · {option.votes} 票
                    </Text>
                    {!!option.address && <Text style={styles.muted}>{option.address}</Text>}
                    <View style={styles.wrap}>
                        {vote && (
                            <Action
                                small
                                variant={option.supported ? 'secondary' : 'primary'}
                                label={option.supported ? '撤票' : '支持'}
                                onPress={() =>
                                    w.submitPlanAction({
                                        kind: 'vote',
                                        optionId: option.id,
                                        support: !option.supported,
                                    })
                                }
                            />
                        )}
                        {confirm && !plan.selectedOptionId && (
                            <Action
                                small
                                variant="outline"
                                label="选定这里"
                                onPress={() =>
                                    w.submitPlanAction({ kind: 'confirm', optionId: option.id })
                                }
                            />
                        )}
                    </View>
                </View>
            ))}
            {vote && (
                <>
                    <PlaceField
                        workspace={w}
                        label="提议地点"
                        value={proposal}
                        change={setProposal}
                    />
                    <Action
                        variant="secondary"
                        label="提交提议"
                        disabled={!proposal?.placeName.trim()}
                        onPress={propose}
                    />
                </>
            )}
        </Panel>
    )
}

function Members({ workspace: w, plan, userId }: DetailProps) {
    const available = getInvitableFriends(plan, w.friends)
    const [show, setShow] = useState(false)
    async function share() {
        const { url } = await w.api.share(plan.id)
        await Share.share({ message: plan.title + '\n' + url })
    }
    return (
        <Panel title="饭局成员">
            {plan.members?.map((m) => (
                <View key={m.userId} style={styles.row}>
                    <Portrait person={m} />
                    <Text style={[styles.body, { flex: 1 }]}>
                        {m.userId === userId ? '我' : m.displayName}
                    </Text>
                    <Text style={styles.muted}>
                        {m.userId === plan.ownerId ? '发起人' : MEMBER_RESPONSE_LABELS[m.response]}
                    </Text>
                </View>
            ))}
            {!plan.outcome && (
                <>
                    <View style={styles.wrap}>
                        <Action small label="分享邀请链接" onPress={() => w.run(share)} />
                        <Action
                            small
                            variant="secondary"
                            label={show ? '收起' : '邀请好友'}
                            onPress={() => setShow(!show)}
                        />
                    </View>
                    {show &&
                        (!available.length ? (
                            <Text style={styles.muted}>暂无可邀请的好友</Text>
                        ) : (
                            available.map((friend) => (
                                <View style={styles.row} key={friend.id}>
                                    <Portrait person={friend} />
                                    <Text style={[styles.body, { flex: 1 }]}>
                                        {friend.displayName}
                                    </Text>
                                    <Action
                                        small
                                        label="邀请"
                                        onPress={() =>
                                            w.submitPlanAction({
                                                kind: 'invite',
                                                userId: friend.id,
                                            })
                                        }
                                    />
                                </View>
                            ))
                        ))}
                </>
            )}
        </Panel>
    )
}

export function Details(props: DetailProps) {
    const { workspace: w, plan, userId } = props
    const permissions = planPermissions(plan, userId)
    const weather = usePlanWeather(plan, w.api)
    const [edit, setEdit] = useState(false)
    const [pending, setPending] = useState<'completed' | 'cancelled' | 'archived'>()
    const transition = (status: 'discussing' | 'completed' | 'cancelled' | 'archived') =>
        w.submitPlanAction({ kind: 'transition', status })
    if (edit && permissions.edit)
        return <ScheduleForm workspace={w} plan={plan} close={() => setEdit(false)} />
    return (
        <>
            <Summary plan={plan} role={plan.ownerId === userId ? '我发起的' : '饭局安排'} />
            {!!plan.mealPlace?.address && (
                <Text selectable style={styles.muted}>
                    {plan.mealPlace.address}
                </Text>
            )}
            {plan.mealPlace?.coordinates && plan.mealAt && !plan.outcome && (
                <Text style={[styles.accent, { minHeight: 21 }]}>
                    {weather && 'forecast' in weather ? formatWeatherSummary(weather.forecast) : ''}
                </Text>
            )}
            <View style={styles.wrap}>
                {permissions.respond && (
                    <>
                        <Action
                            label="接受邀请"
                            onPress={() =>
                                w.submitPlanAction({ kind: 'respond', response: 'accepted' })
                            }
                        />
                        <Action
                            label="拒绝"
                            variant="danger-soft"
                            onPress={() =>
                                w.submitPlanAction({ kind: 'respond', response: 'declined' })
                            }
                        />
                    </>
                )}
                {permissions.edit && <Action label="编辑安排" onPress={() => setEdit(true)} />}
                {permissions.discuss && (
                    <Action
                        label="开启地点协商"
                        variant="secondary"
                        onPress={() => transition('discussing')}
                    />
                )}
                <Action label="刷新" variant="ghost" onPress={() => w.showPlan(plan.id)} />
            </View>
            {(permissions.vote || plan.options.length > 0) && <Voting {...props} />}
            {plan.members && <Members {...props} />}
            {(permissions.edit || permissions.archive) && (
                <Panel title="管理饭局">
                    {pending ? (
                        <>
                            <Text style={styles.body}>
                                确认将「{plan.title}」设为{PLAN_STATUS_LABELS[pending]}？
                            </Text>
                            <Action
                                label="确认"
                                variant={pending === 'cancelled' ? 'danger' : 'primary'}
                                onPress={async () => {
                                    await transition(pending)
                                    setPending(undefined)
                                }}
                            />
                            <Action
                                label="返回"
                                variant="ghost"
                                onPress={() => setPending(undefined)}
                            />
                        </>
                    ) : (
                        <View style={styles.wrap}>
                            {permissions.complete && (
                                <Action
                                    label="标记完成"
                                    variant="secondary"
                                    onPress={() => setPending('completed')}
                                />
                            )}
                            {permissions.edit && (
                                <Action
                                    label="取消饭局"
                                    variant="danger-soft"
                                    onPress={() => setPending('cancelled')}
                                />
                            )}
                            {permissions.archive && (
                                <Action
                                    label="归档"
                                    variant="secondary"
                                    onPress={() => setPending('archived')}
                                />
                            )}
                        </View>
                    )}
                </Panel>
            )}
        </>
    )
}
