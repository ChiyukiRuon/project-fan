import { Button, Card, Chip, Surface } from '@heroui/react'
import { ArrowRight, CalendarDays, Clock3, MapPin } from 'lucide-react'
import type { Client } from '@fan/client'
import {
    formatDepartureTime,
    formatPlanTime,
    formatTravelDuration,
    getTravelTarget,
    isPlanInProgress,
} from '@fan/core'
import type { UpcomingBannerProps } from '@fan/core'
import { useMyTravelTime, usePlanWeather, type UploadPlanPhoto } from '@fan/hooks'
import { PhotoUpload } from './plan-photos'
import { PlanWeather } from './plan-weather'
import { PlanCardMap, type CardMapLoader } from './plan-card-map'
import { travelModes } from './travel-modes'
import styles from './upcoming-banner.module.css'

interface WebUpcomingBannerProps extends UpcomingBannerProps {
    loadMap: CardMapLoader
    api: Pick<Client, 'weather' | 'travelTimes'>
    userId?: string
    uploadPlanPhoto: UploadPlanPhoto
}

interface DepartureProps {
    api: Pick<Client, 'travelTimes'>
    planId: string
    optionId: string
    userId: string
    arrivalAt: string
}

function Departure({ api, planId, optionId, userId, arrivalAt }: DepartureProps) {
    const travel = useMyTravelTime(api, planId, optionId, userId)
    if (!travel) return null
    const { Icon, label } = travelModes[travel.mode]
    return (
        <Surface<'span'>
            render={(props) => <span {...props} />}
            variant="transparent"
            className={styles.departure}
        >
            <Icon size={16} aria-hidden="true" />
            <strong>建议 {formatDepartureTime(arrivalAt, travel.durationSeconds)} 出发</strong>
            <span>
                {label} · {formatTravelDuration(travel.durationSeconds)}
            </span>
        </Surface>
    )
}

export function UpcomingBanner({
    next,
    uploadPlanPhoto,
    userId,
    onPress,
    loadMap,
    api,
}: WebUpcomingBannerProps) {
    const active = next && isPlanInProgress(next)
    const target = next && !active ? getTravelTarget(next) : null
    const place = target?.place ?? next?.mealPlace
    const center = place?.coordinates
    const weather = usePlanWeather(next, api)
    return (
        <Card className={styles.hero}>
            <Button variant="ghost" className={styles.content} onPress={onPress}>
                {center && (
                    <PlanCardMap
                        key={center.longitude + ',' + center.latitude}
                        className={styles.map}
                        center={center}
                        loadMap={loadMap}
                    />
                )}
                <span className={styles.eyebrow}>
                    <CalendarDays size={15} aria-hidden="true" />
                    {active ? '正在进行' : next ? '下一场饭局' : '约个饭吧'}
                </span>

                <strong className={styles.title}>{next?.title ?? '和朋友一起吃顿好的'}</strong>

                {next ? (
                    <span className={styles.meta}>
                        <span className={styles.metaItem}>
                            <Clock3 size={15} aria-hidden="true" />
                            <span>
                                {target?.meeting && next.meetingAt ? '集合 · ' : ''}
                                {formatPlanTime(target?.at ?? next.mealAt)}
                            </span>
                        </span>
                        {place && (
                            <span className={styles.metaItem}>
                                <MapPin size={15} aria-hidden="true" />
                                <span>
                                    {target?.meeting ? '集合地点 · ' : ''}
                                    {place.placeName}
                                </span>
                            </span>
                        )}
                    </span>
                ) : (
                    <span className={styles.subtitle}>
                        发起一场新饭局，定好时间或让朋友投票选餐厅
                    </span>
                )}

                {next && target?.at && target.id && userId && (
                    <Departure
                        api={api}
                        planId={next.id}
                        optionId={target.id}
                        userId={userId}
                        arrivalAt={target.at}
                    />
                )}

                {!next && (
                    <Chip className={styles.cta}>
                        发起饭局
                        <ArrowRight size={15} aria-hidden="true" />
                    </Chip>
                )}
            </Button>
            {active && (
                <div className={styles.upload}>
                    <PhotoUpload key={next.id} id={next.id} upload={uploadPlanPhoto} />
                </div>
            )}
            {weather && next?.mealAt && (
                <div className={styles.weather}>
                    <PlanWeather weather={weather} mealAt={next.mealAt} />
                </div>
            )}
        </Card>
    )
}
