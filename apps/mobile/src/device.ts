import { NativeModules, PermissionsAndroid, Platform } from 'react-native'
import type { Client } from '@fan/client'
import type { Coordinates } from '@fan/contracts'
import type { PlanCalendarEvent } from '@fan/core'

export const device: {
    hasMap: boolean
    localApiPort?: number
    position(): Promise<Coordinates | null>
    copyText(value: string, sensitive: boolean): Promise<void>
    openCalendarEvent(event: PlanCalendarEvent): Promise<void>
} = NativeModules.FanDevice

export async function locate(api: Client, signal: AbortSignal) {
    if (Platform.OS === 'android') {
        const { ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION } = PermissionsAndroid.PERMISSIONS
        const grants = await PermissionsAndroid.requestMultiple([
            ACCESS_COARSE_LOCATION,
            ACCESS_FINE_LOCATION,
        ])
        if (grants[ACCESS_COARSE_LOCATION] !== PermissionsAndroid.RESULTS.GRANTED)
            throw new Error('location_denied')
    }
    if (signal.aborted) throw new Error('cancelled')
    const point = await device.position()
    if (!point || signal.aborted) throw new Error('location_failed')
    return api.convertGps(point)
}
