import { useEffect } from 'react'
import { toast } from '@heroui/react'

export function ErrorToast({ message }: { message?: string | null }) {
    useEffect(() => {
        if (message) toast.danger(message)
    }, [message])
    return null
}
