import { useCallback, useState } from 'react'
import type { Client } from '@fan/client'
import type { InviteLink } from '@fan/contracts'

export function useShareLink(
    planId: string,
    api: Pick<Client, 'share' | 'reset'>,
    run: (task: () => Promise<void>) => void,
) {
    const [link, setLink] = useState<InviteLink>()
    const [copied, setCopied] = useState(false)

    const generate = useCallback(() => {
        run(async () => {
            const result = await api.share(planId)
            setLink(result)
            setCopied(false)
        })
    }, [api, planId, run])

    const copy = useCallback(
        (writeClipboard: (text: string) => Promise<void>) => {
            if (!link) return
            run(async () => {
                await writeClipboard(link.url)
                setCopied(true)
            })
        },
        [link, run],
    )

    const reset = useCallback(() => {
        run(async () => {
            await api.reset(planId)
            setLink(undefined)
            setCopied(false)
        })
    }, [api, planId, run])

    return { link, copied, generate, copy, reset }
}
