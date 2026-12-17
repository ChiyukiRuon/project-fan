import { device } from './device'

interface HarmonyDevice {
    readSecret(service: string): Promise<string | null>
    writeSecret(service: string, value: string): Promise<void>
    deleteSecret(service: string): Promise<void>
    pickTime(mode: string, value: number): Promise<number | null>
}

export const fanDevice = device as typeof device & HarmonyDevice
