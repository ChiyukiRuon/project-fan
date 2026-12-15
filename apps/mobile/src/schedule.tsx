import { useState } from 'react'
import { Platform, Text, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { Button, PressableFeedback } from 'heroui-native'
import type { Place, PlanDetail } from '@fan/contracts'
import { clockTime, offsetString } from '@fan/core'
import { usePlaceSearch, useSchedule, type WorkspaceState } from '@fan/hooks'
import { Action, Field, Panel, styles } from './ui'

function TimeField({
    label,
    value,
    change,
    required,
}: {
    label: string
    value: string
    change: (v: string) => void
    required?: boolean
}) {
    const [mode, setMode] = useState<'date' | 'time'>()
    const date = value ? new Date(value) : new Date(Date.now() + 3600000)
    function select(next: Date) {
        change(clockTime(next.toISOString(), offsetString(-next.getTimezoneOffset())))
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

export function PlaceField({
    workspace,
    label,
    value,
    change,
}: {
    workspace: WorkspaceState
    label: string
    value?: Place
    change: (p?: Place) => void
}) {
    const search = usePlaceSearch(workspace.api)
    const keyword = value?.placeName ?? ''
    return (
        <View style={styles.stack}>
            <Field
                label={label}
                value={keyword}
                placeholder="可直接填店名或搜索地点"
                onChange={(text) => {
                    search.clear()
                    change(text ? { placeName: text } : undefined)
                }}
            />
            {!!value?.address && <Text style={styles.muted}>{value.address}</Text>}
            {!!keyword.trim() && !value?.coordinates && (
                <Button
                    variant="secondary"
                    size="sm"
                    onPress={() => void search.search({ keyword: keyword.trim() })}
                >
                    搜索地点
                </Button>
            )}
            {search.status === 'error' || search.status === 'empty' ? (
                <Text style={styles.muted}>未找到地点，可直接使用填写的名称。</Text>
            ) : null}
            {search.results.slice(0, 5).map((place, index) => (
                <PressableFeedback
                    key={index}
                    onPress={() => {
                        change(place)
                        search.clear()
                    }}
                >
                    <Text style={styles.accent}>{place.placeName}</Text>
                    <Text style={styles.muted}>{place.address}</Text>
                </PressableFeedback>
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
    const [title, setTitle] = useState('')
    const [mealPlace, setMealPlace] = useState<Place | undefined>(plan?.mealPlace ?? undefined)
    const schedule = useSchedule(plan)
    const changed = mealPlace !== (plan?.mealPlace ?? undefined)
    const invalid =
        schedule.invalidOrder ||
        (!plan && !title.trim()) ||
        Boolean(plan && ((!changed && !schedule.changed) || (plan.mealPlace && !mealPlace))) ||
        [mealPlace, schedule.place].some((p) => p && !p.placeName.trim())
    async function save() {
        if (!plan) return w.createPlan({ title: title.trim(), mealPlace, ...schedule.values })
        if (
            await w.submitPlanAction({
                kind: 'setSchedule',
                ...schedule.changes,
                mealPlace: changed ? mealPlace : undefined,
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
            <Text style={styles.muted}>GMT{schedule.timeZone} · 时间与地点可稍后确定</Text>
            <TimeField
                label="用餐时间"
                value={schedule.meal}
                change={schedule.setMeal}
                required={!!plan?.mealAt}
            />
            <PlaceField workspace={w} label="用餐地点" value={mealPlace} change={setMealPlace} />
            <TimeField label="集合时间" value={schedule.meet} change={schedule.setMeet} />
            <PlaceField
                workspace={w}
                label="集合地点"
                value={schedule.place}
                change={schedule.setPlace}
            />
            {schedule.invalidOrder && <Text style={styles.error}>集合时间不能晚于用餐时间</Text>}
            <Action label={plan ? '保存安排' : '发起饭局'} disabled={invalid} onPress={save} />
            {close && <Action variant="ghost" label="放弃编辑" onPress={close} />}
        </Panel>
    )
}
