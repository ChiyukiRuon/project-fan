import { useCallback, useMemo, useState } from 'react'
import type { Profile } from '@fan/contracts'
import { filterFriends } from '@fan/core'

export function useFriendPicker(friends: readonly Profile[], initialSelected?: readonly string[]) {
    const [open, setOpen] = useState(false)
    const [ids, setIds] = useState<string[]>([])
    const [query, setQuery] = useState('')

    const results = useMemo(() => filterFriends(friends, query), [friends, query])

    const openPicker = useCallback(() => {
        setIds(initialSelected ? [...initialSelected] : [])
        setQuery('')
        setOpen(true)
    }, [initialSelected])

    const closePicker = useCallback(() => {
        setOpen(false)
    }, [])

    const toggleFriend = useCallback((friendId: string, checked: boolean) => {
        setIds((prev) =>
            checked
                ? prev.includes(friendId)
                    ? prev
                    : [...prev, friendId]
                : prev.filter((id) => id !== friendId),
        )
    }, [])

    return {
        open,
        ids,
        query,
        setQuery,
        results,
        openPicker,
        closePicker,
        toggleFriend,
    }
}
