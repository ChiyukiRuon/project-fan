export const radius = {
    xs: 8,
    control: 12,
    md: 16,
    card: 20,
    sheet: 24,
    pill: 9999,
} as const

export const spacing = {
    xs: 4,
    sm: 8,
    small: 10,
    md: 14,
    lg: 20,
    large: 20,
    xl: 28,
    xxl: 36,
} as const

export const fontSize = {
    xs: 11,
    caption: 12,
    sm: 13,
    body: 15,
    md: 16,
    subtitle: 18,
    title: 22,
    heading: 28,
} as const

export const breakpoints = {
    mobile: 640,
    tablet: 860,
    desktop: 1140,
} as const

export const layout = {
    sidebarWidth: 232,
    sidebarCompactWidth: 200,
    contentMaxWidth: 1200,
    bottomNavHeight: 60,
} as const

export const motion = {
    durationFast: 120,
    durationNormal: 180,
    durationSheet: 260,
    easeOut: 'cubic-bezier(0.23, 1, 0.32, 1)',
    easeDrawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const
