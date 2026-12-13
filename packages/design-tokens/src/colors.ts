export interface TonePalette {
    readonly bg: string
    readonly fg: string
}

export type StatusToneKey =
    | 'draft'
    | 'discussing'
    | 'confirmed'
    | 'completed'
    | 'cancelled'
    | 'archived'

export const colors = {
    // Brand & interactive
    accent: '#24744e',
    accentHover: '#1d6040',
    accentSoft: '#e6f4e9',
    accentSoftHover: '#d7ecd9',
    accentText: '#195c3a',
    accentRing: '#81ba90',
    accentForeground: '#ffffff',

    // Neutrals & surfaces
    foreground: '#1e2b24',
    background: '#f6f8f5',
    surface: '#ffffff',
    surfaceMuted: '#f1f5f0',
    surfaceSubtle: '#f8faf7',
    line: '#e4e9e2',
    lineStrong: '#cfd9cc',
    muted: '#66746b',
    mutedStrong: '#4a574f',

    // Semantic feedback
    danger: '#b93425',
    dangerSoft: '#fff1ef',
    dangerBorder: '#f8d2cd',
    warning: '#9e560d',
    warningSoft: '#fff3db',
    badgeAlert: '#f0643b',

    // Hero upcoming card
    heroBg: '#e4f2de',
    heroBgAccent: '#d6ebd0',
    heroFg: '#193f28',
    heroEyebrow: '#2d6b44',
    heroMuted: '#3b5d46',
    heroPillBg: '#ffffff',
    heroPillBgHover: '#f6fff3',
} as const

export const statusTones: Record<StatusToneKey, TonePalette> = {
    draft: { bg: '#eef1ee', fg: '#5a655e' },
    discussing: { bg: '#fff2d8', fg: '#9e560d' },
    confirmed: { bg: '#e2f5e7', fg: '#1e6e44' },
    completed: { bg: '#e8eff4', fg: '#3f5c73' },
    cancelled: { bg: '#fdece9', fg: '#a83c30' },
    archived: { bg: '#f0f1f0', fg: '#6d7570' },
}

export const memberResponseTones = {
    accepted: { bg: '#e4f5e9', fg: '#1e6e44' },
    invited: { bg: '#fff3db', fg: '#9e560d' },
    declined: { bg: '#fdece9', fg: '#a83c30' },
} as const

export const tints = [
    ['#ffead8', '#a1572e'],
    ['#e2f2ff', '#466c91'],
    ['#f1e8fd', '#7753a1'],
    ['#ffefd0', '#926022'],
    ['#d9f2e6', '#34795f'],
    ['#fce0de', '#a34d45'],
] as const

export interface AvatarTint {
    background: string
    color: string
}

export function getAvatarTint(text: string): AvatarTint {
    const code = text.charCodeAt(0)
    const index = Number.isNaN(code) ? 0 : code % tints.length
    const [background, color] = tints[index] ?? tints[0]
    return { background, color }
}
