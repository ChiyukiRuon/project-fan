import { useState } from 'react'
import { Linking, Text, View } from 'react-native'
import { Checkbox, PressableFeedback, useToast } from 'heroui-native'
import { PRIVACY_SECTIONS, PRIVACY_SUMMARY, PRIVACY_VERSION } from '@fan/core'
import { colors, radius } from '@fan/design-tokens'
import { Action, Panel, Sheet, styles } from './ui'

export function PrivacyPolicy() {
    const { toast } = useToast()
    return (
        <>
            <Text style={styles.muted}>更新日期 {PRIVACY_VERSION}</Text>
            <Text style={styles.body}>{PRIVACY_SUMMARY}</Text>
            {PRIVACY_SECTIONS.map(({ title, text, link }) => (
                <Panel key={title} title={title}>
                    <Text selectable style={styles.body}>
                        {text}
                    </Text>
                    {link && (
                        <PressableFeedback
                            accessibilityRole="link"
                            onPress={() =>
                                void Linking.openURL(link.url).catch(() =>
                                    toast.show({
                                        variant: 'danger',
                                        label: '无法打开链接，请稍后重试',
                                        placement: 'top',
                                    }),
                                )
                            }
                        >
                            <Text style={styles.accent}>《{link.label}》</Text>
                        </PressableFeedback>
                    )}
                </Panel>
            ))}
        </>
    )
}

export function PrivacyLink({
    accepted,
    onChange,
}: {
    accepted?: boolean
    onChange?: (accepted: boolean) => void
}) {
    const [open, setOpen] = useState(false)
    return (
        <>
            <View style={[styles.wrap, { justifyContent: 'center', gap: 0 }]}>
                {onChange && (
                    <PressableFeedback
                        accessibilityLabel="我已阅读并同意隐私政策"
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: accepted }}
                        style={[styles.row, { minHeight: 44 }]}
                        hitSlop={{ left: 10 }}
                        onPress={() => (accepted ? onChange(false) : setOpen(true))}
                    >
                        <View pointerEvents="none">
                            <Checkbox
                                isSelected={accepted}
                                style={{
                                    width: 24,
                                    height: 24,
                                    borderWidth: 2,
                                    borderRadius: radius.xs,
                                    borderColor: colors.accent,
                                    backgroundColor: accepted ? colors.accent : colors.surface,
                                }}
                            >
                                <Checkbox.Indicator iconProps={{ size: 20, strokeWidth: 2.75 }} />
                            </Checkbox>
                        </View>
                        <Text style={styles.body}>我已阅读并同意</Text>
                    </PressableFeedback>
                )}
                <PressableFeedback
                    accessibilityRole="link"
                    hitSlop={{ top: 10, bottom: 10 }}
                    onPress={() => setOpen(true)}
                >
                    <Text style={styles.accent}>《隐私政策》</Text>
                </PressableFeedback>
            </View>
            {open && (
                <Sheet title="饭计划隐私政策" close={() => setOpen(false)}>
                    <PrivacyPolicy />
                    {onChange && !accepted && (
                        <Action
                            label="我已阅读并同意"
                            onPress={() => {
                                onChange(true)
                                setOpen(false)
                            }}
                        />
                    )}
                </Sheet>
            )}
        </>
    )
}
