import type { HostComponent, ViewProps } from 'react-native'
import type { DirectEventHandler, Double, Int32 } from 'react-native/Libraries/Types/CodegenTypes'
import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent'

type Pin = Readonly<{
    latitude: Double
    longitude: Double
    index: Int32
    active: boolean
}>

type RouteLine = Readonly<{
    active: boolean
    points: ReadonlyArray<Double>
}>

type Scene = Readonly<{
    latitude: Double
    longitude: Double
    zoom: Double
    recenter: Int32
    pins: ReadonlyArray<Pin>
    lines: ReadonlyArray<RouteLine>
}>

type MapEvent = Readonly<{
    kind: string
    latitude?: Double
    longitude?: Double
    index?: Int32
}>

interface NativeProps extends ViewProps {
    scene: Scene
    onMapEvent: DirectEventHandler<MapEvent>
}

export default codegenNativeComponent<NativeProps>('FanMap') as HostComponent<NativeProps>
