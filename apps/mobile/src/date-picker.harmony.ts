import { useEffect } from 'react'
import { fanDevice } from './fan-device.harmony'

type Props = {
    mode: 'date' | 'time'
    value: Date
    onDismiss(): void
    onValueChange(event: undefined, next: Date): void
}

export default function DateTimePicker({ mode, value, onDismiss, onValueChange }: Props) {
    useEffect(() => {
        let active = true
        void fanDevice
            .pickTime(mode, value.getTime())
            .then((time) => {
                if (!active) return
                if (time === null) onDismiss()
                else onValueChange(undefined, new Date(time))
            })
            .catch(() => {
                if (active) onDismiss()
            })
        return () => {
            active = false
        }
    }, [mode])
    return null
}
