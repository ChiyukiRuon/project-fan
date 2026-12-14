import { useEffect, useRef, useState } from 'react'
import { Button, Card, Fieldset, ToggleButton, ToggleButtonGroup, Typography } from '@heroui/react'
import { LocateFixed, MapPin, Route } from 'lucide-react'
import type { Client, PlaceClient } from '@fan/client'
import { routeModes } from '@fan/contracts'
import type { Place, RouteMode, TravelRequest, TravelTime } from '@fan/contracts'
import { formatTravelDuration, getErrorText } from '@fan/core'
import { usePlaceSearch, useTravelTimes } from '@fan/hooks'
import { Avatar, ErrorBanner, ModalBody, ModalFooter, ModalSheet } from '../../../ui'
import { browserPosition, PlaceField } from '../../places'
import { travelModes } from '../components/travel-modes'
import styles from './plan-travel-times.module.css'

interface TravelPlaceProps {
    api: PlaceClient
    label: string
    value?: Place
    onChange: (place?: Place) => void
}

function TravelPlace({ api, label, value, onChange }: TravelPlaceProps) {
    const { search, clear, results, status } = usePlaceSearch(api)
    const keyword = value?.coordinates ? '' : value?.placeName.trim()
    useEffect(() => {
        clear()
        if (!keyword) return
        const timer = window.setTimeout(() => void search({ keyword: keyword.slice(0, 100) }), 450)
        return () => window.clearTimeout(timer)
    }, [clear, keyword, search])

    return (
        <div className={styles.field}>
            <PlaceField api={api} label={label} value={value} onChange={onChange} />
            {value?.coordinates && value.address && (
                <Typography.Paragraph className={styles.hint}>{value.address}</Typography.Paragraph>
            )}
            {keyword && (
                <div className={styles.suggestions}>
                    {results.slice(0, 5).map((place, index) => (
                        <Button
                            variant="ghost"
                            key={index}
                            type="button"
                            onPress={() => onChange(place)}
                        >
                            <strong>{place.placeName}</strong>
                            {place.address && <span>{place.address}</span>}
                        </Button>
                    ))}
                    {status !== 'success' && (
                        <Typography.Paragraph className={styles.hint} role="status">
                            {status === 'error'
                                ? '搜索暂不可用，请稍后重试'
                                : status === 'empty'
                                  ? '未找到地点，请补充城市或在地图上选点'
                                  : '正在搜索地点…'}
                        </Typography.Paragraph>
                    )}
                </div>
            )}
        </div>
    )
}

export interface TravelEditorProps {
    open: boolean
    api: PlaceClient
    destination: Place
    existing?: TravelTime
    saving: boolean
    update: (input: TravelRequest | null) => Promise<void>
    onClose: () => void
}

export function TravelEditor({ open, ...props }: TravelEditorProps) {
    return (
        <ModalSheet
            open={open}
            title="计算行程时间"
            onClose={() => {
                if (!props.saving) props.onClose()
            }}
        >
            <TravelEditorContent {...props} />
        </ModalSheet>
    )
}

function TravelEditorContent({
    api,
    destination,
    existing,
    saving,
    update,
    onClose,
}: Omit<TravelEditorProps, 'open'>) {
    const [mode, setMode] = useState<RouteMode>(existing?.mode ?? 'driving')
    const [origin, setOrigin] = useState<Place>()
    const [target, setTarget] = useState<Place | undefined>(destination)
    const [locating, setLocating] = useState(false)
    const [error, setError] = useState('')
    const pending = useRef<AbortController | null>(null)
    useEffect(() => () => pending.current?.abort(), [])

    async function locate() {
        const controller = new AbortController()
        pending.current = controller
        setError('')
        setLocating(true)
        setOrigin(undefined)
        try {
            const gps = await browserPosition(controller.signal)
            controller.signal.throwIfAborted()
            const coordinates = await api.convertGps(gps)
            if (!controller.signal.aborted) setOrigin({ placeName: '当前位置', coordinates })
        } catch {
            if (!controller.signal.aborted)
                setError(
                    window.isSecureContext
                        ? '定位失败，请检查定位权限或输入出发地址'
                        : '当前页面无法定位，请使用 HTTPS 或输入出发地址',
                )
        } finally {
            if (!controller.signal.aborted) setLocating(false)
        }
    }

    async function save(input: TravelRequest | null) {
        setError('')
        try {
            await update(input)
            onClose()
        } catch (err) {
            setError(
                err instanceof Error && err.message === 'environment_unavailable'
                    ? '路线服务暂不可用，请稍后重试'
                    : getErrorText(err),
            )
        }
    }

    return (
        <>
            <ModalBody>
                <Fieldset className={styles.editor} disabled={saving}>
                    <div className={styles.field}>
                        <TravelPlace
                            label="出发地址"
                            api={api}
                            value={origin}
                            onChange={(place) => {
                                pending.current?.abort()
                                setLocating(false)
                                setError('')
                                setOrigin(place)
                            }}
                        />
                        <Button
                            className={styles.locate}
                            size="sm"
                            variant="ghost"
                            isDisabled={locating}
                            onPress={locate}
                        >
                            <LocateFixed size={15} />
                            {locating ? '正在定位…' : '使用当前位置'}
                        </Button>
                    </div>
                    {destination.coordinates ? (
                        <div className={styles.destination}>
                            <MapPin size={16} aria-hidden="true" />
                            <div>
                                <strong>{destination.placeName}</strong>
                                {destination.address && (
                                    <Typography.Paragraph className={styles.hint}>
                                        {destination.address}
                                    </Typography.Paragraph>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className={styles.field}>
                            <TravelPlace
                                label="确认用餐地点"
                                api={api}
                                value={target}
                                onChange={setTarget}
                            />
                            <Typography.Paragraph className={styles.hint}>
                                饭局地点没有坐标，请选中对应位置，仅用于本次计算。
                            </Typography.Paragraph>
                        </div>
                    )}
                    <ToggleButtonGroup
                        className={styles.modes}
                        fullWidth
                        isDetached
                        selectionMode="single"
                        disallowEmptySelection
                        isDisabled={saving}
                        aria-label="交通方式"
                        selectedKeys={[mode]}
                        onSelectionChange={(keys) => {
                            const next = routeModes.find((option) => keys.has(option))
                            if (next) setMode(next)
                        }}
                    >
                        {routeModes.map((option) => {
                            const { label, Icon } = travelModes[option]
                            return (
                                <ToggleButton variant="ghost" key={option} id={option}>
                                    <Icon size={19} aria-hidden="true" />
                                    {label}
                                </ToggleButton>
                            )
                        })}
                    </ToggleButtonGroup>
                    <Typography.Paragraph className={styles.hint}>
                        选择搜索结果或地图点位后计算。成员可见交通方式与预计用时，出发地址不会共享。
                    </Typography.Paragraph>
                    <ErrorBanner message={error} />
                </Fieldset>
            </ModalBody>
            <ModalFooter>
                {existing && (
                    <Button variant="ghost" isDisabled={saving} onPress={() => void save(null)}>
                        移除我的行程时间
                    </Button>
                )}
                <Button
                    isDisabled={!origin?.coordinates || !target?.coordinates || saving}
                    onPress={() => {
                        if (!origin?.coordinates || !target?.coordinates) return
                        void save({
                            mode,
                            origin: origin.coordinates,
                            destination: destination.coordinates ? undefined : target.coordinates,
                        })
                    }}
                >
                    {saving ? '处理中…' : '计算行程'}
                </Button>
            </ModalFooter>
        </>
    )
}

interface PlanTravelTimesProps {
    api: Client
    planId: string
    optionId: string
    destination: Place
    userId: string
}

export function PlanTravelTimes({
    api,
    planId,
    optionId,
    destination,
    userId,
}: PlanTravelTimesProps) {
    const [open, setOpen] = useState(false)
    const { times, saving, update, syncError } = useTravelTimes(api, planId, optionId)
    const mine = times.find((item) => item.userId === userId)

    return (
        <Card
            render={(props) => <section {...props} />}
            className={styles.card}
            aria-label="行程时间"
        >
            <div className={styles.header}>
                <Typography.Heading level={4}>
                    <Route size={17} aria-hidden="true" />
                    行程时间
                </Typography.Heading>
                <Button size="sm" variant="secondary" onPress={() => setOpen(true)}>
                    {mine ? '更新行程' : '计算行程'}
                </Button>
            </div>
            <ErrorBanner message={syncError} />
            {times.map((item) => {
                const { label, Icon } = travelModes[item.mode]
                const name = item.userId === userId ? '我' : item.displayName
                return (
                    <div className={styles.row} key={item.userId}>
                        <Avatar name={item.displayName} avatarUrl={item.avatarUrl} size="sm" />
                        <div className={styles.person}>
                            <strong>{name}</strong>
                            <time dateTime={item.updatedAt}>
                                {new Date(item.updatedAt).toLocaleString('zh-CN', {
                                    month: 'numeric',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                })}{' '}
                                更新
                            </time>
                        </div>
                        <span className={styles.mode}>
                            <Icon size={15} />
                            {label}
                        </span>
                        <strong className={styles.duration}>
                            {formatTravelDuration(item.durationSeconds)}
                        </strong>
                    </div>
                )
            })}
            <TravelEditor
                open={open}
                api={api}
                destination={destination}
                existing={mine}
                saving={saving}
                update={update}
                onClose={() => setOpen(false)}
            />
        </Card>
    )
}
