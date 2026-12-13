import { ArrowRight, CalendarDays, Clock3, MapPin } from 'lucide-react'
import type { Client } from '@fan/client'
import { formatPlanTime, type UpcomingBannerProps } from '@fan/core'
import { usePlanWeather } from '@fan/hooks'
import { PlanWeather } from './plan-weather'
import { PlanCardMap, type CardMapLoader } from './plan-card-map'
import styles from './upcoming-banner.module.css'

interface WebUpcomingBannerProps extends UpcomingBannerProps {
    loadMap: CardMapLoader
    api: Pick<Client, 'weather'>
}

export function UpcomingBanner({ next, onPress, loadMap, api }: WebUpcomingBannerProps) {
    const center = next?.mealPlace?.coordinates
    const weather = usePlanWeather(next, api)
    return (
        <div className={styles.hero}>
            <button type="button" className={styles.content} onClick={onPress}>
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
                    {next ? '下一场饭局' : '约个饭吧'}
                </span>

                <strong className={styles.title}>{next?.title ?? '和朋友一起吃顿好的'}</strong>

                {next ? (
                    <span className={styles.meta}>
                        <span className={styles.metaItem}>
                            <Clock3 size={15} aria-hidden="true" />
                            <span>{formatPlanTime(next.mealAt)}</span>
                        </span>
                        {next.mealPlace?.placeName && (
                            <span className={styles.metaItem}>
                                <MapPin size={15} aria-hidden="true" />
                                <span>{next.mealPlace.placeName}</span>
                            </span>
                        )}
                    </span>
                ) : (
                    <span className={styles.subtitle}>
                        发起一场新饭局，定好时间或让朋友投票选餐厅
                    </span>
                )}

                {!next && (
                    <span className={styles.cta}>
                        发起饭局
                        <ArrowRight size={15} aria-hidden="true" />
                    </span>
                )}
            </button>
            {weather && next?.mealAt && (
                <div className={styles.weather}>
                    <PlanWeather weather={weather} mealAt={next.mealAt} />
                </div>
            )}
        </div>
    )
}
