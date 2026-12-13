import { colors, fontSize, layout, motion, radius, spacing } from '@fan/design-tokens'

function toKebab(key: string) {
    return key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())
}

export function applyTheme() {
    const style = document.documentElement.style

    for (const [key, value] of Object.entries(colors)) {
        style.setProperty('--' + toKebab(key), value)
    }

    for (const [key, value] of Object.entries(radius)) {
        style.setProperty('--radius-' + toKebab(key), value + 'px')
    }
    style.setProperty('--radius', radius.control + 'px')
    style.setProperty('--card-radius', radius.card + 'px')

    for (const [key, value] of Object.entries(spacing)) {
        style.setProperty('--space-' + toKebab(key), value + 'px')
    }

    for (const [key, value] of Object.entries(fontSize)) {
        style.setProperty('--text-' + toKebab(key), value + 'px')
    }

    for (const [key, value] of Object.entries(layout)) {
        style.setProperty('--layout-' + toKebab(key), value + 'px')
    }

    style.setProperty('--duration-fast', motion.durationFast + 'ms')
    style.setProperty('--duration-normal', motion.durationNormal + 'ms')
    style.setProperty('--duration-sheet', motion.durationSheet + 'ms')
    style.setProperty('--ease-out', motion.easeOut)
    style.setProperty('--ease-drawer', motion.easeDrawer)
}
