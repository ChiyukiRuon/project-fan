import { useState } from 'react'
import { Image, Linking, Text, View, useWindowDimensions } from 'react-native'
import { Card, PressableFeedback } from 'heroui-native'
import { Check, ImagePlus } from 'lucide-react-native'
import type { PlanDetail } from '@fan/contracts'
import { formatPlanTime } from '@fan/core'
import { colors, radius } from '@fan/design-tokens'
import { usePhotoUpload, type UploadPlanPhoto } from '@fan/hooks'
import { device } from './device'
import { Action, Panel, Sheet, styles } from './ui'

async function preparePhoto() {
    const file = await device.pickPlanPhoto()
    if (!file) return null
    const data = new FormData()
    // React Native 的 FormData 通过文件 URI 读取原件，避免在 JS 中复制大文件。
    const part = { uri: file.uri, name: 'photo', type: 'application/octet-stream' }
    data.append('photo', part as unknown as Blob)
    for (const name of ['preview', 'thumbnail'] as const) {
        const jpeg = { uri: file[name], name: name + '.jpg', type: 'image/jpeg' }
        data.append(name, jpeg as unknown as Blob)
    }
    return {
        data,
        release: async () => {
            await device.releasePlanPhoto(file.preview)
        },
    }
}

export function PhotoUpload({ id, upload }: { id: string; upload: UploadPlanPhoto }) {
    const { select, error, uploaded } = usePhotoUpload(id, upload)
    const Icon = uploaded ? Check : ImagePlus
    return (
        <View style={styles.wrap}>
            <Action
                small
                label={uploaded ? '照片上传成功' : '上传饭局照片'}
                icon={<Icon size={16} color={colors.surface} />}
                onPress={() => select(preparePhoto)}
            />
            {!!error && <Text style={styles.error}>{error}</Text>}
        </View>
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
    const { height } = useWindowDimensions()
    const [selected, setSelected] = useState<string>()
    const photos = plan.photos ?? []
    const current = photos.find((photo) => photo.id === selected)
    return (
        <Panel>
            <Card.Header style={[styles.wrap, { justifyContent: 'space-between' }]}>
                <Card.Title>饭局照片{photos.length > 0 ? ' · ' + photos.length : ''}</Card.Title>
                {upload && <PhotoUpload id={plan.id} upload={upload} />}
            </Card.Header>
            {photos.length > 0 && (
                <View style={styles.wrap}>
                    {photos.map((photo, index) => (
                        <PressableFeedback
                            key={photo.id}
                            accessibilityRole="button"
                            accessibilityLabel={
                                '查看' +
                                resolveName(photo.userId) +
                                '上传的第' +
                                (index + 1) +
                                '张照片'
                            }
                            onPress={() => setSelected(photo.id)}
                        >
                            <Image
                                source={{ uri: photo.thumbnailUrl }}
                                style={{
                                    width: 84,
                                    height: 84,
                                    borderRadius: radius.control,
                                    backgroundColor: colors.surfaceMuted,
                                }}
                            />
                        </PressableFeedback>
                    ))}
                </View>
            )}
            {current && (
                <Sheet title="饭局照片" close={() => setSelected(undefined)}>
                    <Image
                        source={{ uri: current.url }}
                        resizeMode="contain"
                        style={{ width: '100%', height: height * 0.6 }}
                    />
                    <Text style={styles.muted}>
                        {resolveName(current.userId)} 上传 · {formatPlanTime(current.createdAt)}
                    </Text>
                    {current.originalUrl && (
                        <Action
                            label="查看原图"
                            variant="secondary"
                            onPress={() => Linking.openURL(current.originalUrl!)}
                        />
                    )}
                </Sheet>
            )}
        </Panel>
    )
}
