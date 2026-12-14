import { useEffect, useState } from 'react'

export function useDelayedFlag(active: boolean, delayMs = 150): boolean {
    const [ready, setReady] = useState(false)

    useEffect(() => {
        if (!active) {
            setReady(false)
            return
        }
        const timer = setTimeout(() => setReady(true), delayMs)
        return () => {
            clearTimeout(timer)
            setReady(false)
        }
    }, [active, delayMs])

    return active && ready
}
