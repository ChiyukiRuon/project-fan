import { useRef } from 'react'
import { Avatar as HeroAvatar, Button, Form, Spinner } from '@heroui/react'
import { ImagePlus, Minus, Plus, Undo2 } from 'lucide-react'
import type { MyProfile } from '@fan/contracts'
import { avatarFrame, type AvatarImage, type AvatarCrop } from '@fan/core'
import { useProfileEditor, type WorkspaceState } from '@fan/hooks'
import { Avatar, ModalBody, ModalFooter, ModalSheet, TextField, useDelayedFlag } from '../../ui'
import { loadImage } from '../../ui/load-image'
import styles from './profile-editor.module.css'

async function cropImage(source: AvatarImage, { x, y, size }: AvatarCrop, side: number) {
    const image = new Image()
    image.src = source.uri
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    canvas.getContext('2d')!.drawImage(image, x, y, size, size, 0, 0, side, side)
    return canvas.toDataURL('image/jpeg', 0.9)
}

export function ProfileEditor({
    profile,
    saveProfile,
    close,
}: {
    profile: MyProfile
    saveProfile: WorkspaceState['saveProfile']
    close: () => void
}) {
    const file = useRef<HTMLInputElement>(null)
    const drag = useRef<{ x: number; y: number }>(null)
    const editor = useProfileEditor(profile, saveProfile, cropImage, close)
    const saving = useDelayedFlag(editor.saving)
    const picking = useDelayedFlag(editor.picking)
    return (
        <ModalSheet open title="编辑个人信息" size="compact" onClose={close}>
            <Form
                className={styles.form}
                onSubmit={(event) => {
                    event.preventDefault()
                    void editor.save()
                }}
            >
                <ModalBody>
                    <div className={styles.photo}>
                        {editor.image ? (
                            <HeroAvatar
                                className={styles.frame}
                                style={{ width: avatarFrame, height: avatarFrame }}
                                role="group"
                                aria-label="拖动调整头像，方向键移动"
                                tabIndex={0}
                                onKeyDown={(event) => {
                                    const { key } = event
                                    if (
                                        ![
                                            'ArrowLeft',
                                            'ArrowRight',
                                            'ArrowUp',
                                            'ArrowDown',
                                        ].includes(key)
                                    )
                                        return
                                    event.preventDefault()
                                    editor.adjust(
                                        0,
                                        key === 'ArrowLeft' ? -8 : key === 'ArrowRight' ? 8 : 0,
                                        key === 'ArrowUp' ? -8 : key === 'ArrowDown' ? 8 : 0,
                                    )
                                }}
                                onPointerDown={(event) => {
                                    if (!event.isPrimary) return
                                    event.currentTarget.setPointerCapture(event.pointerId)
                                    drag.current = { x: event.clientX, y: event.clientY }
                                }}
                                onPointerMove={(event) => {
                                    if (
                                        !drag.current ||
                                        !event.currentTarget.hasPointerCapture(event.pointerId)
                                    )
                                        return
                                    editor.adjust(
                                        0,
                                        event.clientX - drag.current.x,
                                        event.clientY - drag.current.y,
                                    )
                                    drag.current = { x: event.clientX, y: event.clientY }
                                }}
                                onLostPointerCapture={() => {
                                    drag.current = null
                                }}
                            >
                                <HeroAvatar.Image
                                    src={editor.image.uri}
                                    alt=""
                                    draggable={false}
                                    style={{
                                        ...editor.imageStyle,
                                        position: 'absolute',
                                        maxWidth: 'none',
                                    }}
                                />
                            </HeroAvatar>
                        ) : (
                            <Avatar
                                name={editor.name.trim() || profile.displayName}
                                avatarUrl={profile.avatarUrl}
                                className={styles.preview}
                            />
                        )}
                        {editor.image && (
                            <div className={styles.controls}>
                                <Button
                                    type="button"
                                    isIconOnly
                                    variant="ghost"
                                    aria-label="缩小"
                                    isDisabled={editor.zoom <= 1}
                                    onPress={() => editor.adjust(-0.25)}
                                >
                                    <Minus size={18} />
                                </Button>
                                <span>{editor.zoom * 100}%</span>
                                <Button
                                    type="button"
                                    isIconOnly
                                    variant="ghost"
                                    aria-label="放大"
                                    isDisabled={editor.zoom >= 4}
                                    onPress={() => editor.adjust(0.25)}
                                >
                                    <Plus size={18} />
                                </Button>
                                <Button
                                    type="button"
                                    isIconOnly
                                    variant="ghost"
                                    aria-label="撤销更换头像"
                                    onPress={editor.undo}
                                >
                                    <Undo2 size={18} />
                                </Button>
                            </div>
                        )}
                        <input
                            hidden
                            ref={file}
                            type="file"
                            accept="image/*"
                            onChange={(event) => {
                                const selected = event.target.files?.[0]
                                event.target.value = ''
                                if (selected) void editor.pick(() => loadImage(selected))
                            }}
                        />
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            isDisabled={picking}
                            onPress={() => file.current?.click()}
                        >
                            {picking ? <Spinner size="sm" /> : <ImagePlus size={16} />}
                            更换头像
                        </Button>
                    </div>
                    <TextField
                        label="昵称"
                        value={editor.name}
                        onChange={editor.setName}
                        maxLength={128}
                        autoComplete="nickname"
                    />
                    {editor.error && (
                        <p role="alert" className={styles.error}>
                            {editor.error}
                        </p>
                    )}
                </ModalBody>
                <ModalFooter>
                    <Button type="button" variant="ghost" onPress={close}>
                        取消
                    </Button>
                    <Button type="submit" isDisabled={!editor.canSave || saving || picking}>
                        <span style={{ visibility: saving ? 'hidden' : 'visible' }}>保存</span>
                        {saving && (
                            <Spinner size="sm" className={styles.spinner} aria-label="保存中" />
                        )}
                    </Button>
                </ModalFooter>
            </Form>
        </ModalSheet>
    )
}
