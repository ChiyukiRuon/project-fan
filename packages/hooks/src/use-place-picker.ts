import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Client } from '@fan/client'
import type { CityOption, Coordinates, Place, SearchCity } from '@fan/contracts'
import { MAP_OVERVIEW, MAP_ZOOM, orderByDistance } from '@fan/core'
import { usePlaceSearch } from './use-place-search.ts'

export function useStaticMap(
    api: Pick<Client, 'mapImage'>,
    places: readonly Place[],
    selectedIndex: number,
    enabled: boolean,
    location?: Coordinates,
) {
    const [level, setLevel] = useState<number>(MAP_ZOOM.default)
    const center: Coordinates = places[selectedIndex]?.coordinates ?? location ?? MAP_OVERVIEW
    const isOverview = center === MAP_OVERVIEW
    const zoom = isOverview ? MAP_ZOOM.overview : level
    const [image, setImage] = useState<string | null | undefined>()

    useEffect(() => {
        if (!enabled) return
        let active = true
        setImage(undefined)
        const timer = setTimeout(() => {
            api.mapImage({ center, zoom }).then(
                (src) => {
                    if (active) setImage(src)
                },
                () => {
                    if (active) setImage(null)
                },
            )
        }, 150)
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [api, center, enabled, zoom])

    const zoomIn = useCallback(() => setLevel((current) => Math.min(MAP_ZOOM.max, current + 1)), [])
    const zoomOut = useCallback(
        () => setLevel((current) => Math.max(MAP_ZOOM.min, current - 1)),
        [],
    )
    const markError = useCallback(() => setImage(null), [])

    return {
        center,
        zoom,
        level,
        isOverview,
        canZoomIn: level < MAP_ZOOM.max,
        canZoomOut: level > MAP_ZOOM.min,
        zoomIn,
        zoomOut,
        image,
        markError,
    }
}

export function usePlacePicker(
    api: Pick<Client, 'places' | 'city'>,
    value?: Place,
    locate?: (signal: AbortSignal) => Promise<Coordinates>,
) {
    const [location, setLocation] = useState<Coordinates | null>()
    const [detectedCity, setDetectedCity] = useState<SearchCity | null>()
    const [manualCity, setManualCity] = useState<CityOption | null>()
    const city = manualCity ?? detectedCity
    const [scope, setScope] = useState<'city' | 'area' | 'point'>('city')
    const [mapCenter, setMapCenter] = useState<Coordinates | null>()
    const [queuedKeyword, setQueuedKeyword] = useState('')
    const controller = useRef<AbortController | null>(null)
    useEffect(() => () => controller.current?.abort(), [])
    const [open, setOpen] = useState(false)
    const [keyword, setKeyword] = useState('')
    const [choice, setChoice] = useState<Place>()
    const { results, status, error, clear, search } = usePlaceSearch(api)

    const places = useMemo(() => {
        if (
            manualCity === undefined &&
            status === 'idle' &&
            value?.coordinates &&
            keyword === value.placeName.slice(0, 80)
        )
            return [value]
        if (!location || scope === 'point') return results
        return orderByDistance(results, location)
    }, [status, value, keyword, results, location, scope, manualCity])
    const index = choice ? Math.max(0, places.indexOf(choice)) : 0
    const selected = places[index]
    const setIndex = (next: number) => setChoice(places[next])

    const fallbackCenter = mapCenter ?? location ?? value?.coordinates
    const noRegion = city === null && mapCenter === null && !fallbackCenter

    useEffect(() => {
        if (!queuedKeyword || city === undefined) return
        if (city) {
            setScope('city')
            void search({
                city: city.region,
                origin: manualCity ? undefined : (location ?? undefined),
                keyword: queuedKeyword,
            })
        } else if (fallbackCenter) {
            setScope('area')
            void search({ center: fallbackCenter, keyword: queuedKeyword })
        } else if (mapCenter === undefined) {
            return
        }
        setQueuedKeyword('')
    }, [queuedKeyword, city, manualCity, location, fallbackCenter, mapCenter, search])

    const chooseCity = useCallback(
        (next: CityOption | null) => {
            clear()
            setManualCity(next)
            setScope('city')
            setChoice(undefined)
            setQueuedKeyword(keyword.trim())
        },
        [clear, keyword],
    )

    const openPicker = useCallback(() => {
        controller.current?.abort()
        const request = new AbortController()
        controller.current = request
        setLocation(undefined)
        setScope('city')
        setDetectedCity(undefined)
        setManualCity(undefined)
        setMapCenter(undefined)
        void (locate?.(request.signal) ?? Promise.resolve(null))
            .catch(() => null)
            .then((point) => {
                if (request.signal.aborted) return null
                setLocation(point)
                return point ? api.city(point).catch(() => null) : null
            })
            .then((current) => {
                if (!request.signal.aborted) setDetectedCity(current)
            })
        const initial = value?.placeName.slice(0, 80) ?? ''
        setKeyword(initial)
        setChoice(undefined)
        setOpen(true)
        setQueuedKeyword(value?.coordinates ? '' : initial.trim())
    }, [api, locate, value])

    const closePicker = useCallback(() => {
        controller.current?.abort()
        setQueuedKeyword('')
        setMapCenter(undefined)
        setDetectedCity(undefined)
        setManualCity(undefined)
        setLocation(undefined)
        setOpen(false)
        clear()
    }, [clear])

    const updateKeyword = useCallback(
        (next: string) => {
            setScope('city')
            setQueuedKeyword('')
            setKeyword(next)
            setChoice(undefined)
            clear()
        },
        [clear],
    )

    const submitSearch = useCallback(() => {
        if (!keyword.trim() || status === 'loading' || noRegion) return
        setChoice(undefined)
        setQueuedKeyword(keyword.trim())
    }, [keyword, noRegion, status])

    const pickPoint = useCallback(
        (point: Coordinates) => {
            setChoice(undefined)
            setQueuedKeyword('')
            setKeyword('')
            setScope('point')
            void search({ point })
        },
        [search],
    )

    const searchNearby = useCallback(
        (center: Coordinates) => {
            setChoice(undefined)
            setQueuedKeyword('')
            setScope('area')
            void search({ center, keyword: keyword.trim() })
        },
        [keyword, search],
    )

    return {
        open,
        location,
        city,
        detectedCity,
        cityCenter: manualCity === null ? (location ?? undefined) : manualCity?.center,
        chooseCity,
        scope,
        setMapCenter,
        noRegion,
        pickPoint,
        searchNearby: keyword.trim() ? searchNearby : undefined,
        keyword,
        index,
        setIndex,
        places,
        selected,
        status: queuedKeyword ? ('loading' as const) : status,
        error,
        openPicker,
        closePicker,
        updateKeyword,
        submitSearch,
    }
}
