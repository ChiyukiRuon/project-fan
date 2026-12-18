import { useRef, useState } from 'react'
import { isValidDisplayName, type MyProfile } from '@fan/contracts'
import {
    avatarCrop,
    avatarFrame,
    getErrorText,
    prepareAvatar,
    type CropAvatar,
    type AvatarImage,
    type AvatarCrop,
} from '@fan/core'
import type { WorkspaceState } from './use-workspace.ts'

interface Selection {
    image: AvatarImage
    crop: AvatarCrop
    zoom: number
}

export function useProfileEditor(
    profile: MyProfile,
    saveProfile: WorkspaceState['saveProfile'],
    cropImage: CropAvatar,
    close: () => void,
) {
    const [name, setName] = useState(profile.displayName)
    const [selection, setSelection] = useState<Selection>()
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const [picking, setPicking] = useState(false)
    const lock = useRef(false)
    const nickname = name.trim()
    const valid = isValidDisplayName(nickname)
    const changed = !!selection || nickname !== profile.displayName
    const zoom = selection?.zoom ?? 1

    async function pick(load: () => Promise<AvatarImage | null>) {
        if (lock.current) return
        lock.current = true
        setPicking(true)
        setError('')
        try {
            const image = await load()
            if (image) setSelection({ image, crop: avatarCrop(image, 1), zoom: 1 })
        } catch {
            setError('无法读取图片，请重新选择')
        } finally {
            lock.current = false
            setPicking(false)
        }
    }

    function adjust(step: number, dx = 0, dy = 0) {
        setSelection((current) => {
            if (!current) return current
            const zoom = Math.max(1, Math.min(4, current.zoom + step))
            return {
                image: current.image,
                zoom,
                crop: avatarCrop(current.image, zoom, current.crop, dx, dy),
            }
        })
    }

    async function save() {
        if (!valid || !changed || lock.current) return
        lock.current = true
        setSaving(true)
        setError('')
        try {
            let avatar: string | undefined
            if (selection) {
                const { image, crop } = selection
                try {
                    avatar = await prepareAvatar(
                        image,
                        {
                            ...crop,
                            x: Math.round(crop.x),
                            y: Math.round(crop.y),
                        },
                        cropImage,
                    )
                } catch {
                    setError('裁剪失败，请重新选择图片')
                    return
                }
            }
            await saveProfile(nickname, avatar)
            close()
        } catch (err) {
            setError(getErrorText(err))
        } finally {
            lock.current = false
            setSaving(false)
        }
    }

    const scale = selection ? avatarFrame / selection.crop.size : 1
    return {
        name,
        setName,
        pick,
        picking,
        save,
        saving,
        canSave: valid && changed,
        error: !valid ? '请输入 1 至 64 个字符的单行昵称' : error,
        image: selection?.image,
        imageStyle: selection && {
            width: selection.image.width * scale,
            height: selection.image.height * scale,
            left: -selection.crop.x * scale,
            top: -selection.crop.y * scale,
        },
        zoom,
        adjust,
        undo: () => {
            setSelection(undefined)
            setError('')
        },
    }
}
