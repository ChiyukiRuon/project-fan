import { useCallback, useRef, useState } from 'react'
import type { Client } from '@fan/client'
import type { Place, PlaceSearch } from '@fan/contracts'

interface SearchState {
    status: 'idle' | 'loading' | 'empty' | 'success' | 'error'
    results: Place[]
    error?: unknown
}

export function usePlaceSearch(api: Pick<Client, 'places'>) {
    const sequence = useRef(0)
    const [state, setState] = useState<SearchState>({ status: 'idle', results: [] })
    const clear = useCallback(() => {
        sequence.current++
        setState({ status: 'idle', results: [] })
    }, [])
    const search = useCallback(
        async (query: PlaceSearch) => {
            const id = ++sequence.current
            setState({ status: 'loading', results: [] })
            try {
                const results = await api.places(query)
                if (id === sequence.current) {
                    setState({ status: results.length ? 'success' : 'empty', results })
                }
            } catch (error) {
                if (id === sequence.current) setState({ status: 'error', results: [], error })
            }
        },
        [api],
    )
    return { ...state, search, clear }
}
