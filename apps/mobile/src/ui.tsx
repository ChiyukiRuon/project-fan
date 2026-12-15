import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import {
    Avatar,
    Button,
    Card,
    Input,
    Label,
    Spinner,
    TextField,
    type ButtonVariant,
} from 'heroui-native'
import { getAvatarInitial } from '@fan/core'
import { colors, getAvatarTint } from '@fan/design-tokens'
import type { Profile } from '@fan/contracts'

export const styles = StyleSheet.create({
    fill: { flex: 1, backgroundColor: colors.background },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
    stack: { gap: 12 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    title: { fontSize: 25, fontWeight: '700', color: colors.foreground },
    heading: { fontSize: 18, fontWeight: '600', color: colors.foreground },
    body: { fontSize: 15, lineHeight: 22, color: colors.foreground },
    muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
    accent: { fontSize: 14, fontWeight: '600', color: colors.accentText },
    error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
})

export function Action({
    label,
    onPress,
    variant = 'primary',
    icon,
    disabled = false,
    small = false,
}: {
    label: string
    onPress: () => unknown
    variant?: ButtonVariant
    icon?: ReactNode
    disabled?: boolean
    small?: boolean
}) {
    const lock = useRef(false)
    const [pending, setPending] = useState(false)
    async function submit() {
        if (lock.current || disabled) return
        lock.current = true
        const timer = setTimeout(() => setPending(true), 150)
        try {
            await onPress()
        } finally {
            clearTimeout(timer)
            lock.current = false
            setPending(false)
        }
    }
    return (
        <Button
            variant={variant}
            size={small ? 'sm' : 'md'}
            isDisabled={disabled || pending}
            accessibilityLabel={label}
            onPress={submit}
        >
            <View style={[styles.row, { opacity: pending ? 0 : 1 }]}>
                {icon}
                <Button.Label>{label}</Button.Label>
            </View>
            {pending && (
                <View style={StyleSheet.absoluteFill}>
                    <View style={styles.center}>
                        <Spinner
                            size="sm"
                            color={variant === 'primary' ? colors.surface : colors.accent}
                        />
                    </View>
                </View>
            )}
        </Button>
    )
}

export function Waiting() {
    const [visible, setVisible] = useState(false)
    useEffect(() => {
        const timer = setTimeout(() => setVisible(true), 150)
        return () => clearTimeout(timer)
    }, [])
    return <View style={{ height: 52, justifyContent: 'center' }}>{visible && <Spinner />}</View>
}

export function Panel({ title, children }: { title?: string; children: ReactNode }) {
    return (
        <Card style={styles.stack}>
            {title && <Card.Title>{title}</Card.Title>}
            {children}
        </Card>
    )
}

export function Field({
    label,
    value,
    onChange,
    placeholder,
    maxLength = 160,
}: {
    label: string
    value: string
    onChange: (s: string) => void
    placeholder?: string
    maxLength?: number
}) {
    return (
        <TextField>
            <Label>{label}</Label>
            <Input
                value={value}
                autoCapitalize="none"
                maxLength={maxLength}
                placeholder={placeholder}
                onChangeText={onChange}
            />
        </TextField>
    )
}

export function Portrait({ person }: { person: Pick<Profile, 'avatarUrl' | 'displayName'> }) {
    const tint = getAvatarTint(person.displayName)
    return (
        <Avatar alt={person.displayName} size="sm" style={{ backgroundColor: tint.background }}>
            {person.avatarUrl && <Avatar.Image source={{ uri: person.avatarUrl }} />}
            <Avatar.Fallback>
                <Text style={{ color: tint.color }}>{getAvatarInitial(person.displayName)}</Text>
            </Avatar.Fallback>
        </Avatar>
    )
}
