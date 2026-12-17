export function sheetBounds(windowHeight: number, top: number, keyboardTop?: number) {
    // Android 可能已经缩小了弹窗窗口，只补足键盘仍然覆盖的部分。
    const bottom =
        keyboardTop !== undefined && keyboardTop > 0
            ? Math.min(windowHeight, keyboardTop)
            : windowHeight
    return {
        paddingBottom: windowHeight - bottom,
        maxHeight: Math.max(0, bottom - top),
    }
}

type Bounds = { top: number; bottom: number }

export function inputScrollDelta(viewport: Bounds, input: Bounds, gap: number) {
    const space = viewport.bottom - viewport.top - (input.bottom - input.top)
    if (space <= 0) return input.top - viewport.top
    const margin = Math.min(gap, space / 2)
    if (input.top < viewport.top + margin) return input.top - viewport.top - margin
    return Math.max(0, input.bottom - viewport.bottom + margin)
}
