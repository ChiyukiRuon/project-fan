import type { Coordinates, WeatherForecast, Place, RouteEstimate } from '@fan/contracts'

export function distanceMeters(from: Coordinates, to: Coordinates) {
    const rad = Math.PI / 180
    const lat = (to.latitude - from.latitude) * rad
    const lng = (to.longitude - from.longitude) * rad
    const a =
        Math.sin(lat / 2) ** 2 +
        Math.cos(from.latitude * rad) * Math.cos(to.latitude * rad) * Math.sin(lng / 2) ** 2
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function orderByDistance(places: readonly Place[], origin: Coordinates) {
    return places
        .map((place) => ({
            place,
            distance: place.coordinates ? distanceMeters(origin, place.coordinates) : Infinity,
        }))
        .sort((a, b) => a.distance - b.distance)
        .map(({ place }) => place)
}

export function formatDistance(meters: number) {
    return meters < 1000 ? Math.round(meters) + ' 米' : (meters / 1000).toFixed(1) + ' 公里'
}

export const MAP_OVERVIEW: Coordinates = {
    longitude: 104.1,
    latitude: 35.5,
}

export const MAP_ZOOM = {
    overview: 3,
    min: 3,
    max: 17,
    default: 15,
} as const

export const STATIC_MAP_SIZE = {
    width: 512,
    height: 288,
} as const

export interface StaticMapPosition {
    /** Horizontal percentage in [0, 100] (may be outside if out of viewport) */
    xPercent: number
    /** Vertical percentage in [0, 100] (may be outside if out of viewport) */
    yPercent: number
}

/** Project GCJ-02 coordinates onto the 512 × 288 static map as percentages. */
export function projectToStaticMap(
    point: Coordinates,
    center: Coordinates,
    zoom: number,
): StaticMapPosition {
    const world = 256 * 2 ** zoom
    const north = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)
    return {
        xPercent:
            50 +
            ((((point.longitude - center.longitude) / 360) * world) / STATIC_MAP_SIZE.width) * 100,
        yPercent:
            50 +
            (((north(center.latitude) - north(point.latitude)) * world) / STATIC_MAP_SIZE.height) *
                100,
    }
}

export function formatWeatherSummary(forecast: WeatherForecast) {
    if ('condition' in forecast) {
        const { condition, temperatureC, precipitationProbability } = forecast
        const rain =
            precipitationProbability === undefined
                ? ''
                : ' · 降水 ' + Math.round(precipitationProbability * 100) + '%'
        return condition + ' ' + Math.round(temperatureC) + '°C' + rain
    }
    const day = `白天${forecast.day} ${Math.round(forecast.dayTemperatureC)}°C`
    const night = `夜间${forecast.night} ${Math.round(forecast.nightTemperatureC)}°C`
    return day + ' / ' + night
}

export function weatherAdvice(forecast: WeatherForecast, mealAt: string) {
    const hour = (new Date(mealAt).getUTCHours() + 8) % 24
    const night = hour < 7 || hour >= 19
    const hourly = 'condition' in forecast
    const condition = hourly ? forecast.condition : night ? forecast.night : forecast.day
    const feels = hourly
        ? (forecast.feelsLikeC ?? forecast.temperatureC)
        : night
          ? forecast.nightTemperatureC
          : forecast.dayTemperatureC
    const tips = []
    if (/雷|暴雨|冰雹|台风/.test(condition)) return '留意临近预警，尽量在室内集合'
    if (/雪|冰|冻/.test(condition)) tips.push('穿防滑鞋，留足路上时间')
    else if (/雨/.test(condition) || (hourly && (forecast.precipitationProbability ?? 0) >= 0.4))
        tips.push('出门带伞')
    else if (/雾|霾|沙|尘/.test(condition)) tips.push('路上慢行，提前出发')
    if (hourly && (forecast.windScale ?? 0) >= 5) tips.push('风大，选室内座位')
    else if (feels <= 5) tips.push('穿厚外套保暖')
    else if (feels <= 15) tips.push('带件外套')
    else if (feels >= 30) tips.push('注意补水，选凉快的座位')
    if (tips.length) return tips.join('，')
    return night ? '气温舒适，饭后可以散步' : '天气适宜，可以步行赴约'
}

export function formatWalkingRoute(route?: RouteEstimate): string {
    if (!route) return '暂无路线'
    const minutes = Math.ceil(route.durationSeconds / 60)
    return `步行 ${route.distanceMeters} 米，约 ${minutes} 分钟`
}
