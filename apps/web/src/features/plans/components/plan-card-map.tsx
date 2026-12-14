import { Surface } from '@heroui/react'
import { useEffect, useRef, useState } from 'react'
import { MapPin } from 'lucide-react'
import type { Client } from '@fan/client'
import type { Coordinates } from '@fan/contracts'
import { MAP_ZOOM } from '@fan/core'
import styles from './plan-card.module.css'

export type CardMapLoader = (center: Coordinates) => Promise<string>

export function createCardMapLoader(api: Pick<Client, 'mapImage'>): CardMapLoader {
    const cache = new Map<string, Promise<string>>()
    return (center) => {
        const key = center.longitude + ',' + center.latitude
        const cached = cache.get(key)
        if (cached) return cached
        const request = api.mapImage({ center, zoom: MAP_ZOOM.default })
        if (cache.size >= 32) cache.delete(cache.keys().next().value!)
        cache.set(key, request)
        request.catch(() => {
            if (cache.get(key) === request) cache.delete(key)
        })
        return request
    }
}

interface PlanCardMapProps {
    className?: string
    center: Coordinates
    loadMap: CardMapLoader
}

export function PlanCardMap({ center, loadMap, className }: PlanCardMapProps) {
    const layer = useRef<HTMLSpanElement>(null)
    const [image, setImage] = useState<string>()
    const { longitude, latitude } = center

    useEffect(() => {
        const node = layer.current
        if (!node) return
        let active = true
        let observer: IntersectionObserver | undefined
        async function load() {
            const src = await loadMap({ longitude, latitude }).catch(() => undefined)
            if (active) setImage(src)
        }
        if (typeof IntersectionObserver === 'undefined') {
            void load()
        } else {
            observer = new IntersectionObserver(
                (entries) => {
                    if (!entries.some((entry) => entry.isIntersecting)) return
                    observer?.disconnect()
                    void load()
                },
                { rootMargin: '120px' },
            )
            observer.observe(node)
        }
        return () => {
            active = false
            observer?.disconnect()
        }
    }, [longitude, latitude, loadMap])

    return (
        <Surface<'span'>
            render={(props) => <span {...props} />}
            variant="transparent"
            ref={layer}
            className={[styles.map, className].filter(Boolean).join(' ')}
            aria-hidden="true"
        >
            {image && (
                <>
                    <img src={image} alt="" draggable={false} onError={() => setImage(undefined)} />
                    <MapPin className={styles.marker} size={26} />
                </>
            )}
        </Surface>
    )
}
