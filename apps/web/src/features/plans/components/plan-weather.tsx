import { Link, Surface } from '@heroui/react'
import { Cloud, CloudRain, CloudSnow, CloudSun, Sun } from 'lucide-react'
import { formatWeatherSummary, weatherAdvice } from '@fan/core'
import type { usePlanWeather } from '@fan/hooks'
import styles from './plan-weather.module.css'

interface PlanWeatherProps {
    weather: NonNullable<ReturnType<typeof usePlanWeather>>
    mealAt: string
}

function weatherIcon(condition: string) {
    if (/雪|冰/.test(condition)) return CloudSnow
    if (condition.includes('雨')) return CloudRain
    if (condition.includes('晴')) return Sun
    return Cloud
}

export function PlanWeather({ weather, mealAt }: PlanWeatherProps) {
    if ('message' in weather) {
        return (
            <Surface variant="transparent" className={styles.row} role="status">
                <CloudSun size={16} aria-hidden="true" />
                {weather.message}
            </Surface>
        )
    }
    const { forecast } = weather
    const summary = formatWeatherSummary(forecast)
    const Icon = weatherIcon(summary)
    const sources = forecast.attributions
    const showProvider =
        'forecastTime' in forecast &&
        !sources.some(
            (source) =>
                source.startsWith('https://developer.qweather.com/') || source === '和风天气',
        )

    return (
        <Surface variant="transparent" className={styles.root} role="group" aria-label="用餐天气">
            <div className={styles.row}>
                <Icon size={16} aria-hidden="true" />
                <strong>{summary}</strong>
                <span className={styles.sources}>
                    {showProvider && <span>和风天气</span>}
                    {sources.map((source) =>
                        source.startsWith('https://') ? (
                            <Link
                                key={source}
                                href={source}
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                {source.startsWith('https://developer.qweather.com/')
                                    ? '和风天气'
                                    : source}
                            </Link>
                        ) : (
                            <span key={source}>{source}</span>
                        ),
                    )}
                </span>
            </div>
            <div className={styles.tip}>{weatherAdvice(forecast, mealAt)}</div>
        </Surface>
    )
}
