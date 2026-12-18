import type { Place, RouteMode } from '@fan/contracts'

export interface MapLink {
    label: string
    url: string
}

const modes = {
    driving: { apple: 'd', amap: 0, tencent: 'drive', web: 'car', harmony: 0 },
    transit: { apple: 'r', amap: 1, tencent: 'bus', web: 'bus', harmony: 3 },
    walking: { apple: 'w', amap: 2, tencent: 'walk', web: 'walk', harmony: 1 },
    bicycling: { apple: 'b', amap: 3, tencent: 'bike', web: 'ride', harmony: 2 },
}

function destinationName({ placeName, address, coordinates }: Place) {
    return coordinates || !address ? placeName : `${placeName} ${address}`
}

export function harmonyDestination(place: Place, mode: RouteMode) {
    const { placeName, coordinates } = place
    return coordinates
        ? {
              sceneType: 1,
              destinationName: placeName,
              destinationLatitude: coordinates.latitude,
              destinationLongitude: coordinates.longitude,
              vehicleType: modes[mode].harmony,
          }
        : { sceneType: 3, destinationName: destinationName(place) }
}

export async function availableMaps(
    platform: string,
    place: Place,
    mode: RouteMode,
    canOpen: (url: string) => Promise<boolean>,
): Promise<MapLink[]> {
    const ios = platform === 'ios'
    const route = modes[mode]
    const point = place.coordinates
    const latlng = point && `${point.latitude},${point.longitude}`
    const name = encodeURIComponent(destinationName(place))
    const source = encodeURIComponent('饭计划')
    const links: MapLink[] = []

    if (ios) {
        links.push(
            { label: 'Apple 地图', url: `maps://?daddr=${latlng ?? name}&dirflg=${route.apple}` },
            {
                label: 'Google 地图',
                url: `comgooglemaps://?daddr=${latlng ?? name}&directionsmode=${mode}`,
            },
        )
    } else if (platform === 'android') {
        links.push({
            label: '系统地图',
            url: `geo:0,0?q=${latlng ? `${latlng}(${name})` : name}`,
        })
    }

    if (ios || platform === 'android') {
        const path = ios ? 'iosamap://path' : 'amapuri://route/plan/'
        const search = ios ? 'iosamap://poi?name' : 'androidamap://poi?keywords'
        // 饭局坐标由高德提供，已是 GCJ-02，不能再次偏移。
        links.push(
            {
                label: '高德地图',
                url: point
                    ? `${path}?sourceApplication=${source}&dlat=${point.latitude}&dlon=${point.longitude}&dname=${name}&dev=0&m=0&t=${route.amap}`
                    : `${search}=${name}&sourceApplication=${source}&dev=0`,
            },
            {
                label: '百度地图',
                url: `baidumap://map/direction?origin=${encodeURIComponent('我的位置')}&destination=${latlng ?? name}&coord_type=gcj02&mode=${mode === 'bicycling' ? 'riding' : mode}&src=${platform}.top.chiyukiruon.fan`,
            },
            {
                label: '腾讯地图',
                url: `qqmap://map/routeplan?type=${route.tencent}&to=${name}${latlng ? `&tocoord=${latlng}` : ''}&referer=top.chiyukiruon.fan`,
            },
        )
    }

    const supported = await Promise.all(links.map(({ url }) => canOpen(url).catch(() => false)))
    const installed = links.filter((_, index) => supported[index])
    installed.push({
        label: '高德地图网页版',
        url: point
            ? `https://uri.amap.com/navigation?to=${point.longitude},${point.latitude},${name}&mode=${route.web}&coordinate=gaode&callnative=0`
            : `https://uri.amap.com/search?keyword=${name}&callnative=0`,
    })
    return installed
}
