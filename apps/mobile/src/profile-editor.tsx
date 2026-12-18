import { Text, View } from 'react-native'
import { Avatar, Button } from 'heroui-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { ImagePlus, Minus, Plus, Undo2 } from 'lucide-react-native'
import type { MyProfile } from '@fan/contracts'
import { avatarFrame } from '@fan/core'
import { colors } from '@fan/design-tokens'
import { useProfileEditor, type WorkspaceState } from '@fan/hooks'
import { device } from './device'
import { Action, Field, Portrait, Sheet, styles, useDelayedFlag } from './ui'

export function ProfileEditor({
    profile,
    saveProfile,
    close,
}: {
    profile: MyProfile
    saveProfile: WorkspaceState['saveProfile']
    close: () => void
}) {
    const editor = useProfileEditor(
        profile,
        saveProfile,
        (image, crop, side) => device.cropAvatar(image.uri, crop.x, crop.y, crop.size, side),
        close,
    )
    const picking = useDelayedFlag(editor.picking)
    const pan = Gesture.Pan()
        .runOnJS(true)
        .onChange(({ changeX, changeY }) => editor.adjust(0, changeX, changeY))
    return (
        <Sheet
            title="编辑个人信息"
            close={close}
            error={editor.error}
            footer={
                <Action label="保存" disabled={!editor.canSave || picking} onPress={editor.save} />
            }
        >
            <View style={{ alignItems: 'center', gap: 10 }}>
                {editor.image ? (
                    <>
                        <GestureDetector gesture={pan}>
                            <Avatar
                                alt="拖动调整头像"
                                animation="disable-all"
                                style={{
                                    width: avatarFrame,
                                    height: avatarFrame,
                                    borderRadius: avatarFrame / 2,
                                    overflow: 'hidden',
                                }}
                            >
                                <Avatar.Image
                                    source={{ uri: editor.image.uri }}
                                    style={[{ position: 'absolute' }, editor.imageStyle]}
                                />
                            </Avatar>
                        </GestureDetector>
                        <View style={styles.row}>
                            <Button
                                variant="ghost"
                                isIconOnly
                                accessibilityLabel="缩小"
                                isDisabled={editor.zoom <= 1}
                                onPress={() => editor.adjust(-0.25)}
                            >
                                <Minus color={colors.foreground} size={18} />
                            </Button>
                            <Text style={[styles.body, { width: 48, textAlign: 'center' }]}>
                                {editor.zoom * 100}%
                            </Text>
                            <Button
                                variant="ghost"
                                isIconOnly
                                accessibilityLabel="放大"
                                isDisabled={editor.zoom >= 4}
                                onPress={() => editor.adjust(0.25)}
                            >
                                <Plus color={colors.foreground} size={18} />
                            </Button>
                            <Button
                                variant="ghost"
                                isIconOnly
                                accessibilityLabel="撤销更换头像"
                                onPress={editor.undo}
                            >
                                <Undo2 color={colors.foreground} size={18} />
                            </Button>
                        </View>
                    </>
                ) : (
                    <Portrait
                        person={{
                            displayName: editor.name.trim() || profile.displayName,
                            avatarUrl: profile.avatarUrl,
                        }}
                        size={84}
                    />
                )}
                <Action
                    label="更换头像"
                    small
                    variant="secondary"
                    icon={<ImagePlus size={16} color={colors.accentText} />}
                    onPress={() => editor.pick(() => device.pickAvatar())}
                />
            </View>
            <Field label="昵称" maxLength={128} value={editor.name} onChange={editor.setName} />
        </Sheet>
    )
}
