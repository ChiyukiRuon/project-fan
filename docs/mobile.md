# 饭计划移动端

三端应用标识均为 `top.chiyukiruon.fan`。目前提供开发构建。

| 平台 | 界面和登录 | 默认连接 |
| --- | --- | --- |
| iOS 26.0 及以上 | React Native、HeroUI Native、ASWebAuthenticationSession | `https://fan-test.chiyukiruon.top` |
| Android API 24 及以上 | React Native、HeroUI Native、Auth Tab 或 Custom Tabs | `https://fan-test.chiyukiruon.top` |
| HarmonyOS API 12 及以上 | RNOH、HeroUI Native、系统浏览器 | `https://fan-test.chiyukiruon.top` |

## 个人信息

在「设置」点昵称下方的 ID 可复制完整内容。点右侧铅笔可修改昵称，也可从系统相册选图，拖动、缩放后保存。头像在本机裁剪并压缩至 1 MB 以内，由 API 上传到[腾讯云 COS](api.md#头像上传与访问)，移动端无需配置存储凭证。

## 应用版本

点「设置 → 关于」可阅读隐私政策、开源组件许可和第三方 SDK 说明。底部显示版本号和构建号，点击可打开 [GitHub 仓库](https://github.com/ChiyukiRuon/project-fan)。

### 检查和安装更新

点「检查更新」后，应用同时向 GitHub 和 [GH-Proxy](https://gh-proxy.com/docs/github-accelerator) 请求最新公开正式版，采用先返回的有效结果。两条线路都不携带饭计划登录凭证。应用先比较三段版本号，再比较安装包文件名中的构建号。iOS 和鸿蒙可点击结果打开对应版本的 GitHub Release。

Android 点击「下载并安装」后，两条线路分别读取前 256 KiB，先收到有效数据的线路继续下载，另一条停止。下载中断或文件摘要不符时换线重试一次。下载可取消，文件仅存于应用缓存。打开系统安装器前校验大小、SHA-256、包名、版本号、构建号和本机应用签名。首次安装如需授权，请在系统设置允许此来源安装应用，返回后点「继续安装」，再由系统确认。已校验的缓存可复用。

发布时保持 Android 签名一致并递增构建号。应用仅直接安装当前标签下名为 `Fan-版本号-构建号-android-lan.apk`、有 GitHub SHA-256 摘要且不超过 512 MiB 的新构建。缺少可用附件时可打开对应发布页。已有用户需先覆盖安装一次包含更新功能的客户端，无需迁移数据库。

Metro 启动时会读取共享版本配置和移动端直接依赖的 npm 许可文件，生成可离线查看的内容。开发时修改版本或更新依赖后，请重启 Metro。

iOS、Android 和鸿蒙共用 [apps/mobile/version.xcconfig](../apps/mobile/version.xcconfig)。修改后直接重新构建目标平台，无需运行同步脚本。

- `MARKETING_VERSION` 是用户看到的版本号，使用三段数字，例如 `1.0.1`。
- `CURRENT_PROJECT_VERSION` 是构建号，使用正整数。每次分发新构建时递增，即使版本号不变也要递增。

保留每行一个 `键 = 值` 的格式，值不加引号或行尾注释。不要在 Xcode 的 Fan 目标上单独设置版本，以免覆盖共享配置。鸿蒙 `AppScope/app.json5` 中的版本字段仅用于清单校验，由 Hvigor 在构建时覆盖。`package.json` 和 `oh-package.json5` 中的包版本独立于安装包版本。

## GitHub Actions 构建安装包

[移动端安装包工作流](../.github/workflows/mobile.yml) 读取共享版本，不自动递增版本号。公开仓库的手动构建和标签发布都只上传未签名的鸿蒙 HAP，无需提供鸿蒙密钥或调试 Profile。

### 推送版本标签并发布

先将工作流和版本变更提交到要发布的版本。以 `MARKETING_VERSION = 0.3.0` 为例，在对应提交上执行以下命令。

```bash
git tag -a v0.3.0 -m "饭计划 0.3.0"
git push origin v0.3.0
```

支持 `v0.3.0`、`0.3.0` 和 `v0.3.0-rc.1` 等标签。带连字符后缀的标签创建预发布版本。标签的三段版本号必须与该提交的 `MARKETING_VERSION` 一致。普通分支推送和删除标签不会发布。

标签触发三端并行构建。全部成功后，发布任务核对三个文件和标签指向的提交，自动生成说明并将安装包直接附加到 [GitHub Releases](https://github.com/ChiyukiRuon/project-fan/releases)。重新运行时会替换该版本的同名附件，并发布已存在的同标签草稿。构建任务只有仓库读取权限，发布任务通过工作流自带的 `GITHUB_TOKEN` 获得 `contents: write`。建议限制版本标签的创建和修改权限，只允许可信维护者发布。

### 手动构建

工作流合入默认分支后，在 **Actions → 移动端安装包 → Run workflow** 选择可信分支和平台。默认 `all` 并行构建三端，也可单选 `harmony`、`android` 或 `ios`。手动运行只保留 **Artifacts**，不创建 Release。每次运行的 Actions 产物保留 7 天。

| 平台 | 产物示例 | 安装条件 |
| --- | --- | --- |
| 鸿蒙 | `Fan-0.3.0-4-harmony-unsigned.hap` | 下载后在本机签名，再通过 HDC 安装到调试 Profile 已登记的设备 |
| Android | `Fan-0.3.0-4-android-lan.apk` | 内置 JS 和固定调试签名，可覆盖安装同签名的 Lan 包 |
| iOS | `Fan-0.3.0-4-ios-unsigned.ipa` | 真机 Release 包，包含 MealActivity 扩展。安装前需分别为扩展和主应用匹配描述文件并重签，远程推送还需 APNs 权限 |

### 构建配置

在仓库 **Settings → Secrets and variables → Actions** 配置以下项目。文件使用单行 Base64，高德 Key 使用原值。标签发布需要 Android 调试密钥库。

| Repository secret | 内容 |
| --- | --- |
| `ANDROID_DEBUG_KEYSTORE_BASE64` | 已在高德登记的 `~/.android/debug.keystore`，使用 Android 默认调试别名和密码 |
| `GOOGLE_SERVICES_JSON_BASE64` | 可选，`apps/mobile/android/app/google-services.json`。省略后 Android 无法使用 FCM |
| `AMAP_HARMONY_KEY`、`AMAP_ANDROID_KEY`、`AMAP_IOS_KEY` | 可选，各端高德客户端 Key。未设置时选点使用静态地图，行程页面仅显示路线卡片 |

鸿蒙 Linux 构建使用 [命令行工具镜像](https://github.com/ErBWs/ohos-sdk/releases/tag/26.0.1.450)，下载后先验证固定的 SHA-256 摘要。iOS 不需要 Apple 证书或开发团队配置。

在 macOS 上可以使用 GitHub CLI 从标准输入设置文件类 Secret。执行前先确认 `gh repo view` 显示的是目标仓库。

```bash
base64 < "$HOME/.android/debug.keystore" | tr -d '\n' | gh secret set ANDROID_DEBUG_KEYSTORE_BASE64
base64 < apps/mobile/android/app/google-services.json | tr -d '\n' | gh secret set GOOGLE_SERVICES_JSON_BASE64
```

不要提交签名文件、密码或 Base64 文本。客户端构建不需要华为或 Firebase 服务账号私钥。签名后的鸿蒙调试 HAP 内嵌 Profile 和已登记设备的 UDID，请私下分发。

仅在私有仓库手动构建鸿蒙时，工作流使用 `HARMONY_P12_BASE64`、`HARMONY_CER_BASE64`、`HARMONY_PROFILE_BASE64` 和 `HARMONY_STORE_PASSWORD` 签名。密钥密码与密钥库密码不同时另设 `HARMONY_KEY_PASSWORD`。密钥别名默认是 `fan-harmony-debug-key`，可通过仓库变量 `HARMONY_KEY_ALIAS` 修改。标签发布始终使用未签名 HAP。

## Rauthy

按 [Web 登录配置](web.md#rauthy-登录) 准备服务，在根目录 `.env` 指定的 `RAUTHY_CLIENT_ID` 对应客户端中登记两个精确的 Redirect URI，启用授权码模式、PKCE S256 以及 `openid profile`。

- iOS、Android 和鸿蒙共用 `top.chiyukiruon.fan://auth/callback`。不要添加结尾斜杠。
- Web 使用 `PUBLIC_URL` 加 `/v1/auth/rauthy/callback`。服务端仅允许回环地址使用 HTTP 登录。

如果 Rauthy 显示 `400 Invalid redirect uri`，先检查授权请求中的 `client_id` 和上述回调是否与该客户端配置一致。修改回调白名单后从应用重新发起登录。

在登录页点《隐私政策》，阅读后点正文末尾的「我已阅读并同意」，即可使用 Rauthy 登录。通过邀请进入时，点「登录后加入」会保留邀请并返回登录页。登录后可在「设置 → 关于」中随时查阅政策。确认政策不会触发定位或通知授权。

**升级已有安装**。覆盖安装后，旧会话需要先确认当前版本的政策，再点「继续使用当前账号」，也可选择退出。确认版本随本机会话保存在系统安全存储中。无需迁移数据库。未完成的旧版本授权需重新发起。

点击「使用 Rauthy 登录」后，iOS 通过系统授权窗口显示登录页，首次使用时可能提示确认。Android 优先使用 Auth Tab，浏览器不支持时由 Custom Tabs 承接。关闭授权窗口或按返回键会回到饭计划，可以直接重试。鸿蒙通过系统浏览器打开授权页，授权后通过应用链接返回饭计划。

三端在授权后校验回调地址和本次登录的 state。服务端负责换码、验签和按签发方与主体绑定账号，客户端密钥仅保存在服务端。应用通过系统安全存储保存 PKCE 校验值和设备会话，按需换取短期 Bearer 令牌。退出饭计划撤销当前设备会话，系统浏览器中的 Rauthy 单点登录会话仍有效。参见[移动端会话接口](api.md#移动端登录)。

## MCP

在「设置」中开启 MCP，复制服务地址和 Token，按 [MCP 接入说明](api.md#mcp-工具服务)配置客户端。三端均显示当前 API 的地址。请确认客户端所在设备能访问该地址。关闭 MCP 会撤销该账号在所有设备上使用的 Token。

## 高德地图

在仓库根目录的 `.env` 分别设置各平台的 Key，修改后重新构建应用。请勿将实际值写入版本库。

| 变量 | 用途 | 控制台绑定 |
| --- | --- | --- |
| `AMAP_ANDROID_KEY` | [Android 地图 SDK](https://lbs.amap.com/api/android-sdk/summary/) | 包名 `top.chiyukiruon.fan` 和当前 APK 的签名证书 SHA1 |
| `AMAP_IOS_KEY` | [iOS 地图 SDK](https://lbs.amap.com/api/ios-sdk/summary/) | Bundle ID `top.chiyukiruon.fan` |
| `AMAP_HARMONY_KEY` | [HarmonyOS NEXT 地图 SDK](https://lbs.amap.com/api/harmonyosnext-map3d-sdk/guide/create-map/show-map) | 在高德控制台选择 HarmonyOS 平台，绑定[签名对应的 AppID](https://lbs.amap.com/api/harmonyosnext-map3d-sdk/guide/get-key) |
| `AMAP_KEY` | 服务端地点搜索、坐标转换、静态地图和路线计算 | Web 服务 |
| `AMAP_JS_KEY` 和 `AMAP_JS_SECURITY_CODE` | Web 的交互地图 | [Web 端配置](web.md#地图选点) |

在 `apps/mobile/android` 执行 `./gradlew :app:signingReport`，查找对应构建变体的 `SHA1`。也可以直接核对本机安装包的签名。调试和发布签名需要分别核对，其他开发机的调试证书也可能不同。

```sh
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs app/build/outputs/apk/debug/app-debug.apk
```

在「地图选点」中切换到地图视图时按需加载原生地图。[高德地图开放平台隐私权政策](https://lbs.amap.com/pages/privacy/)及 SDK 说明已纳入登录时展示的隐私政策，选点时不再重复确认。当前 iOS 地图 SDK 仅提供真机二进制文件。在 iOS 模拟器上、未配置原生 Key 或原生地图加载失败、超时时，应用会自动使用服务端静态地图，支持缩放、拖动和点选。首页卡片也使用静态地图。行程计算页使用原生动态地图作为背景，可直接拖动和缩放。动态地图不可用时仍可查看和选择路线卡片。

鸿蒙升级后在仓库根目录执行 `pnpm harmony`，生成 RNOH 地图组件接口并将鸿蒙 Key 写入 HAP 的原生资源。更换或清空 Key 后重新构建。签名真机调试时先执行此命令，再用 DevEco Studio 构建并运行已签名的应用。若高德提示鉴权失败，请先核对当前签名的 AppID。地点搜索、静态地图及路线计算继续使用服务端的 `AMAP_KEY`。

首次打开「地图选点」或在「计算行程时间」中点「使用当前位置」时，应用会申请前台定位权限。iOS 可选「使用 App 期间」，Android 也支持大致位置。拒绝后可手动选城、搜索或填写出发地址。若系统不再弹窗，可在系统设置中打开饭计划的位置权限。

## 邀请与行程

- 点击底栏中间的绿色加号发起饭局。「我的饭局」默认显示「未结束」，在首页卡片下方点选标签或左右滑动即可切换。已完成和已取消的饭局都在「已结束」中。
- 发起时可搜索并勾选多位好友。已加入的成员可在详情中继续邀请、复制链接或展示二维码。发起人重置链接后，旧链接和二维码立即失效。
- 在手机浏览器预览邀请时可点「在 App 打开」。也可在登录页或点击「邀请」页右上角的链接图标后粘贴完整链接。未登录时先预览，登录后再确认加入。分享给其他设备时，确保 `PUBLIC_URL` 在对方设备上可以访问。
- 点击详情中的集合地点或用餐地点可选择地图导航到该处。首页「下一场饭局」的「导航」按钮优先前往集合地点，未设置集合地点时前往餐厅。没有坐标时在地图中搜索地点名称和地址。
- 到用餐时间，首页卡片切换为「正在进行」。已加入的成员可在卡片或饭局详情中点「上传饭局照片」，从系统相册一次选择一张或多张照片。设备会逐张生成缩略图和预览图，与系统提供的原文件一起上传。部分照片失败时会提示未上传数量，已上传的照片保留。原文件中的位置信息以系统分享设置为准。详情中的缩略图一行放不下时，可横向滑动或点「展开全部」查看网格。点开照片后可左右滑动切换，查看上传者和时间。上传后 72 小时内可查看和保存原图。到期后可点「保存照片」将预览图保存到相册。Android 9 及更早版本通过浏览器下载。发起人结束饭局后，首页显示下一场。已加入的成员可从「已结束」进入详情补传照片。已取消或已归档的饭局只能查看和保存已有照片。
- 饭局开始前，设置集合地点或选定餐厅后，已加入的成员可在自己的成员行计算、更新或移除行程。终点与首页导航一致。已有坐标时只需选择出发地点。手填终点会预填地点名称，点选输入框下方的搜索结果或在地图上选点即可确认，此次选点不修改饭局。点击输入框右侧的地图图标可选点和切换城市，旁边的定位图标用于获取当前出发地。
- 选择步行、骑行、公交地铁或驾车后，全屏动态地图按所选方式展示最多三条路线。左右滑动底部卡片或点击分页圆点切换方案，核对距离、途经道路或换乘线路，点「选这条」共享预计用时。设置了集合地点和集合时间时，按集合时间倒推建议出发时间，否则按用餐时间倒推。终点改变后需要重新计算。设置中的偏好交通方式用于新行程。出发地址仅用于计算，其他成员看到交通方式和预计用时。
- 用餐地点和时间都确定后，发起人和已加入的成员可在饭局详情中点「添加到日历」。系统日历会预填饭局名称、用餐地点和时间，默认时长为 1 小时，集合安排放在备注里。可修改后保存或取消。饭局改期或取消后，请在日历中手动更新已保存的日程。

## 饭局通知与集合动态

三端均支持饭局通知。集合动态仅适用于 iOS 和 Android。

首次在一台设备接收通知时，打开「设置 → 本机接收推送」并允许系统通知。关闭此开关会解绑这台设备，清除本机通知和集合动态。退出账号也会清除本机绑定，其他设备可以继续接收。点击通知后，应用使用当前账号重新查询饭局详情。

「饭局通知」是账号总开关。关闭后，同一账号的所有设备暂停普通通知，保留各分类选择和已开启的集合动态。各分类默认开启，可以分别关闭。

| 分类 | 接收内容 |
| --- | --- |
| 好友聚餐邀请 | 好友直接发来的聚餐邀请 |
| 饭局安排变更 | 已参加的饭局确认、调整时间或地点、取消 |
| 集合与用餐提醒 | 优先在集合前一小时提醒，未设集合或集合时间已过时按用餐时间提醒，已不足一小时则尽快提醒 |

保存后服务端立即按新偏好投递。其他设备打开设置页或在该页回到前台时同步，持续停留在前台设置页时每 30 秒刷新一次。已交给推送平台的消息仍可能送达。

已接受且已确认的饭局在用餐时间前提供「集合动态」开关。每个饭局单独开启，首次开启时也会注册本机通知。集合时间到后切换为用餐倒计时，取消、完成或到用餐时间后结束。成员行程是共享时的估算时长，锁屏不展示成员姓名和坐标。

1. 先按[后端部署说明](push.md#部署与迁移)升级数据库、配置服务端密钥并启动 worker。客户端只使用本机令牌，平台私钥和服务账号文件仅放在服务器。
2. **iOS** 在 Apple 开发者平台为 `top.chiyukiruon.fan` 开启 Push Notifications，注册扩展 `top.chiyukiruon.fan.MealActivity`。在 Xcode 为 Fan 和 MealActivity 选择同一签名团队，团队设置只保留在本地。使用 HTTPS API，保持签名描述文件中的 APNs 环境与 worker 一致。iOS 在集合或用餐前 15 分钟请求远程启动 ActivityKit 活动。用户需允许实时活动，灵动岛由设备支持情况决定。
3. **Android** 在同一 Firebase 项目登记包名 `top.chiyukiruon.fan`，把客户端配置放到 `apps/mobile/android/app/google-services.json` 并重新构建。文件已忽略。未放置配置时仍可运行其他功能，通知开关会提示配置缺失。使用有 Google Play 服务的设备测试。客户端按 [Firebase 注册流程](https://firebase.google.com/docs/cloud-messaging/android/get-started)取得 FID。Android 13 及以上需通知授权，Android 16 及以上在临近集合或用餐且系统允许时请求提升展示，其他情况显示持续通知。
4. **鸿蒙** 按[华为接入准备](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-guides/push-config-setting/)关联已注册应用并启用 Push Kit。手动签名时，开通后重新申请 Profile 并签名，在真机验证。用户主动开启「本机接收推送」时才请求授权。已绑定的设备每次启动重新获取 Push Token，返回前台时复查权限。关闭系统通知后，应用在下次同步时解绑。重新授权后需在应用中重新打开开关。
5. **验收** 用同一账号在两台设备上分别开启本机推送，在其中一台关闭「好友聚餐邀请」，验证另一台的开关同步且两台都收不到新邀请通知。再单独关闭本机推送，确认另一台仍能收到已开启分类的通知。使用不同账号测试邀请、后台与冷启动点击、改期、取消及退出换号。iOS 和 Android 另用 15 分钟内开始的饭局验证锁屏展示，更改成员行程后核对时长，关闭集合动态后确认不再收到该活动更新。

## 本地联调

三端默认直连 HTTPS 测试环境。iOS 和 Android 真机可在构建时指定局域网 API 地址，也可以在 Android 上通过 USB 转发。登录凭证按服务地址隔离，切换环境后需要在目标环境登录。

在仓库根目录使用 Node.js 24 和 pnpm 9.9.0，执行 `pnpm install --frozen-lockfile`。本地 API 首次运行按 [README](../README.md#本地开发) 配置 PostgreSQL 和 API。**执行 `pnpm dev` 会重建开发数据。** 已有初始化好的 `fan_dev.fixture` 时，可在单独终端运行以下命令保留测试数据。

```sh
docker compose start --wait db
pnpm --filter @fan/api exec node --env-file=../../.env src/server.ts --dev --host 0.0.0.0
```

真机通过 Wi-Fi 联调时，只在可信局域网使用 HTTP。用手机浏览器访问 `http://192.168.31.177:3000/health` 检查连通性，按实际情况替换电脑的 IP 和端口。安装下列内置 JS 的构建后无需启动 Metro，手机和电脑需保持在同一局域网。省略地址参数重新构建即可恢复 HTTPS 测试环境。

- iOS 真机 Release 构建时设置 `FAN_LOCAL_API_HOST=192.168.31.177:3000`，可作为 `xcodebuild` 的命令行参数。首次启动时请允许访问本地网络。
- Android 在 `apps/mobile/android` 执行 `./gradlew :app:assembleLan -PfanLocalApiHost=192.168.31.177:3000`，安装步骤见下文。局域网参数和 USB 端口参数不能同时使用。

iOS 和 Android 调试版共用 Metro（`192.168.31.177:8081`）。在另一终端执行 `pnpm mobile`，保持运行，随后在新终端中启动目标平台。iOS 首次提示时请允许访问本地网络。

### iOS

安装 Xcode、iOS 26 或更新的模拟器和 CocoaPods。首次安装或更新原生依赖后执行第一条命令。

```sh
pnpm --filter @fan/mobile pods
pnpm ios
```

命令优先选择已启动的 iPhone，打开模拟器窗口并安装调试应用。可用 `FAN_IOS_SIMULATOR="iPhone 17" pnpm ios` 指定设备名称，也可填写 UDID。手动构建时打开 `apps/mobile/ios/Fan.xcworkspace`。请保留模拟器默认的本地签名，禁用签名可能导致钥匙串不可用。

真机脱离 Metro 运行时，在 Xcode 选择已连接的 iPhone 和开发团队，将 Fan 方案中 Run 的构建配置设为 Release 后运行。

### Android

安装 Android Studio、JDK 21、Android SDK 36、NDK 27.1.12297006 和模拟器镜像。Gradle 守护进程使用本机 JDK 21，避免 JDK 25 的原生访问警告导致 Prefab 构建失败。在设备管理器启动目标虚拟设备。macOS 默认路径如下。

```sh
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
pnpm android
```

模拟器需要安装支持 Custom Tabs 的浏览器。浏览器首次使用时可能出现初始化向导。

已连接的 Android 真机可安装内置界面资源的 Lan 联调包。该包使用调试签名，默认连接 HTTPS 测试环境，无需启动 Metro。在仓库根目录执行以下命令。

```sh
cd apps/mobile/android
./gradlew :app:assembleLan
adb -d install -r app/build/outputs/apk/lan/app-lan.apk
```

通过 USB 联调本地推送时，先确认开发库已按 [推送部署说明](push.md#部署与迁移) 升级。保留已有开发数据时，在仓库根目录分两个终端启动 API 和推送进程。

```sh
PORT=3310 pnpm --filter @fan/api exec node --use-env-proxy --env-file=../../.env src/server.ts --dev --host 127.0.0.1
pnpm push:worker --dev
```

在第三个终端构建并安装。端口参数仅影响 Lan 包。使用期间保持 USB 连接，重新连接后需重新执行 `adb -d reverse` 那一行。登录和 Firebase 仍需设备和电脑能访问相应的外部服务。

```sh
cd apps/mobile/android
./gradlew :app:assembleLan -PfanLocalApiPort=3310
adb -d reverse tcp:3310 tcp:3310
adb -d install -r app/build/outputs/apk/lan/app-lan.apk
```

### 鸿蒙

安装 DevEco Studio，用设备管理器启动 ARM64 手机模拟器。在仓库根目录运行 `pnpm harmony --run` 即可构建、安装和启动。只构建 HAP 时运行 `pnpm harmony`。脚本会把共享移动端入口和图片打进 HAP，运行时无需启动 Web 或 Metro 服务。修改 JS、样式或原生代码后重新运行构建命令。

默认使用 macOS 的 `/Applications/DevEco-Studio.app/Contents`。可通过 `DEVECO_HOME` 和 `DEVECO_SDK_HOME` 指定工具和 SDK 目录。只有一台设备时自动选中，多台设备时将 `FAN_HARMONY_EMULATOR` 设为 `hdc list targets` 输出中的目标地址。模拟器使用未签名的调试 HAP，真机需在 DevEco Studio 配置签名。

[鸿蒙工作区](../apps/mobile/harmony/package.json) 固定 RNOH 0.84.6 和 React Native 0.84.1，以匹配 Reanimated、Worklets 和手势库的鸿蒙适配包。升级时同步检查 JS 依赖、HAR 和 CMake 注册，验证登录、邀请弹窗、滑动切换、时间选择、定位和日历。

#### App Linking 邀请链接

1. 部署 Web 构建产物，保留隐藏目录 `.well-known`。也可单独上传 [applinking.json](../apps/web/public/.well-known/applinking.json) 到站点根目录下的 `.well-known/`。访问 [测试环境验证地址](https://fan-test.chiyukiruon.top/.well-known/applinking.json) 应直接返回 HTTP 200 和 JSON。为此路径关闭登录限制、重定向和单页应用回退。只部署这个公开文件，服务账号密钥保留在 worker 所在服务器。
2. 按[华为 App Linking 指南](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/app-linking-startupapp/)为此应用关联并发布域名 `fan-test.chiyukiruon.top`。核对文件里的 `appIdentifier` 与华为应用的 APP ID 一致。测试环境 API 的 `PUBLIC_URL` 设为 `https://fan-test.chiyukiruon.top`。
3. 覆盖安装签名应用，联网等待域名验证完成。从其他应用打开分享链接，分别验证冷启动和已运行时的预览、登录后加入。当前只接管 `/invite`，保留 `#入口ID.来源标记` 和旧版自定义 Scheme。未安装时仍可在 Web 预览。无需更新已有邀请或迁移数据。
4. 更换域名时同步修改 [module.json5](../apps/mobile/harmony/entry/src/main/module.json5)、移动端 API 地址和服务端 `PUBLIC_URL`，在新域名重新部署文件并完成平台关联后再分发应用。

**从 ArkWeb 迁移**。保持包名和签名一致，确认 Rauthy 已登记移动端回调后覆盖安装。首次打开需重新登录，旧网页的 Cookie 不会转为设备会话。饭局和好友数据保留在服务端，无需迁移数据库。登录后核对账号和饭局列表，再验证重启后能恢复会话。

## 验证

运行 `pnpm check` 检查类型并在独立测试库中验证登录和业务接口。启动模拟器后，依次验证 Rauthy 登录、发起饭局、添加好友、邀请和接受、地点协商和投票、编辑安排、完成和归档。重新打开应用应恢复账号，退出后应回到登录页。
