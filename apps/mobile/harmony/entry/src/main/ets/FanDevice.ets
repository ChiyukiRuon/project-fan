import { abilityAccessCtrl } from '@kit.AbilityKit'
import { asset } from '@kit.AssetStoreKit'
import { calendarManager } from '@kit.CalendarKit'
import { util } from '@kit.ArkTS'
import { geoLocationManager } from '@kit.LocationKit'
import { i18n } from '@kit.LocalizationKit'
import { BusinessError, pasteboard } from '@kit.BasicServicesKit'
import { ComponentBuilderContext, RNOHPackage, UITurboModule, UITurboModuleContext } from '@rnoh/react-native-openharmony'
import { buildFanMap, mapKey } from './FanMap'
import { AvatarImage, pickAvatar, cropAvatar, PlanPhotoFile, pickPlanPhotos, preparePlanPhoto, releasePlanPhoto, savePlanPhoto } from './AvatarImages'
import { FanPush } from './FanPush'
import { FanMap } from './generated/components/FanMap'

interface CalendarEvent {
    title: string
    location: string
    startTime: number
    endTime: number
    notes: string
}

interface Coordinates {
    latitude: number
    longitude: number
}

function secretQuery(service: string): asset.AssetMap {
    const query: asset.AssetMap = new Map()
    query.set(asset.Tag.ALIAS, new util.TextEncoder().encodeInto(service))
    return query
}

class FanDevice extends UITurboModule {
    offsetMinutes(zone: string, timestamp: number): number {
        return i18n.getTimeZone(zone).getOffset(timestamp) / 60000
    }

    hasMapKey(): boolean {
        return mapKey(this.ctx.uiAbilityContext).length > 0
    }

    async readSecret(service: string): Promise<string | null> {
        const query = secretQuery(service)
        query.set(asset.Tag.RETURN_TYPE, asset.ReturnType.ALL)
        try {
            const records = await asset.query(query)
            const value = records[0]?.get(asset.Tag.SECRET) as Uint8Array
            return value ? util.TextDecoder.create().decodeToString(value) : null
        } catch (error) {
            if ((error as BusinessError).code === asset.ErrorCode.NOT_FOUND) return null
            throw error as Error
        }
    }

    async writeSecret(service: string, value: string): Promise<void> {
        const record = secretQuery(service)
        record.set(asset.Tag.SECRET, new util.TextEncoder().encodeInto(value))
        record.set(asset.Tag.ACCESSIBILITY, asset.Accessibility.DEVICE_UNLOCKED)
        record.set(asset.Tag.CONFLICT_RESOLUTION, asset.ConflictResolution.OVERWRITE)
        await asset.add(record)
    }

    async deleteSecret(service: string): Promise<void> {
        try {
            await asset.remove(secretQuery(service))
        } catch (error) {
            if ((error as BusinessError).code !== asset.ErrorCode.NOT_FOUND) throw error as Error
        }
    }

    async position(): Promise<Coordinates> {
        if (!canIUse('SystemCapability.Location.Location.Core')) throw new Error('location_failed')
        const grants = await abilityAccessCtrl.createAtManager().requestPermissionsFromUser(
            this.ctx.uiAbilityContext, ['ohos.permission.APPROXIMATELY_LOCATION', 'ohos.permission.LOCATION']
        )
        if (grants.authResults[0] !== 0) throw new Error('location_denied')
        const point = await geoLocationManager.getCurrentLocation()
        return { latitude: point.latitude, longitude: point.longitude }
    }

    pickAvatar(): Promise<AvatarImage | null> {
        return pickAvatar()
    }

    pickPlanPhotos(): Promise<string[]> {
        return pickPlanPhotos()
    }

    preparePlanPhoto(id: string): Promise<PlanPhotoFile> {
        return preparePlanPhoto(this.ctx.uiAbilityContext.cacheDir, id)
    }

    savePlanPhoto(url: string): Promise<boolean> {
        return savePlanPhoto(this.ctx.uiAbilityContext, url)
    }

    releasePlanPhoto(id: string): Promise<void> {
        return releasePlanPhoto(id)
    }

    cropAvatar(uri: string, x: number, y: number, size: number, side: number): Promise<string> {
        return cropAvatar(uri, x, y, size, side)
    }

    async copyText(value: string, sensitive: boolean): Promise<void> {
        const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, value)
        if (sensitive) {
            const property = data.getProperty()
            property.shareOption = pasteboard.ShareOption.LOCALDEVICE
            data.setProperty(property)
        }
        await pasteboard.getSystemPasteboard().setData(data)
    }

    async openMap(destination: Record<string, Object>): Promise<void> {
        await this.ctx.uiAbilityContext.startAbilityByType('navigation', destination, {
            onError: () => {
                this.ctx.getUIContext()?.getPromptAction().showToast({ message: '无法打开地图，请检查地图应用' })
            },
        })
    }

    async openCalendarEvent(event: CalendarEvent): Promise<void> {
        const manager = calendarManager.getCalendarManager(this.ctx.uiAbilityContext)
        await manager.editEvent({
            type: calendarManager.EventType.NORMAL,
            title: event.title,
            location: { location: event.location },
            startTime: event.startTime,
            endTime: event.endTime,
            description: event.notes,
        })
    }

    // 表单用 UTC 字段存放所选时区的钟面时间，系统选择器使用设备本地时间。
    async pickTime(mode: string, value: number): Promise<number | null> {
        const ui = this.ctx.getUIContext()
        if (!ui) throw new Error('picker_unavailable')
        const date = new Date(value)
        const selected = new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(),
            date.getUTCHours(), date.getUTCMinutes())
        return new Promise<number | null>((resolve) => {
            if (mode === 'date') {
                ui.showDatePickerDialog({
                    selected,
                    onDateAccept: (next: Date) => {
                        date.setUTCFullYear(next.getFullYear(), next.getMonth(), next.getDate())
                        resolve(date.getTime())
                    },
                    onCancel: () => resolve(null),
                })
            } else {
                ui.showTimePickerDialog({
                    selected,
                    useMilitaryTime: true,
                    onAccept: (next: TimePickerResult) => {
                        date.setUTCHours(next.hour, next.minute)
                        resolve(date.getTime())
                    },
                    onCancel: () => resolve(null),
                })
            }
        })
    }
}

export class FanPackage extends RNOHPackage {
    override createWrappedCustomRNComponentBuilderByComponentNameMap(): Map<string, WrappedBuilder<[ComponentBuilderContext]>> {
        return new Map().set(FanMap.NAME, wrapBuilder(buildFanMap))
    }

    getUITurboModuleFactoryByNameMap(): Map<string, (ctx: UITurboModuleContext) => UITurboModule> {
        return new Map()
            .set('FanDevice', (ctx: UITurboModuleContext) => new FanDevice(ctx))
            .set('FanPush', (ctx: UITurboModuleContext) => new FanPush(ctx))
    }
}
