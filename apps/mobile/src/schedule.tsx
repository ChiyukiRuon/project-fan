import { useState } from 'react'
import { Platform, Text, View } from 'react-native'
import DateTimePicker from './date-picker'
import { device } from './device'
import { PressableFeedback } from 'heroui-native'
import { FriendPicker } from './invitations'
import { PlaceField } from './places'
import type { Place, PlanDetail } from '@fan/contracts'
import { clockTime, offsets } from '@fan/core'
import { useSchedule, type WorkspaceState } from '@fan/hooks'
import { ErrorToast, Action, Field, Panel, Sheet, styles } from './ui'

function TimeField({
    label,
    value,
    change,
    required,
    zone,
}: {
    label: string
    value: string
    change: (v: string) => void
    required?: boolean
    zone: string
}) {
    const [mode, setMode] = useState<'date' | 'time'>()
    const wallTime = value || clockTime(new Date(Date.now() + 3600000).toISOString(), zone)
    const date = new Date(wallTime + 'Z')
    function select(next: Date) {
        change(next.toISOString().slice(0, 16))
    }
    return (
        <View style={styles.stack}>
            <Text style={styles.body}>{label}</Text>
            <View style={styles.wrap}>
                <Action
                    variant="secondary"
                    label={value.slice(0, 10) || '选择日期'}
                    onPress={() => setMode('date')}
                />
                <Action
                    variant="secondary"
                    label={value.slice(11) || '选择时间'}
                    onPress={() => setMode('time')}
                />
                {!!value && !required && (
                    <Action
                        small
                        variant="ghost"
                        label="清除"
                        onPress={() => {
                            setMode(undefined)
                            change('')
                        }}
                    />
                )}
            </View>
            {mode &&
                (Platform.OS === 'ios' ? (
                    <>
                        <DateTimePicker
                            timeZoneName="UTC"
                            mode="datetime"
                            display="spinner"
                            themeVariant="light"
                            value={date}
                            onValueChange={(_, next) => select(next)}
                        />
                        <Action
                            label="完成"
                            small
                            variant="secondary"
                            onPress={() => {
                                select(date)
                                setMode(undefined)
                            }}
                        />
                    </>
                ) : (
                    <DateTimePicker
                        timeZoneName="UTC"
                        key={mode}
                        mode={mode}
                        value={date}
                        is24Hour
                        onDismiss={() => setMode(undefined)}
                        onValueChange={(_, next) => {
                            select(next)
                            setMode(mode === 'date' && !value ? 'time' : undefined)
                        }}
                    />
                ))}
        </View>
    )
}

export function ScheduleForm({
    workspace: w,
    plan,
    close,
}: {
    workspace: WorkspaceState
    plan?: PlanDetail
    close?: () => void
}) {
    const [inviteeIds, setInviteeIds] = useState<string[]>([])
    const [optionId, setOptionId] = useState<string>()
    const [zones, setZones] = useState(false)
    const [meeting, setMeeting] = useState(!!plan)
    const [title, setTitle] = useState('')
    const [mealPlace, setMealPlace] = useState<Place | undefined>(plan?.mealPlace ?? undefined)
    const schedule = useSchedule(plan, device.offsetMinutes)
    const changed = !!optionId || mealPlace !== (plan?.mealPlace ?? undefined)
    const invalid =
        schedule.invalidOrder ||
        (!plan && !title.trim()) ||
        Boolean(plan && ((!changed && !schedule.changed) || (plan.mealPlace && !mealPlace))) ||
        [mealPlace, schedule.place].some((p) => p && !p.placeName.trim())
    async function save() {
        if (!plan)
            return w.createPlan({ title: title.trim(), mealPlace, inviteeIds, ...schedule.values })
        if (
            await w.submitPlanAction({
                kind: 'setSchedule',
                ...(schedule.changed && schedule.changes),
                optionId,
                mealPlace: changed && !optionId ? mealPlace : undefined,
            })
        )
            close?.()
    }
    return (
        <Panel title={plan ? '编辑安排' : undefined}>
            {!plan && (
                <Field
                    label="饭局名称"
                    placeholder="例如，周五下班聚餐"
                    maxLength={100}
                    value={title}
                    onChange={setTitle}
                />
            )}
            <PlaceField
                workspace={w}
                label="用餐地点"
                value={mealPlace}
                change={(place) => {
                    setOptionId(undefined)
                    setMealPlace(place)
                }}
            />
            {plan?.options
                .filter((item) => item.id !== plan.selectedOptionId)
                .map((item) => (
                    <PressableFeedback
                        key={item.id}
                        onPress={() => {
                            setOptionId(item.id)
                            setMealPlace({
                                placeName: item.placeName,
                                address: item.address ?? undefined,
                                coordinates: item.coordinates ?? undefined,
                                reference: item.reference ?? undefined,
                            })
                        }}
                    >
                        <Text style={optionId === item.id ? styles.accent : styles.muted}>
                            选用候选地点 · {item.placeName} · {item.votes} 票
                        </Text>
                        {!!item.address && <Text style={styles.caption}>{item.address}</Text>}
                    </PressableFeedback>
                ))}
            <Action
                variant="secondary"
                label={'时区 · GMT' + schedule.timeZone}
                onPress={() => setZones(true)}
            />
            {zones && (
                <Sheet title="时区" close={() => setZones(false)}>
                    {(offsets.includes(schedule.timeZone)
                        ? offsets
                        : [schedule.timeZone, ...offsets]
                    ).map((offset) => (
                        <Action
                            key={offset}
                            variant={offset === schedule.timeZone ? 'primary' : 'ghost'}
                            label={'GMT' + offset}
                            onPress={() => {
                                schedule.setTimeZone(offset)
                                setZones(false)
                            }}
                        />
                    ))}
                </Sheet>
            )}
            <TimeField
                zone={schedule.timeZone}
                label="用餐时间"
                value={schedule.meal}
                change={schedule.setMeal}
                required={!!plan?.mealAt}
            />
            {!plan && (
                <Action
                    variant="ghost"
                    label={meeting ? '收起集合安排' : '添加集合安排'}
                    onPress={() => setMeeting(!meeting)}
                />
            )}
            {meeting && (
                <>
                    <TimeField
                        zone={schedule.timeZone}
                        label="集合时间"
                        value={schedule.meet}
                        change={schedule.setMeet}
                    />
                    <PlaceField
                        workspace={w}
                        label="集合地点"
                        value={schedule.place}
                        change={schedule.setPlace}
                    />
                </>
            )}
            {!plan && w.friends.length > 0 && (
                <FriendPicker friends={w.friends} selected={inviteeIds} confirm={setInviteeIds} />
            )}
            {schedule.invalidOrder && <ErrorToast message="集合时间不能晚于用餐时间" />}
            <Action label={plan ? '保存安排' : '发起饭局'} disabled={invalid} onPress={save} />
            {close && <Action variant="ghost" label="放弃编辑" onPress={close} />}
        </Panel>
    )
}
