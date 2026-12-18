import { useRef, useState } from 'react'
import { Linking, Platform, Text } from 'react-native'
import { PressableFeedback, Surface } from 'heroui-native'
import { Navigation } from 'lucide-react-native'
import type { Place, RouteMode } from '@fan/contracts'
import { colors } from '@fan/design-tokens'
import { device, harmony } from './device'
import { availableMaps, harmonyDestination, type MapLink } from './map-links'
import { Action, Sheet, styles } from './ui'

export function PlaceText({
    place,
    interactive = false,
}: {
    place: { placeName: string; address?: string | null }
    interactive?: boolean
}) {
    return (
        <Surface variant="transparent" style={[styles.transparent, interactive && styles.grow]}>
            <Text
                selectable={!interactive}
                style={[styles.body, interactive && { color: colors.accentText }]}
            >
                {place.placeName}
            </Text>
            {!!place.address && (
                <Text selectable={!interactive} style={styles.muted}>
                    {place.address}
                </Text>
            )}
        </Surface>
    )
}

export function MapNavigation({
    place,
    mode,
    showPlace = false,
}: {
    place: Place
    mode: RouteMode
    showPlace?: boolean
}) {
    const [links, setLinks] = useState<MapLink[]>()
    const [error, setError] = useState('')
    const opening = useRef(false)

    async function choose() {
        if (opening.current) return
        opening.current = true
        setError('')
        try {
            if (harmony && device.openMap) {
                try {
                    await device.openMap(harmonyDestination(place, mode))
                    return
                } catch {
                    setError('无法打开系统地图，请尝试网页版')
                }
            }
            setLinks(
                await availableMaps(Platform.OS, place, mode, (url) => Linking.canOpenURL(url)),
            )
        } finally {
            opening.current = false
        }
    }

    function close() {
        setLinks(undefined)
    }

    async function open(link: MapLink) {
        try {
            await Linking.openURL(link.url)
            close()
        } catch {
            setError(`无法打开${link.label}，请重试或选择其他地图`)
        }
    }

    const icon = <Navigation size={16} color={colors.accent} />
    return (
        <>
            {showPlace ? (
                <PressableFeedback
                    accessibilityRole="button"
                    accessibilityLabel={`导航到${place.placeName} ${place.address ?? ''}`}
                    style={[styles.row, { minHeight: 36 }]}
                    onPress={choose}
                >
                    <PlaceText place={place} interactive />
                    {icon}
                </PressableFeedback>
            ) : (
                <Action small variant="secondary" icon={icon} label="导航" onPress={choose} />
            )}
            {links && (
                <Sheet title="选择地图" close={close} error={error}>
                    <PlaceText place={place} />
                    {links.map((link) => (
                        <Action
                            key={link.label}
                            label={link.label}
                            variant="secondary"
                            onPress={() => open(link)}
                        />
                    ))}
                </Sheet>
            )}
        </>
    )
}
