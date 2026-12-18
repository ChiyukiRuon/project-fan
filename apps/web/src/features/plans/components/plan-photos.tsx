import { useRef, useState } from 'react'
import { Button, Card, Link, Spinner, Typography } from '@heroui/react'
import { Check, ImagePlus, Images } from 'lucide-react'
import { planPhotoMaxBytes, type PlanDetail } from '@fan/contracts'
import { formatPlanTime } from '@fan/core'
import { usePhotoUpload, type UploadPlanPhoto } from '@fan/hooks'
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
    return { data }
}

export function PhotoUpload({ id, upload }: { id: string; upload: UploadPlanPhoto }) {
    const input = useRef<HTMLInputElement>(null)
    const { select, saving, error, uploaded } = usePhotoUpload(id, upload)
    const pending = useDelayedFlag(saving)
    return (
        <div className={styles.upload}>
            <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void select(() => preparePhoto(file))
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
            {error && (
                <span role="alert" className={styles.error}>
                    {error}
                </span>
            )}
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
    const [selected, setSelected] = useState<string>()
    const photos = plan.photos ?? []
    const current = photos.find((photo) => photo.id === selected)
    return (
        <Card variant="secondary" className={styles.card}>
            <div className={styles.header}>
                <Typography.Heading level={4} className={styles.title}>
                    <Images size={17} aria-hidden="true" />
                    饭局照片{photos.length > 0 && ' · ' + photos.length}
                </Typography.Heading>
                {upload && <PhotoUpload id={plan.id} upload={upload} />}
            </div>
            {photos.length > 0 && (
                <div className={styles.grid}>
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
                            onPress={() => setSelected(photo.id)}
                        >
                            <img loading="lazy" src={photo.thumbnailUrl} alt="饭局照片" />
                        </Button>
                    ))}
                </div>
            )}
            {current && (
                <ModalSheet
                    open
                    title="饭局照片"
                    size="xl"
                    desktopPlacement="center"
                    onClose={() => setSelected(undefined)}
                >
                    <ModalBody>
                        <img className={styles.preview} src={current.url} alt="饭局照片" />
                        <p className={styles.caption}>
                            {resolveName(current.userId)} 上传 · {formatPlanTime(current.createdAt)}
                            {current.originalUrl && (
                                <>
                                    {' '}
                                    ·{' '}
                                    <Link
                                        href={current.originalUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        查看原图
                                    </Link>
                                </>
                            )}
                        </p>
                    </ModalBody>
                </ModalSheet>
            )}
        </Card>
    )
}
