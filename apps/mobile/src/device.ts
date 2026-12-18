import {
    NativeModules,
    PermissionsAndroid,
    Platform,
    type TurboModule,
    TurboModuleRegistry,
} from 'react-native'
import type { Client } from '@fan/client'
import type { Coordinates } from '@fan/contracts'
import type { AvatarImage, PlanCalendarEvent } from '@fan/core'
import type { harmonyDestination } from './map-links'
import type { AndroidUpdate } from './updates'

export const harmony = String(Platform.OS) === 'harmony'

interface Device extends TurboModule {
    hasMap?: boolean
    hasMapKey?(): boolean
    offsetMinutes?(zone: string, timestamp: number): number
    localApiHost?: string
    installUpdate?(asset: AndroidUpdate): Promise<'permission' | 'installer' | 'ready'>
    cancelUpdate?(): void
    position(): Promise<Coordinates | null>
    pickAvatar(): Promise<AvatarImage | null>
    pickPlanPhotos(): Promise<string[]>
    preparePlanPhoto(id: string): Promise<{ uri: string; preview: string; thumbnail: string }>
    savePlanPhoto(url: string): Promise<boolean>
    releasePlanPhoto(id: string): Promise<void>
    cropAvatar(uri: string, x: number, y: number, size: number, side: number): Promise<string>
    copyText(value: string, sensitive: boolean): Promise<void>
    openCalendarEvent(event: PlanCalendarEvent): Promise<void>
    openMap?(destination: ReturnType<typeof harmonyDestination>): Promise<void>
}

export const device: Device = harmony
    ? TurboModuleRegistry.getEnforcing<Device>('FanDevice')
    : NativeModules.FanDevice

export const hasMap = harmony ? device.hasMapKey?.() : device?.hasMap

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
