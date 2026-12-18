import { common } from '@kit.AbilityKit'
import { util } from '@kit.ArkTS'
import { AMapPrivacyAgreeStatus, AMapPrivacyInfoStatus, AMapPrivacyShowStatus } from '@amap/amap_lbs_common'
import {
    AMap, BitmapDescriptor, BitmapDescriptorFactory, CameraUpdateFactory, LatLng, MapsInitializer, MapView,
    MapViewComponent, MapViewManager, MarkerOptions, OnCameraChangeListener, PolylineOptions,
} from '@amap/amap_lbs_map3d'
import { ComponentBuilderContext, RNComponentContext, RNViewBase } from '@rnoh/react-native-openharmony'
import { FanMap } from './generated/components/FanMap'

export function mapKey(context: common.UIAbilityContext): string {
    try {
        const bytes = context.resourceManager.getRawFileContentSync('FanMapKey.txt')
        return util.TextDecoder.create().decodeToString(bytes).trim()
    } catch {
        return ''
    }
}

@Builder
export function buildFanMap(ctx: ComponentBuilderContext) {
    FanMapView({ ctx: ctx.rnComponentContext, tag: ctx.tag })
}

@Component
struct FanMapView {
    @Require ctx!: RNComponentContext
    @Require tag: number = 0
    private name: string = ''
    private manager?: MapViewManager
    private view?: MapView
    private map?: AMap
    private selectedIcon?: BitmapDescriptor
    private normalIcon?: BitmapDescriptor
    private events?: FanMap.EventEmitter
    private unsubscribe: (() => void)[] = []
    private lastScene: string = ''
    private mapEnabled: boolean = false

    aboutToAppear(): void {
        const context = this.ctx.uiAbilityContext
        this.events = new FanMap.EventEmitter(this.ctx.rnInstance, this.tag)
        this.name = 'FanMap-' + this.tag
        try {
            // 用户确认当前版本的隐私政策后，才会挂载地图视图。
            const key = mapKey(context)
            if (!key) throw new Error('missing_map_key')
            MapsInitializer.updatePrivacyShow(AMapPrivacyShowStatus.DidShow, AMapPrivacyInfoStatus.DidContain, context)
            MapsInitializer.updatePrivacyAgree(AMapPrivacyAgreeStatus.DidAgree, context)
            MapsInitializer.setApiKey(key)
            MapsInitializer.initialize(context)
            this.manager = MapViewManager.getInstance()
            this.manager.registerMapViewCreatedCallback(this.onCreated)
            this.unsubscribe = [
                this.ctx.descriptorRegistry.subscribeToDescriptorChanges(this.tag, () => this.display()),
                this.ctx.rnInstance.subscribeToLifecycleEvents('FOREGROUND', () => this.view?.onResume()),
                this.ctx.rnInstance.subscribeToLifecycleEvents('BACKGROUND', () => this.view?.onPause()),
            ]
            this.mapEnabled = true
        } catch {
            this.events.emit('mapEvent', { kind: 'error' })
        }
    }

    private onCreated = (view?: MapView, name?: string): void => {
        if (name !== this.name || !this.manager || this.view) return
        if (!view) {
            this.events?.emit('mapEvent', { kind: 'error' })
            return
        }
        this.view = view
        try {
            view.onCreate()
            view.getMapAsync((map: AMap) => {
                if (view !== this.view) return
                try {
                    this.map = map
                    map.addOnMapReadyDelayListener(() => this.events?.emit('mapEvent', { kind: 'ready' }))
                    map.setOnMapClickListener((point) => this.point('pick', point))
                    map.addOnPOIClickListener((poi) => {
                        const point = poi.getCoordinate() ?? poi.getClickedCoordinate()
                        if (point) this.point('pick', point)
                    })
                    map.setOnCameraChangeListener(new OnCameraChangeListener(() => {}, (position) => {
                        this.point('move', position.target)
                    }))
                    map.setOnMarkerClickListener((marker) => {
                        this.events?.emit('mapEvent', { kind: 'select', index: Number(marker.getTitle()) })
                        return true
                    })
                    this.selectedIcon = BitmapDescriptorFactory.defaultMarker(BitmapDescriptorFactory.HUE_GREEN)
                    this.normalIcon = BitmapDescriptorFactory.defaultMarker(BitmapDescriptorFactory.HUE_RED)
                    this.display()
                } catch {
                    this.events?.emit('mapEvent', { kind: 'error' })
                }
            })
        } catch {
            this.events?.emit('mapEvent', { kind: 'error' })
        }
    }

    private point(kind: string, point: LatLng): void {
        this.events?.emit('mapEvent', { kind, latitude: point.latitude, longitude: point.longitude })
    }

    private display(): void {
        const map = this.map
        if (!map || !this.selectedIcon || !this.normalIcon) return
        const scene = this.ctx.descriptorRegistry.getDescriptor<FanMap.Descriptor>(this.tag)?.rawProps.scene
        if (!scene) return
        // 布局变化也会触发订阅，地图内容不变时保留用户拖动及缩放的位置。
        const signature = JSON.stringify(scene)
        if (this.lastScene === signature) return
        this.lastScene = signature
        try {
            map.clear()
            for (const line of scene.lines) {
                const options = new PolylineOptions()
                    .setColor(line.active ? 0xff24744e : 0xaa66746b)
                    .setWidth(line.active ? 14 : 9)
                    .setZIndex(line.active ? 1 : 0)
                for (let i = 0; i + 1 < line.points.length; i += 2) {
                    options.add(new LatLng(line.points[i + 1], line.points[i]))
                }
                map.addPolyline(options)
            }
            for (const pin of scene.pins) {
                map.addMarker(new MarkerOptions()
                    .setPosition(new LatLng(pin.latitude, pin.longitude))
                    .setTitle(String(pin.index))
                    .setZIndex(pin.active ? 1 : 0)
                    .setInfoWindowEnable(false)
                    .setAlpha(pin.active ? 1 : 0.75)
                    .setIcon(pin.active ? this.selectedIcon : this.normalIcon))
            }
            map.moveCamera(CameraUpdateFactory.newLatLngZoom(new LatLng(scene.latitude, scene.longitude), scene.zoom))
        } catch {
            this.events?.emit('mapEvent', { kind: 'error' })
        }
    }

    aboutToDisappear(): void {
        this.events = undefined
        this.unsubscribe.forEach((stop) => stop())
        this.manager?.unregisterMapViewCreatedCallback(this.onCreated)
        this.manager = undefined
        this.map = undefined
        this.view?.onDestroy()
        this.view = undefined
    }

    build() {
        RNViewBase({ ctx: this.ctx, tag: this.tag }) {
            if (this.mapEnabled) {
                MapViewComponent({ mapViewName: this.name })
                    .width('100%')
                    .height('100%')
            }
        }
    }
}
