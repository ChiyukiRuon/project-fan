import { fanDevice } from './fan-device.harmony'

export const ACCESSIBLE = { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'DEVICE_UNLOCKED' }
type Options = { service: string }

export async function getGenericPassword({ service }: Options) {
    const saved = await fanDevice.readSecret(service)
    return saved ? (JSON.parse(saved) as { username: string; password: string }) : false
}

export async function setGenericPassword(username: string, password: string, { service }: Options) {
    await fanDevice.writeSecret(service, JSON.stringify({ username, password }))
    return true
}

export function resetGenericPassword({ service }: Options) {
    return fanDevice.deleteSecret(service)
}
