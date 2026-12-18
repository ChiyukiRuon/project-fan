import { useRef, useState, type ReactNode } from 'react'
import { Button, Card, Modal, Spinner, Typography } from '@heroui/react'
import { CircleDot, LocateFixed, MapPin, Route, Trash2 } from 'lucide-react'
import type { Client, PlaceClient } from '@fan/client'
import type { Place, RouteMode, TravelRequest, TravelTime } from '@fan/contracts'
import { formatDistance, formatRouteDuration, formatTravelDuration } from '@fan/core'
import { usePlaceSuggestions, useTravelRoutes, useTravelTimes } from '@fan/hooks'
import { Avatar, ErrorBanner, useDelayedFlag } from '../../../ui'
import { browserPosition, PlaceField } from '../../places'
import { TravelMap } from './travel-map'
import { TravelModePicker } from '../components/travel-mode-picker'
import { travelModes } from '../components/travel-modes'
import styles from './plan-travel-times.module.css'

interface TravelPlaceProps {
    children?: ReactNode
    api: PlaceClient
    label: string
    value?: Place
    onChange: (place?: Place) => void
}

function TravelPlace({ api, label, value, onChange, children }: TravelPlaceProps) {
    const { keyword, results, status } = usePlaceSuggestions(api, value)
    const loading = useDelayedFlag(status === 'loading')
    return (
        <div className={styles.field}>
            <div className={styles.stop}>
                {children ? <CircleDot size={16} /> : <MapPin size={16} />}
                <PlaceField compact api={api} label={label} value={value} onChange={onChange}>
                    {children}
                </PlaceField>
            </div>
            {keyword && (
                <div className={styles.suggestions}>
                    {results.map((place, index) => (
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
                    {(loading || status === 'error' || status === 'empty') && (
                        <Typography.Paragraph className={styles.hint} role="status">
                            {status === 'error'
                                ? '搜索暂不可用，请稍后重试'
                                : status === 'empty'
                                  ? '未找到地点，请补充城市名或在地图上选点'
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
    api: Client
    destination: Place
    meeting?: boolean
    preferredMode: RouteMode
    existing?: TravelTime
    saving: boolean
    update: (input: TravelRequest | null) => Promise<void>
    onClose: () => void
}

export function TravelEditor({ open, ...props }: TravelEditorProps) {
    return (
        <Modal.Backdrop
            isOpen={open}
            onOpenChange={(next) => {
                if (!next && !props.saving) props.onClose()
            }}
        >
            <Modal.Container className={styles.container} placement="center" size="full">
                <Modal.Dialog className={styles.page}>
                    <TravelEditorContent {...props} />
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    )
}

type Preview = ReturnType<typeof useTravelRoutes>

function RouteCards({
    travel,
    saving,
    choose,
}: {
    travel: Preview
    saving: boolean
    choose: (value: TravelRequest) => void
}) {
    const { routes, index, mode } = travel
    const track = useRef<HTMLDivElement>(null)
    const drag = useRef<number | null>(null)
    function stride(el: HTMLDivElement) {
        return routes.length > 1
            ? (el.scrollWidth - el.clientWidth) / (routes.length - 1)
            : el.clientWidth
    }
    function go(i: number) {
        const el = track.current
        if (!el || !routes[i]) return
        el.scrollTo({
            left: i * stride(el),
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
        })
    }
    return (
        <div
            className={styles.carousel}
            role="region"
            aria-label="路线方案"
            onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    e.preventDefault()
                    go(index + (e.key === 'ArrowLeft' ? -1 : 1))
                }
            }}
        >
            <div
                ref={track}
                className={styles.track}
                onScroll={({ currentTarget: el }) =>
                    travel.select(Math.round(el.scrollLeft / stride(el)))
                }
                onPointerDown={(e) => {
                    if (e.pointerType !== 'mouse' || (e.target as HTMLElement).closest('button'))
                        return
                    drag.current = e.clientX
                    e.currentTarget.setPointerCapture(e.pointerId)
                }}
                onPointerCancel={() => {
                    drag.current = null
                }}
                onPointerUp={(e) => {
                    if (drag.current === null) return
                    const dx = e.clientX - drag.current
                    drag.current = null
                    if (Math.abs(dx) > 32) go(index + (dx < 0 ? 1 : -1))
                }}
            >
                {routes.map((route, i) => (
                    <div className={styles.slide} key={route.routeId ?? i}>
                        <Card
                            className={styles.details}
                            aria-label={'方案 ' + (i + 1)}
                            inert={index !== i}
                        >
                            <div className={styles.person}>
                                <div className={styles.estimate}>
                                    <strong>{formatRouteDuration(route.durationSeconds)}</strong>
                                    <span>{formatDistance(route.distanceMeters)}</span>
                                </div>
                                <p title={route.summary}>
                                    {route.summary ??
                                        travelModes[mode].label + ' · 方案 ' + (i + 1)}
                                </p>
                            </div>
                            <Button
                                size="sm"
                                isDisabled={saving}
                                onPress={() => {
                                    const input = travel.requestFor(i)
                                    if (input) choose(input)
                                }}
                            >
                                {saving ? '保存中' : '选这条'}
                            </Button>
                        </Card>
                    </div>
                ))}
            </div>
            {routes.length > 1 && (
                <div className={styles.dots}>
                    {routes.map((route, i) => (
                        <Button
                            key={route.routeId}
                            isIconOnly
                            variant="ghost"
                            aria-label={
                                '方案 ' +
                                (i + 1) +
                                '，' +
                                formatRouteDuration(route.durationSeconds)
                            }
                            aria-pressed={index === i}
                            onPress={() => go(i)}
                        >
                            <span />
                        </Button>
                    ))}
                </div>
            )}
        </div>
    )
}

function TravelEditorContent({
    api,
    destination,
    meeting,
    preferredMode,
    existing,
    saving,
    update,
    onClose,
}: Omit<TravelEditorProps, 'open'>) {
    const travel = useTravelRoutes(api, destination, existing?.mode ?? preferredMode)
    const { target, map, routes, index, error } = travel
    const panel = useRef<HTMLDivElement>(null)
    const loading = useDelayedFlag(travel.loading)
    const locating = useDelayedFlag(travel.locating)
    const [removing, setRemoving] = useState(false)
    const waiting = useDelayedFlag(saving)
    const targetLabel = meeting ? '集合地点' : '用餐地点'

    async function save(value: TravelRequest | null) {
        if (saving) return
        setRemoving(!value)
        try {
            await update(value)
            onClose()
        } catch (err) {
            travel.failed(err)
        }
    }

    return (
        <>
            <TravelMap scene={map} panel={panel} index={index} />
            <div className={styles.sheet} ref={panel}>
                <Modal.Header className={styles.bar}>
                    {existing && (
                        <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            isDisabled={waiting}
                            aria-label="移除我的行程时间"
                            onPress={() => void save(null)}
                        >
                            {waiting && removing ? <Spinner size="sm" /> : <Trash2 size={16} />}
                        </Button>
                    )}
                    <Modal.Heading className={styles.title}>计算行程时间</Modal.Heading>
                    <Modal.CloseTrigger className={styles.close} aria-label="关闭" />
                </Modal.Header>
                <Modal.Body className={styles.editor}>
                    <TravelModePicker
                        compact
                        label="交通方式"
                        value={travel.mode}
                        onChange={travel.changeMode}
                    />
                    <div className={styles.places}>
                        <TravelPlace
                            label="出发地点"
                            api={api}
                            value={travel.origin}
                            onChange={travel.changeOrigin}
                        >
                            <Button
                                isIconOnly
                                aria-label="使用当前位置"
                                size="sm"
                                variant="ghost"
                                isDisabled={locating}
                                onPress={() =>
                                    void travel.locate(
                                        async (signal) => {
                                            const gps = await browserPosition(signal)
                                            signal.throwIfAborted()
                                            return api.convertGps(gps)
                                        },
                                        window.isSecureContext
                                            ? '定位失败，请检查定位权限或输入出发地址'
                                            : '当前页面无法定位，请使用 HTTPS 或输入出发地址',
                                    )
                                }
                            >
                                {locating ? <Spinner size="sm" /> : <LocateFixed size={19} />}
                            </Button>
                        </TravelPlace>
                        {destination.coordinates ? (
                            <div className={styles.destination}>
                                <MapPin size={16} aria-hidden="true" />
                                <strong>{targetLabel}</strong>
                                <span title={destination.address}>{destination.placeName}</span>
                            </div>
                        ) : (
                            <TravelPlace
                                api={api}
                                label={targetLabel}
                                value={target}
                                onChange={travel.changeTarget}
                            />
                        )}
                    </div>
                    {error ? (
                        <div className={styles.feedback} role="alert">
                            <span>{error}</span>
                            <Button size="sm" variant="secondary" onPress={travel.retry}>
                                重试
                            </Button>
                        </div>
                    ) : (
                        !travel.searching && (
                            <div className={styles.options}>
                                {routes.length > 0 && !loading ? (
                                    <RouteCards
                                        key={
                                            routes.map((route) => route.routeId).join('-') +
                                            travel.mode
                                        }
                                        travel={travel}
                                        saving={waiting && !removing}
                                        choose={(input) => void save(input)}
                                    />
                                ) : loading ? (
                                    <Spinner size="sm" aria-label="正在查询路线" />
                                ) : (
                                    !travel.loading && (
                                        <span>
                                            {target?.coordinates
                                                ? '选择出发地点后查看路线'
                                                : '请选择行程终点'}
                                        </span>
                                    )
                                )}
                            </div>
                        )
                    )}
                    <p className={styles.note}>仅共享交通方式和预计用时，不共享出发地点。</p>
                </Modal.Body>
            </div>
        </>
    )
}

interface PlanTravelTimesProps {
    api: Client
    planId: string
    optionId: string
    destination: Place
    userId: string
    preferredMode: RouteMode
}

export function PlanTravelTimes({
    api,
    planId,
    optionId,
    destination,
    userId,
    preferredMode,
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
                preferredMode={preferredMode}
                existing={mine}
                saving={saving}
                update={update}
                onClose={() => setOpen(false)}
            />
        </Card>
    )
}
