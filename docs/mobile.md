# 饭计划移动端

三端应用标识均为 `top.chiyukiruon.fan`。目前提供开发构建。

| 平台 | 界面和登录 | 默认连接 |
| --- | --- | --- |
| iOS 26.0 及以上 | React Native、HeroUI Native、ASWebAuthenticationSession | 模拟器访问 `http://127.0.0.1:3000` |
| Android API 24 及以上 | React Native、HeroUI Native、Auth Tab 或 Custom Tabs | Android Studio 模拟器访问 `http://10.0.2.2:3000` |
| HarmonyOS API 12 及以上 | ArkWeb 加载 HeroUI Web 应用，使用 Web 登录 | hdc 转发 `http://127.0.0.1:5173` |

## Rauthy

按 [Web 登录配置](web.md#rauthy-登录) 准备服务，在根目录 `.env` 指定的 `RAUTHY_CLIENT_ID` 对应客户端中登记两个精确的 Redirect URI，启用授权码模式、PKCE S256 以及 `openid profile`。

- iOS 和 Android 共用 `top.chiyukiruon.fan://auth/callback`。不要添加结尾斜杠。
- Web 和鸿蒙保留 `PUBLIC_URL` 加 `/v1/auth/rauthy/callback`，本机默认值为 `http://127.0.0.1:5173/v1/auth/rauthy/callback`。

如果 Rauthy 显示 `400 Invalid redirect uri`，先检查授权请求中的 `client_id` 和上述回调是否与该客户端配置一致。修改回调白名单后从应用重新发起登录。

点击「使用 Rauthy 登录」后，iOS 通过系统授权窗口显示登录页，首次使用时可能提示确认。Android 优先使用 Auth Tab，浏览器不支持时由 Custom Tabs 承接。关闭授权窗口或按返回键会回到饭计划，可以直接重试。鸿蒙在当前 ArkWeb 窗口内完成登录。

iOS 和 Android 在授权后校验回调地址和本次登录的 state。服务端负责换码、验签和按签发方与主体绑定账号，客户端密钥仅保存在服务端。应用通过系统安全存储保存 PKCE 校验值和设备会话，按需换取短期 Bearer 令牌。退出饭计划撤销当前设备会话，系统浏览器中的 Rauthy 单点登录会话仍有效。参见[移动端会话接口](api.md#移动端登录)。

## 本地联调

在仓库根目录使用 Node.js 24 和 pnpm 9.9.0，执行 `pnpm install --frozen-lockfile`。首次运行按 [README](../README.md#本地开发) 配置 PostgreSQL 和 API。**执行 `pnpm dev` 会重建开发数据。** 已有初始化好的 `fan_dev.fixture` 时，可在单独终端运行以下命令保留测试数据。

```sh
docker compose start --wait db
pnpm --filter @fan/api exec node --env-file=../../.env src/server.ts --dev --host 127.0.0.1
```

iOS 和 Android 共用 Metro。在另一终端执行 `pnpm mobile`，保持运行，随后在新终端中启动目标平台。

### iOS

安装 Xcode、iOS 26 或更新的模拟器和 CocoaPods。首次安装或更新原生依赖后执行第一条命令。

```sh
pnpm --filter @fan/mobile pods
pnpm ios
```

命令优先选择已启动的 iPhone，打开模拟器窗口并安装调试应用。可用 `FAN_IOS_SIMULATOR="iPhone 17" pnpm ios` 指定设备名称，也可填写 UDID。手动构建时打开 `apps/mobile/ios/Fan.xcworkspace`。请保留模拟器默认的本地签名，禁用签名可能导致钥匙串不可用。

### Android

安装 Android Studio、JDK 21、Android SDK 36、NDK 27.1.12297006 和模拟器镜像。在设备管理器启动目标虚拟设备。macOS 默认路径如下。

```sh
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
pnpm android
```

模拟器需要安装支持 Custom Tabs 的浏览器。浏览器首次使用时可能出现初始化向导。

### 鸿蒙

安装 DevEco Studio，使用设备管理器启动手机模拟器。先运行 `pnpm web`，再在另一终端执行 `pnpm harmony --run`。脚本默认使用 macOS 的 `/Applications/DevEco-Studio.app/Contents` 和模拟器 `127.0.0.1:5557`。自定义路径和设备时设置 `DEVECO_HOME`、`DEVECO_SDK_HOME` 和 `FAN_HARMONY_EMULATOR`。只构建 HAP 可运行 `pnpm harmony`。

鸿蒙当前需要可用的 Web 服务。模拟器使用未签名的调试 HAP。真机需要在 DevEco Studio 配置相应的签名。真机联调时将 `apps/mobile/src/session.ts` 的 API 地址或鸿蒙 `Index.ets` 的 Web 地址调整为设备可达的 HTTPS 地址，同时核对 Web 回调配置。

## 验证

运行 `pnpm check` 检查类型并在独立测试库中验证登录和业务接口。启动模拟器后，依次验证 Rauthy 登录、发起饭局、添加好友、邀请和接受、地点协商和投票、编辑安排、完成和归档。重新打开应用应恢复账号，退出后应回到登录页。
