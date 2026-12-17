import assert from 'node:assert/strict'
import test from 'node:test'
import { inputScrollDelta, sheetBounds } from '../src/sheet-layout.ts'

test('the picker fits between the safe area and keyboard without moving its parent', () => {
    assert.deepEqual(sheetBounds(844, 67, 508), { paddingBottom: 336, maxHeight: 441 })
    assert.deepEqual(sheetBounds(844, 67), { paddingBottom: 0, maxHeight: 777 })
    assert.deepEqual(sheetBounds(844, 67, 844), { paddingBottom: 0, maxHeight: 777 })
})

test('Android resizing only leaves the remaining keyboard overlap to avoid', () => {
    for (const height of [800, 600, 480]) {
        assert.deepEqual(sheetBounds(height, 32, 480), {
            maxHeight: 448,
            paddingBottom: height - 480,
        })
    }
    assert.deepEqual(sheetBounds(480, 32), { maxHeight: 448, paddingBottom: 0 })
})

test('scroll only enough to reveal the input within the body above the footer', () => {
    const viewport = { top: 120, bottom: 400 }
    assert.equal(inputScrollDelta(viewport, { top: 130, bottom: 180 }, 8), 0)
    assert.equal(inputScrollDelta(viewport, { top: 365, bottom: 415 }, 8), 23)
    assert.equal(inputScrollDelta(viewport, { top: 95, bottom: 145 }, 8), -33)
})

test('repeated keyboard layouts do not scroll an already revealed field again', () => {
    const viewport = { top: 120, bottom: 400 }
    const field = { top: 590, bottom: 640 }
    const delta = inputScrollDelta(viewport, field, 8)
    assert.equal(delta, 248)
    const visible = { top: field.top - delta, bottom: field.bottom - delta }
    assert.equal(inputScrollDelta(viewport, visible, 8), 0)
    assert.equal(inputScrollDelta({ top: 120, bottom: 760 }, visible, 8), 0)
})

test('reduce the gap when the keyboard leaves little room for the field', () => {
    const viewport = { top: 100, bottom: 154 }
    assert.equal(inputScrollDelta(viewport, { top: 102, bottom: 152 }, 8), 0)
    assert.equal(inputScrollDelta(viewport, { top: 120, bottom: 170 }, 8), 18)
})

test('keep a stable input position even when the visible area is smaller than the field', () => {
    const viewport = { top: 100, bottom: 140 }
    assert.equal(inputScrollDelta(viewport, { top: 100, bottom: 150 }, 8), 0)
    assert.equal(inputScrollDelta(viewport, { top: 130, bottom: 180 }, 8), 30)
})
