import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Button, Card, Link, Spinner, toast, Typography } from '@heroui/react'
import { Check, ChevronLeft, ChevronRight, ImagePlus, Images } from 'lucide-react'
import { planPhotoMaxBytes, type PlanDetail } from '@fan/contracts'
import { formatPlanTime } from '@fan/core'
import { usePhotoGallery, usePhotoUpload, type UploadPlanPhoto } from '@fan/hooks'
import { ModalBody, ModalSheet, useDelayedFlag } from '../../../ui'
import { photoPreviews } from '../../../ui/load-image'
import styles from './plan-photos.module.css'

async function preparePhoto(file: File) {
    if (file.size > planPhotoMaxBytes) throw new Error('photo_too_large')
    const { preview, thumbnail } = await photoPreviews(file)
    const data = new FormData()
    data.append('photo', file, 'photo')
    data.append('preview', preview, 'preview.jpg')
    data.append('thumbnail', thumbnail, 'thumbnail.jpg')
    return data
}

export function PhotoUpload({ id, upload }: { id: string; upload: UploadPlanPhoto }) {
    const input = useRef<HTMLInputElement>(null)
    const { select, saving, uploaded } = usePhotoUpload(id, upload, toast.danger)
    const pending = useDelayedFlag(saving)
    return (
        <div className={styles.upload}>
            <input
                ref={input}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                    const files = Array.from(event.target.files ?? [])
                    event.target.value = ''
                    if (files.length) void select(async () => files, preparePhoto)
                }}
            />
            <Button
                type="button"
                size="sm"
                isDisabled={pending}
                onPress={() => input.current?.click()}
            >
                <span className={styles.icon}>
                    {pending ? (
                        <Spinner size="sm" aria-label="上传中" />
                    ) : uploaded ? (
                        <Check size={16} />
                    ) : (
                        <ImagePlus size={16} />
                    )}
                </span>
                <span aria-live="polite" className={styles.label}>
                    {uploaded ? '上传成功' : '上传饭局照片'}
                </span>
            </Button>
        </div>
    )
}

export function PlanPhotos({
    plan,
    upload,
    resolveName,
}: {
    plan: PlanDetail
    upload?: UploadPlanPhoto
    resolveName: (id: string) => string
}) {
    const photos = plan.photos ?? []
    const gallery = usePhotoGallery(photos)
    const { current, slides, index } = gallery
    const list = useRef<HTMLDivElement>(null)
    const hasPhotos = photos.length > 0
    const { setWidth } = gallery
    useLayoutEffect(() => {
        const el = list.current
        if (!el) return
        setWidth(el.clientWidth)
        const observer = new ResizeObserver(([entry]) => {
            if (entry) setWidth(entry.contentRect.width)
        })
        observer.observe(el)
        return () => observer.disconnect()
    }, [hasPhotos, setWidth])
    const track = useRef<HTMLDivElement>(null)
    const initial = useRef(0)
    function move(next: number) {
        const el = track.current
        if (el && slides[next]) el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
    }
    const opened = !!current
    useLayoutEffect(() => {
        const el = track.current
        if (!opened || !el) return
        const resize = new ResizeObserver(() => {
            el.scrollLeft = initial.current * el.clientWidth
        })
        el.scrollLeft = initial.current * el.clientWidth
        resize.observe(el)
        return () => resize.disconnect()
    }, [opened])
    return (
        <Card variant="secondary" className={styles.card}>
            <div className={styles.header}>
                <Typography.Heading level={4} className={styles.title}>
                    <Images size={17} aria-hidden="true" />
                    饭局照片{photos.length > 0 && ' · ' + photos.length}
                </Typography.Heading>
                {upload && <PhotoUpload id={plan.id} upload={upload} />}
            </div>
            {hasPhotos && (
                <div
                    ref={list}
                    className={gallery.expanded ? styles.grid : styles.strip}
                    style={
                        {
                            gap: gallery.gap,
                            '--thumbnail-size': gallery.thumbnailSize + 'px',
                        } as CSSProperties
                    }
                >
                    {photos.map((photo, index) => (
                        <Button
                            key={photo.id}
                            className={styles.thumbnail}
                            variant="ghost"
                            aria-label={
                                '查看' +
                                resolveName(photo.userId) +
                                '上传的第' +
                                (index + 1) +
                                '张照片'
                            }
                            onPress={() => {
                                initial.current = index
                                gallery.open(index)
                            }}
                        >
                            <img loading="lazy" src={photo.thumbnailUrl} alt="饭局照片" />
                        </Button>
                    ))}
                </div>
            )}
            {gallery.canExpand && (
                <Button
                    size="sm"
                    variant="ghost"
                    className={styles.toggle}
                    aria-expanded={gallery.expanded}
                    onPress={gallery.toggle}
                >
                    {gallery.expanded ? '收起' : '展开全部'} · {photos.length} 张
                </Button>
            )}
            {current && (
                <ModalSheet
                    open
                    title={`饭局照片 · ${index + 1} / ${slides.length}`}
                    size="xl"
                    desktopPlacement="center"
                    onClose={gallery.close}
                >
                    <ModalBody>
                        <div
                            className={styles.viewer}
                            onKeyDown={(event) => {
                                if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                                    event.preventDefault()
                                    move(index + (event.key === 'ArrowRight' ? 1 : -1))
                                }
                            }}
                        >
                            <div
                                className={styles.track}
                                ref={track}
                                tabIndex={0}
                                role="region"
                                aria-label="左右滑动查看照片"
                                onScroll={(event) => {
                                    const el = event.currentTarget
                                    if (!el.clientWidth) return
                                    const next = Math.round(el.scrollLeft / el.clientWidth)
                                    if (slides[next]) {
                                        initial.current = next
                                        gallery.select(next)
                                    }
                                }}
                            >
                                {slides.map((photo, i) => (
                                    <img
                                        key={photo.id}
                                        className={styles.preview}
                                        alt="饭局照片"
                                        aria-hidden={i !== index}
                                        draggable={false}
                                        loading={Math.abs(index - i) <= 1 ? 'eager' : 'lazy'}
                                        src={photo.url}
                                    />
                                ))}
                            </div>
                            {slides.length > 1 && (
                                <>
                                    <Button
                                        isIconOnly
                                        size="sm"
                                        variant="secondary"
                                        className={styles.prev}
                                        aria-label="上一张"
                                        isDisabled={index === 0}
                                        onPress={() => move(index - 1)}
                                    >
                                        <ChevronLeft size={20} />
                                    </Button>
                                    <Button
                                        isIconOnly
                                        size="sm"
                                        variant="secondary"
                                        className={styles.next}
                                        aria-label="下一张"
                                        isDisabled={index === slides.length - 1}
                                        onPress={() => move(index + 1)}
                                    >
                                        <ChevronRight size={20} />
                                    </Button>
                                </>
                            )}
                        </div>
                        <p className={styles.caption}>
                            {resolveName(current.userId)} 上传 · {formatPlanTime(current.createdAt)}
                        </p>
                        <div className={styles.actions}>
                            {current.originalUrl && (
                                <Link href={current.originalUrl} target="_blank" rel="noreferrer">
                                    查看原图
                                </Link>
                            )}
                            <Link
                                href={current.downloadUrl ?? current.previewDownloadUrl}
                                rel="noreferrer"
                                download
                            >
                                {current.originalUrl ? '保存原图' : '保存照片'}
                            </Link>
                        </div>
                    </ModalBody>
                </ModalSheet>
            )}
        </Card>
    )
}
