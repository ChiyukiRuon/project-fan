import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { availableMaps, harmonyDestination } from '../src/map-links.ts'

const place = {
    placeName: '小馆 & 茶 #1',
    address: '中山路 5 号',
    coordinates: { latitude: 31.2304, longitude: 121.4737 },
}
const manual = { placeName: place.placeName, address: place.address }
const installed = async () => true

test('iOS offers only installed apps and keeps the web route when a probe fails', async () => {
    const links = await availableMaps('ios', place, 'walking', async (url) => {
        if (url.startsWith('qqmap:')) throw new Error('unavailable')
        return /^(maps|iosamap):/.test(url)
    })
    assert.deepEqual(
        links.map((link) => link.label),
        ['Apple 地图', '高德地图', '高德地图网页版'],
    )
    const [apple, amap, web] = links.map((link) => new URL(link.url))
    assert.equal(apple.searchParams.get('daddr'), '31.2304,121.4737')
    assert.equal(apple.searchParams.get('dirflg'), 'w')
    assert.equal(amap.host, 'path')
    assert.equal(amap.searchParams.get('dname'), place.placeName)
    assert.equal(amap.searchParams.get('t'), '2')
    assert.equal(web.searchParams.get('to'), '121.4737,31.2304,' + place.placeName)
    assert.equal(web.searchParams.get('mode'), 'walk')
})

test('Android sends the saved GCJ-02 point to each map in its expected format', async () => {
    const links = await availableMaps('android', place, 'bicycling', installed)
    const byScheme = (scheme: string) =>
        new URL(links.find((link) => link.url.startsWith(scheme + ':'))!.url)
    assert.equal(byScheme('geo').searchParams.get('q'), '31.2304,121.4737(' + place.placeName + ')')
    const amap = byScheme('amapuri').searchParams
    assert.equal(amap.get('dlat'), '31.2304')
    assert.equal(amap.get('dlon'), '121.4737')
    assert.equal(amap.get('dev'), '0')
    assert.equal(amap.get('t'), '3')
    const baidu = byScheme('baidumap').searchParams
    assert.equal(baidu.get('destination'), '31.2304,121.4737')
    assert.equal(baidu.get('coord_type'), 'gcj02')
    assert.equal(baidu.get('mode'), 'riding')
    assert.equal(byScheme('qqmap').searchParams.get('tocoord'), '31.2304,121.4737')
})

test('manual places use encoded text and no installed apps still leaves a web search', async () => {
    const query = place.placeName + ' ' + place.address
    for (const platform of ['ios', 'android']) {
        const links = await availableMaps(platform, manual, 'driving', installed)
        for (const link of links) {
            assert.ok([...new URL(link.url).searchParams.values()].includes(query), link.url)
        }
        const fallback = await availableMaps(platform, manual, 'driving', async () => false)
        assert.equal(fallback.length, 1)
        assert.equal(new URL(fallback[0].url).pathname, '/search')
    }
})

test('HarmonyOS requests route planning with coordinates and place search without them', () => {
    assert.deepEqual(harmonyDestination(place, 'transit'), {
        sceneType: 1,
        destinationName: place.placeName,
        destinationLatitude: 31.2304,
        destinationLongitude: 121.4737,
        vehicleType: 3,
    })
    assert.deepEqual(harmonyDestination(manual, 'walking'), {
        sceneType: 3,
        destinationName: place.placeName + ' ' + place.address,
    })
})

test('every native map query is declared in the corresponding platform configuration', async () => {
    for (const platform of ['ios', 'android']) {
        const ios = platform === 'ios'
        const path = ios ? '../ios/Fan/Info.plist' : '../android/app/src/main/AndroidManifest.xml'
        const config = readFileSync(new URL(path, import.meta.url), 'utf8')
        const queries = ios
            ? config.split('LSApplicationQueriesSchemes')[1].split('</array>')[0]
            : config.split('<queries>')[1].split('</queries>')[0]
        for (const target of [place, manual]) {
            const links = await availableMaps(platform, target, 'driving', installed)
            for (const { url } of links) {
                const scheme = new URL(url).protocol.slice(0, -1)
                if (scheme === 'https') continue
                const declaration = ios
                    ? `<string>${scheme}</string>`
                    : `android:scheme="${scheme}"`
                assert.ok(queries.includes(declaration), scheme)
            }
        }
    }
})
