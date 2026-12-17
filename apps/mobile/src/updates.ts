const repository = 'ChiyukiRuon/project-fan'
export const github = `https://github.com/${repository}`
const latest = `https://api.github.com/repos/${repository}/releases/latest`
export const mirror = 'https://gh-proxy.org/'

type Version = { version: string; build: number }
type Asset = { name: string; size?: number; digest?: string | null }
type Release = { tag_name: string; assets: Asset[]; draft?: boolean; prerelease?: boolean }
export type AndroidUpdate = Version & { urls: string[]; size: number; sha256: string }
export type UpdateResult = { message: string; url?: string; apk?: AndroidUpdate }

export function availableUpdate(current: Version, release: Release, android = false) {
    const { tag_name: tag, assets } = release
    const version = typeof tag === 'string' && /^v?(\d+\.\d+\.\d+)$/.exec(tag)?.[1]
    if (!version || !Array.isArray(assets) || release.draft || release.prerelease)
        throw Error('invalid_release')

    // 版本标签没有构建号。Android 只使用与本次发布匹配的 APK，忽略其他平台的构建。
    let build = 0
    let apk: AndroidUpdate | undefined
    for (const asset of assets) {
        if (typeof asset.name !== 'string') throw Error('invalid_release')
        const match =
            /^Fan-(\d+\.\d+\.\d+)-([1-9]\d*)-(android-lan\.apk|ios-unsigned\.ipa|harmony-unsigned\.hap)$/.exec(
                asset.name,
            )
        if (match?.[1] !== version || (android && match[3] !== 'android-lan.apk')) continue
        const code = Number(match[2])
        if (!Number.isSafeInteger(code) || code > 2100000000 || code <= build) continue
        build = code
        if (!android) continue
        // 镜像只能提供元数据，下载和跳转的地址始终从固定仓库和已验证的文件名生成。
        const url = `${github}/releases/download/${tag}/${asset.name}`
        const sha256 = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest ?? '')?.[1]
        const size = asset.size
        apk =
            sha256 &&
            size &&
            Number.isSafeInteger(size) &&
            size >= 4 &&
            size <= 512 * 1024 * 1024 &&
            build > current.build
                ? { version, build, size, sha256: sha256.toLowerCase(), urls: [url, mirror + url] }
                : undefined
    }
    const installed = [...current.version.split('.').map(Number), current.build]
    const parts = [...version.split('.').map(Number), build]
    const difference = parts.findIndex((part, i) => part !== installed[i])
    if (difference < 0 || parts[difference]! < installed[difference]!) return null
    return {
        label: build ? `${version}（${build}）` : version,
        url: `${github}/releases/tag/${tag}`,
        ...(apk && { apk }),
    }
}

export async function checkForUpdate(
    current: Version,
    signal: AbortSignal,
    android = false,
): Promise<UpdateResult> {
    const controller = new AbortController()
    const abort = () => controller.abort()
    if (signal.aborted) throw Error('cancelled')
    signal.addEventListener('abort', abort)
    let missing = false
    async function check(url: string): Promise<UpdateResult> {
        const response = await fetch(url, {
            signal: controller.signal,
            credentials: 'omit',
            headers: { Accept: 'application/vnd.github+json' },
        })
        if (response.status === 404 && url === latest) missing = true
        if (!response.ok) throw Error('release_unavailable')
        const update = availableUpdate(current, await response.json(), android)
        if (!update) return { message: '当前已是最新版本' }
        if (update.apk)
            return { message: `发现新版本 ${update.label}`, apk: update.apk, url: update.url }
        return { message: `发现新版本 ${update.label}，前往 GitHub 查看`, url: update.url }
    }

    try {
        const direct = check(latest)
        const proxy = check(mirror + latest)
        // 快速失败或返回 HTML 的线路不能抢先结束检查。
        return await Promise.race([direct.catch(() => proxy), proxy.catch(() => direct)])
    } catch {
        if (missing && !signal.aborted) return { message: '暂未找到公开的正式版本' }
        throw Error('release_unavailable')
    } finally {
        signal.removeEventListener('abort', abort)
        abort()
    }
}
