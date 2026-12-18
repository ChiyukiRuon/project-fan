import { useEffect, useState } from 'react'
import { planPhotoOriginalLifetimeMs, type PlanPhoto } from '@fan/contracts'

const thumbnailSize = 84
const gap = 8

export function usePhotoGallery(photos: readonly PlanPhoto[]) {
    const [width, setWidth] = useState(0)
    const [expanded, setExpanded] = useState(false)
    const canExpand =
        width > 0 && photos.length > 1 && photos.length * (thumbnailSize + gap) - gap > width
    const [viewer, setViewer] = useState<{ first: string; index: number }>()
    // 新照片按时间倒序插入。预览期间保留打开时的起点，续签后仍使用最新链接。
    const slides = viewer
        ? photos.slice(
              Math.max(
                  0,
                  photos.findIndex((p) => p.id === viewer.first),
              ),
          )
        : []
    const index = viewer?.index ?? 0
    const photo = slides[index]
    const deadline = photo?.originalUrl
        ? Date.parse(photo.createdAt) + planPhotoOriginalLifetimeMs
        : 0
    const [, refresh] = useState(0)
    const hasOriginal = deadline > Date.now()
    useEffect(() => {
        if (!hasOriginal) return
        const timer = setTimeout(() => refresh((n) => n + 1), Math.max(0, deadline - Date.now()))
        return () => clearTimeout(timer)
    }, [deadline, hasOriginal])
    function open(index: number) {
        const first = photos[0]
        if (first && photos[index]) setViewer({ first: first.id, index })
    }
    function select(next: number) {
        if (next !== index && slides[next])
            setViewer((current) => current && { ...current, index: next })
    }
    return {
        thumbnailSize,
        gap,
        setWidth,
        canExpand,
        expanded: canExpand && expanded,
        toggle: () => setExpanded((value) => !value),
        slides,
        index,
        current: photo && {
            ...photo,
            originalUrl: hasOriginal ? photo.originalUrl : undefined,
            downloadUrl: hasOriginal ? photo.downloadUrl : undefined,
        },
        open,
        select,
        close: () => setViewer(undefined),
    }
}
