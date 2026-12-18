import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Accordion, Card, Chip, Separator, Surface, useToast } from 'heroui-native'
import { CalendarPlus, History } from 'lucide-react-native'
import type { Place, PlanAction, PlanDetail } from '@fan/contracts'
import {
    PLAN_STATUS_LABELS,
    formatPlanTime,
    formatPlanEventAction,
    planCalendarEvent,
    resolveMemberName,
    planPermissions,
    type PlanHistoryProps,
} from '@fan/core'
import { colors, radius, spacing } from '@fan/design-tokens'
import type { WorkspaceState } from '@fan/hooks'
import { Action, Panel, Sheet, styles } from './ui'
import { PushControl, type PushState } from './push'
import { device } from './device'
import { PlaceField } from './places'
import { ScheduleForm } from './schedule'
import { Invite } from './invitations'
import { PlanPhotos } from './plan-photos'
import { Members } from './members'
import { Arrangements, TitleRow, Weather } from './plan-cards'

type DetailProps = { workspace: WorkspaceState; plan: PlanDetail; userId: string }

function Voting({ workspace: w, plan, userId }: DetailProps) {
    const [proposal, setProposal] = useState<Place>()
    const [pending, setPending] = useState<{
        name: string
        action: Extract<PlanAction, { kind: 'confirm' }>
    }>()
    const { vote, confirm } = planPermissions(plan, userId)
    const canSelect = confirm && !plan.selectedOptionId
    async function propose() {
        if (proposal && (await w.submitPlanAction({ kind: 'propose', places: [proposal] })))
            setProposal(undefined)
    }
    return (
        <Panel title="候选地点">
            {plan.options.map((option, index) => (
                <View key={option.id} style={styles.stack}>
                    {index > 0 && (
                        <Separator thickness={1} style={{ backgroundColor: colors.line }} />
                    )}
                    <Text style={styles.body}>
                        {option.placeName} · {option.votes} 票
                    </Text>
                    {!!option.address && <Text style={styles.muted}>{option.address}</Text>}
                    {(vote || canSelect) && (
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
                            {canSelect && (
                                <Action
                                    small
                                    variant="outline"
                                    label="选定这里"
                                    onPress={() =>
                                        setPending({
                                            name: option.placeName,
                                            action: { kind: 'confirm', optionId: option.id },
                                        })
                                    }
                                />
                            )}
                        </View>
                    )}
                </View>
            ))}
            {(vote || confirm) && (
                <>
                    <PlaceField
                        workspace={w}
                        label="提议地点"
                        value={proposal}
                        change={setProposal}
                    />
                    {vote && (
                        <Action
                            variant="secondary"
                            label="提交提议"
                            disabled={!proposal?.placeName.trim()}
                            onPress={propose}
                        />
                    )}
                    {confirm && (
                        <Action
                            label="直接确定地点"
                            disabled={!proposal?.placeName.trim()}
                            onPress={() => {
                                if (proposal)
                                    setPending({
                                        name: proposal.placeName,
                                        action: { kind: 'confirm', mealPlace: proposal },
                                    })
                            }}
                        />
                    )}
                    {pending && (
                        <Sheet
                            title="确定用餐地点"
                            close={() => setPending(undefined)}
                            error={w.error}
                        >
                            <Text style={styles.body}>确定在「{pending.name}」用餐？</Text>
                            <Action
                                label="确定地点"
                                onPress={async () => {
                                    if (await w.submitPlanAction(pending.action))
                                        setPending(undefined)
                                }}
                            />
                        </Sheet>
                    )}
                </>
            )}
        </Panel>
    )
}

const timeline = StyleSheet.create({
    event: { flexDirection: 'row', gap: spacing.small },
    dot: {
        width: 10,
        height: 10,
        marginTop: 6,
        borderRadius: radius.pill,
        backgroundColor: colors.accentRing,
    },
    line: {
        position: 'absolute',
        left: 4,
        top: 16,
        bottom: -6,
        width: 2,
        backgroundColor: colors.line,
    },
})

function HistoryEvents({ plan, resolveName }: PlanHistoryProps) {
    const events = plan.history?.slice().reverse() ?? []
    return events.map((event, index) => {
        const last = index === events.length - 1
        return (
            <Surface
                key={event.version}
                variant="transparent"
                style={[styles.transparent, timeline.event]}
            >
                <View>
                    <View
                        style={[timeline.dot, index === 0 && { backgroundColor: colors.accent }]}
                    />
                    {!last && <View style={timeline.line} />}
                </View>
                <View style={[styles.grow, !last && { paddingBottom: spacing.md }]}>
                    <Text style={styles.body}>
                        <Text style={{ fontWeight: '600' }}>{resolveName(event.actorId)}</Text>
                        {formatPlanEventAction(event, plan.members, resolveName)}
                    </Text>
                    <Text style={styles.caption}>{formatPlanTime(event.createdAt)}</Text>
                </View>
            </Surface>
        )
    })
}

function PlanHistory({ plan, resolveName }: PlanHistoryProps) {
    const { history } = plan
    if (!history?.length) return null
    return (
        <Accordion selectionMode="single" style={[styles.card, { padding: 0 }]}>
            <Accordion.Item value="history">
                <Accordion.Trigger
                    style={[
                        styles.row,
                        { paddingHorizontal: 16, backgroundColor: colors.surfaceMuted },
                    ]}
                >
                    <History size={19} color={colors.accent} />
                    <Card.Title style={styles.grow}>饭局动态</Card.Title>
                    <Chip
                        size="sm"
                        style={{ alignSelf: 'center', backgroundColor: colors.accentSoft }}
                    >
                        <Chip.Label style={styles.accent}>{history.length} 条</Chip.Label>
                    </Chip>
                    <Accordion.Indicator iconProps={{ size: 22, color: colors.accent }} />
                </Accordion.Trigger>
                <Accordion.Content style={{ paddingHorizontal: 16, paddingVertical: spacing.md }}>
                    <HistoryEvents plan={plan} resolveName={resolveName} />
                </Accordion.Content>
            </Accordion.Item>
        </Accordion>
    )
}

export function Details(props: DetailProps & { push: PushState }) {
    const { workspace: w, plan, userId } = props
    const permissions = planPermissions(plan, userId)
    const calendarEvent = planCalendarEvent(plan)
    const { toast } = useToast()
    const [inviting, setInviting] = useState(false)
    const resolve = (id: string) => resolveMemberName(id, w.profile!, w.friends, plan.members)
    const [edit, setEdit] = useState(false)
    const [pending, setPending] = useState<'completed' | 'cancelled' | 'archived'>()
    const transition = (status: 'discussing' | 'completed' | 'cancelled' | 'archived') =>
        w.submitPlanAction({ kind: 'transition', status })
    return (
        <>
            <TitleRow plan={plan} />
            <Text style={styles.muted}>{resolve(plan.ownerId)} 发起</Text>
            <Arrangements plan={plan} routeMode={w.profile!.preferredRouteMode} />
            {calendarEvent && (
                <Action
                    variant="secondary"
                    icon={<CalendarPlus size={18} color={colors.accentText} />}
                    label="添加到日历"
                    onPress={async () => {
                        try {
                            await device.openCalendarEvent(calendarEvent)
                        } catch {
                            toast.show({
                                variant: 'danger',
                                label: '无法打开日历，请重试',
                                placement: 'top',
                            })
                        }
                    }}
                />
            )}
            {plan.status === 'confirmed' &&
                plan.response === 'accepted' &&
                plan.mealAt &&
                Date.parse(plan.mealAt) > Date.now() && (
                    <PushControl push={props.push} planId={plan.id} />
                )}
            <Weather detail plan={plan} api={w.api} />
            {plan.response === 'accepted' && (permissions.uploadPhoto || !!plan.photos?.length) && (
                <PlanPhotos
                    plan={plan}
                    upload={permissions.uploadPhoto ? w.uploadPlanPhoto : undefined}
                    resolveName={resolve}
                />
            )}
            <Members
                workspace={w}
                plan={plan}
                onInvite={permissions.invite ? () => setInviting(true) : undefined}
            />
            {edit && permissions.edit && (
                <Sheet title="编辑饭局" close={() => setEdit(false)} error={w.error}>
                    <ScheduleForm
                        key={plan.version}
                        workspace={w}
                        plan={plan}
                        close={() => setEdit(false)}
                    />
                </Sheet>
            )}
            {inviting && permissions.invite && (
                <Invite workspace={w} plan={plan} close={() => setInviting(false)} />
            )}
            {(permissions.respond || permissions.discuss) && (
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
                    {permissions.discuss && (
                        <Action
                            label="开启地点协商"
                            variant="secondary"
                            onPress={() => transition('discussing')}
                        />
                    )}
                </View>
            )}
            {!plan.mealPlace &&
                (permissions.vote || permissions.confirm || plan.options.length > 0) && (
                    <Voting {...props} />
                )}
            <PlanHistory plan={plan} resolveName={resolve} />
            {(permissions.edit || permissions.archive) && (
                <Panel title="管理饭局">
                    {pending ? (
                        <>
                            <Text style={styles.body}>
                                确认将「{plan.title}」设为{PLAN_STATUS_LABELS[pending]}？
                                {pending === 'cancelled'
                                    ? '所有邀请和待发提醒将失效。'
                                    : pending === 'completed'
                                      ? '结束后将移入历史饭局，归档前仍可补传照片。'
                                      : '归档后仅可查看和保存已有照片。'}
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
                            {permissions.edit && (
                                <Action label="编辑安排" onPress={() => setEdit(true)} />
                            )}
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
