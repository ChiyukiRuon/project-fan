import assert from 'node:assert/strict'
import test from 'node:test'
import { MAP_ZOOM, projectToStaticMap, STATIC_MAP_SIZE, travelMap, travelCamera } from '@fan/core'

const end = { longitude: 120.1, latitude: 30.1 }
const start = { longitude: 120.11, latitude: 30.11 }
const base = { durationSeconds: 1200, distanceMeters: 10000 }

test('all alternatives fit above the route sheet at phone and desktop sizes', () => {
    const map = travelMap(start, end, [
        {
            ...base,
            lines: [
                [
                    [120.11, 30.11],
                    [120.3, 30.4],
                ],
                [
                    [120.3, 30.4],
                    [120.1, 30.1],
                ],
            ],
        },
        {
            ...base,
            lines: [
                [
                    [120.11, 30.11],
                    [119.9, 30],
                ],
                [
                    [120, 30],
                    [120.1, 30.1],
                ],
            ],
        },
        base,
    ])
    assert.deepEqual(
        map.paths.map((p) => [p.index, p.points.length]),
        [
            [0, 3],
            [1, 2],
            [1, 2],
        ],
    )
    for (const [w, h, panel] of [
        [375, 812, 362],
        [1240, 900, 370],
    ] as const) {
        const camera = travelCamera(map, w, h, panel)
        for (const { points } of map.paths)
            for (const [longitude, latitude] of points) {
                const { xPercent, yPercent } = projectToStaticMap(
                    { longitude, latitude },
                    camera,
                    camera.zoom,
                )
                const x = w / 2 + ((xPercent - 50) * STATIC_MAP_SIZE.width) / 100
                const y = h / 2 + ((yPercent - 50) * STATIC_MAP_SIZE.height) / 100
                assert.ok(x >= 47 && x <= w - 47)
                assert.ok(y >= 51 && y <= h - panel - 51)
            }
    }
})
test('empty, manual and coincident endpoints have valid camera positions', () => {
    assert.equal(travelCamera(travelMap(), 390, 844, 320).zoom, MAP_ZOOM.overview)
    assert.equal(travelMap(undefined, end).pins[0]?.index, 1)
    const camera = travelCamera(travelMap(end, end), 390, 844, 320)
    assert.equal(camera.zoom, MAP_ZOOM.default)
    assert.ok(Number.isFinite(camera.latitude))
})
