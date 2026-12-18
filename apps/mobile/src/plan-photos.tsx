import { useState } from 'react'
import {
    FlatList,
    Image,
    Linking,
    Platform,
    ScrollView,
    Text,
    View,
    useWindowDimensions,
} from 'react-native'
import { Card, PressableFeedback, useToast } from 'heroui-native'
import { Check, ImagePlus } from 'lucide-react-native'
import type { PlanDetail, PlanPhoto } from '@fan/contracts'
import { formatPlanTime } from '@fan/core'
import { colors, radius } from '@fan/design-tokens'
import { usePhotoGallery, usePhotoUpload, type UploadPlanPhoto } from '@fan/hooks'
import { device } from './device'
import { Action, Panel, Sheet, styles } from './ui'

async function preparePhoto(id: string) {
    const file = await device.preparePlanPhoto(id)
    const data = new FormData()
    // React Native 的 FormData 通过文件 URI 读取原件，避免在 JS 中复制大文件。
    const part = { uri: file.uri, name: 'photo', type: 'application/octet-stream' }
    data.append('photo', part as unknown as Blob)
    for (const name of ['preview', 'thumbnail'] as const) {
        const jpeg = { uri: file[name], name: name + '.jpg', type: 'image/jpeg' }
        data.append(name, jpeg as unknown as Blob)
    }
    return data
}

export function PhotoUpload({ id, upload }: { id: string; upload: UploadPlanPhoto }) {
    const { toast } = useToast()
    const { select, uploaded } = usePhotoUpload(id, upload, (label) =>
        toast.show({ label, variant: 'danger', placement: 'top' }),
    )
    const Icon = uploaded ? Check : ImagePlus
    return (
        <Action
            small
            label={uploaded ? '照片上传成功' : '上传饭局照片'}
            icon={<Icon size={16} color={colors.surface} />}
            onPress={() =>
                select(
                    () => device.pickPlanPhotos(),
                    preparePhoto,
                    (item) => device.releasePlanPhoto(item),
                )
            }
        />
    )
}

function PhotoActions({ photo }: { photo: PlanPhoto }) {
    const { toast } = useToast()
    const [saved, setSaved] = useState(false)
    const { originalUrl } = photo
    const name = originalUrl ? '原图' : '照片'
    async function open(url: string) {
        try {
            await Linking.openURL(url)
        } catch {
            toast.show({
                label: '无法打开' + name + '，请稍后重试',
                variant: 'danger',
                placement: 'top',
            })
        }
    }
    async function save() {
        if (Platform.OS === 'android' && Platform.Version < 29) {
            return open(photo.downloadUrl ?? photo.previewDownloadUrl)
        }
        try {
            if (await device.savePlanPhoto(originalUrl ?? photo.url)) setSaved(true)
        } catch (error) {
            const denied =
                error instanceof Error && 'code' in error && error.code === 'photo_denied'
            toast.show({
                label: '无法保存' + name,
                variant: 'danger',
                placement: 'top',
                description: denied
                    ? '请在系统设置中允许饭计划添加照片到相册'
                    : '请检查网络和可用空间后重试',
            })
        }
    }
    return (
        <View style={styles.row}>
            {originalUrl && (
                <View style={styles.grow}>
                    <Action
                        label="查看原图"
                        variant="secondary"
                        onPress={() => open(originalUrl)}
                    />
                </View>
            )}
            <View style={styles.grow}>
                <Action
                    label={saved ? '已保存到相册' : '保存' + name}
                    disabled={saved}
                    onPress={save}
                />
            </View>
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
    const [width, setWidth] = useState(0)
    const photos = plan.photos ?? []
    const gallery = usePhotoGallery(photos)
    const { current, slides, index } = gallery
    const thumbnails = photos.map((photo, i) => (
        <PressableFeedback
            key={photo.id}
            accessibilityRole="button"
            accessibilityLabel={`查看${resolveName(photo.userId)}上传的第${i + 1}张照片`}
            onPress={() => gallery.open(i)}
        >
            <Image
                source={{ uri: photo.thumbnailUrl }}
                style={{
                    width: gallery.thumbnailSize,
                    height: gallery.thumbnailSize,
                    borderRadius: radius.control,
                    backgroundColor: colors.surfaceMuted,
                }}
            />
        </PressableFeedback>
    ))
    return (
        <Panel>
            <Card.Header style={[styles.wrap, { justifyContent: 'space-between' }]}>
                <Card.Title>饭局照片{photos.length > 0 ? ' · ' + photos.length : ''}</Card.Title>
                {upload && <PhotoUpload id={plan.id} upload={upload} />}
            </Card.Header>
            {photos.length > 0 &&
                (gallery.expanded ? (
                    <View
                        style={[styles.wrap, { gap: gallery.gap }]}
                        onLayout={(e) => gallery.setWidth(e.nativeEvent.layout.width)}
                    >
                        {thumbnails}
                    </View>
                ) : (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        onLayout={(e) => gallery.setWidth(e.nativeEvent.layout.width)}
                        contentContainerStyle={{ gap: gallery.gap }}
                    >
                        {thumbnails}
                    </ScrollView>
                ))}
            {gallery.canExpand && (
                <Action
                    small
                    variant="ghost"
                    label={`${gallery.expanded ? '收起' : '展开全部'} · ${photos.length} 张`}
                    onPress={gallery.toggle}
                />
            )}
            {current && (
                <Sheet title={`饭局照片 · ${index + 1} / ${slides.length}`} close={gallery.close}>
                    <View
                        style={{ height: height * 0.58 }}
                        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
                    >
                        {width > 0 && (
                            <FlatList
                                key={width}
                                horizontal
                                pagingEnabled
                                data={slides}
                                initialNumToRender={3}
                                windowSize={3}
                                initialScrollIndex={index}
                                keyExtractor={(item) => item.id}
                                getItemLayout={(_, i) => ({
                                    length: width,
                                    offset: i * width,
                                    index: i,
                                })}
                                showsHorizontalScrollIndicator={false}
                                scrollEventThrottle={50}
                                onScroll={(event) =>
                                    gallery.select(
                                        Math.round(event.nativeEvent.contentOffset.x / width),
                                    )
                                }
                                renderItem={({ item }) => (
                                    <Image
                                        source={{ uri: item.url }}
                                        resizeMode="contain"
                                        style={{ width, height: height * 0.58 }}
                                    />
                                )}
                            />
                        )}
                    </View>
                    <Text style={styles.muted}>
                        {resolveName(current.userId)} 上传 · {formatPlanTime(current.createdAt)}
                    </Text>
                    <PhotoActions key={current.id} photo={current} />
                </Sheet>
            )}
        </Panel>
    )
}
