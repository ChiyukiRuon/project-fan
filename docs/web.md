# Web 开发与跨端复用

## 本地体验

按 [README](../README.md#本地开发) 启动 API 和 Web，在 PUBLIC_URL 打开应用，默认地址为 http://127.0.0.1:5173 。登录页根据 API 返回的提供方显示入口。未配置登录方式时，可以预览有效的邀请，但无法进入个人工作区。

`pnpm web` 和 `pnpm dev` 在开发时均监听 `0.0.0.0`，仅在可信网络中运行。同一局域网的手机可访问 `http://<电脑的局域网 IPv4 地址>:5173`。Web 端仍通过本机代理访问 API，无需从手机直连 API 端口。

饭局结束前，发起人可在详情中点击「编辑」，在同一页修改用餐地点、时区、用餐时间、集合地点和集合时间，点击「保存安排」一次提交。更换用餐地点时可以重选候选地点或填写新地点。填写了集合地点或集合时间后，饭局详情和邀请预览会先显示集合安排，再显示用餐安排。

饭局列表、即将开始的饭局、详情和动态都按查看者设备的当前时区显示时间。只有创建或编辑安排时，才会分开显示时间和时区。

饭局详情的「参加成员」列表里，尚未添加为好友的其他成员头像右下角会显示加号。点击头像、昵称、行程更新时间或加号，核对昵称后点击「确认添加」。成功后加号消失，详情保持打开。好友关系是单向的，对方的好友列表不会改变。

点击头像打开「设置」，点击昵称下方的 ID 即可复制。点击右侧铅笔可修改昵称、更换头像并拖动或缩放裁剪。头像在浏览器中裁剪并压缩至 1 MB 以内。头像上传需要[配置腾讯云 COS](api.md#头像上传与访问)。设置页还可以选择偏好交通方式、管理 MCP Token 或退出登录。MCP 默认关闭。开启后，分别复制 Streamable HTTP 地址和 Bearer Token，按 [MCP 接入说明](api.md#mcp-工具服务)配置客户端。地址使用当前网页的源，开发时由 Vite 代理到 API。点击眼睛图标可查看 Token。退出登录后 Token 仍有效，关闭 MCP 可立即撤销。

## 开发测试库

每次运行 `pnpm dev`，API 会在本机 PostgreSQL 中创建或复用独立数据库 `fan_dev`，在一个事务中重建带有项目标记的 `fixture` schema。初始化失败会回滚，遇到同名但无标记的 schema 会停止。重启会清除测试修改、旧邀请链接和短期令牌，保留同一签发方仍有效的浏览器会话及对应账号。切换或移除签发方配置后，旧会话不会保留。仅刷新网页、重启前端或触发 API 代码热重载时，测试库保持不变。

`DATABASE_URL` 指向本机原库（默认 `fan`），使用回环地址和不带查询参数的 PostgreSQL 连接串。配置 Rauthy 后，初始化程序只读查询原库的 `public.users`，复制与签发方匹配的账号 ID、昵称、头像信息、注册时间和 OIDC 绑定。若同一签发方有多个账号，在 `.env` 设置 `DEV_USER_ID` 为自己的好友 ID。原库的饭局、好友和登录会话不会复制。没有匹配账号时，示例饭局归「小满」，新登录的 Rauthy 账号会单独创建。

初始数据包含 6 位好友和 9 场饭局，可测试邀请、投票、集合、出行时间和历史记录。日期按启动当天的北京时间生成。餐厅和地点的名称、地址、POI ID 和 GCJ-02 坐标来自高德，保存在 `apps/api/src/hangzhou.ts`，初始化无需请求高德。

如需保留修改，使用 `pnpm --filter @fan/api start`，并通过进程环境变量提供 `DATABASE_URL` 和登录配置。该命令直接连接指定库，不执行测试初始化。`pnpm db:init` 仅用于在空的原库中建表。

## Rauthy 登录

1. 在 Rauthy 中创建 OIDC 客户端，启用 `authorization_code` 和 PKCE S256，允许 `openid`、`profile` 两个作用域。可参考 [Rauthy 客户端配置说明](https://sebadob.github.io/rauthy/config/bootstrap.html)。使用机密客户端时复制客户端密钥，使用公开客户端时留空密钥。
2. 把回调地址精确注册为 `PUBLIC_URL` 加 `/v1/auth/rauthy/callback`。本机示例为 `http://127.0.0.1:5173/v1/auth/rauthy/callback`。浏览器从 Web 端口打开应用，Vite 负责转发回调。
3. 在仓库根目录的 `.env` 填写下列配置。将示例值替换成实际的 Web 源、签发方地址和客户端信息。签发方使用发现文档中的 `issuer` 值，常见路径为 [`/auth/v1`](https://sebadob.github.io/rauthy/integrations/netbird.html)。除本机回环地址外，Web 和 Rauthy 都必须使用 HTTPS。

```dotenv
PUBLIC_URL=http://127.0.0.1:5173
RAUTHY_ISSUER=https://sso.example.com/auth/v1
RAUTHY_CLIENT_ID=project-fan
RAUTHY_CLIENT_SECRET=
```

4. 按 [本地开发步骤](../README.md#本地开发) 启动数据库，分别运行 `pnpm dev`、`pnpm web`。修改配置后重启两者。生产环境通过 API 进程环境变量注入配置，密钥仅供后端使用。
5. 在 `PUBLIC_URL` 打开饭计划，点《隐私政策》，阅读后点正文末尾的「我已阅读并同意」，再点击「使用 Rauthy 登录」。同协议、同端口的本机别名（如 `localhost` 和 `127.0.0.1`）会在登录前自动跳到配置地址，保留邀请链接。首次登录自动创建账号，再次登录沿用原好友 ID 和饭局。通过邀请链接登录会回到原预览，点击「加入饭局」才会加入。

好友 ID 是饭计划首次创建账号时生成的 UUID。昵称和头像默认跟随 Rauthy，在饭计划内修改后，相应字段会保留自定义值。浏览器直接从头像地址加载图片，未设置头像或加载失败时显示昵称的最后一个字符。

登录成功后，浏览器保存有效期 30 天的 HttpOnly 会话 Cookie。使用同一浏览器配置重新打开网站、刷新或新开标签页时，Web 先查询会话，再在首次业务请求前换取最长有效 15 分钟的饭计划 Bearer 令牌。令牌只保留在内存中。令牌到期前 30 秒内或过期后的首次请求会换取新令牌，并发请求共用同一次换取结果。每次成功换取都会把会话和 Cookie 的有效期延长至 30 天后。空闲时不会定时续期。清除 Cookie、结束无痕浏览或连续 30 天没有换取令牌后，需要重新登录。

点击「退出饭计划」会立即撤销当前浏览器会话及其签发的所有令牌。Rauthy 的单点登录会话仍有效，如需在共享设备上换人，请同时登出 Rauthy。服务端不保存 Rauthy 访问令牌或刷新令牌，饭计划会话到期后需重新登录。

## 隐私政策与升级

公开页面 `/privacy` 无需登录，可从设置打开。Web 和移动端共用[政策正文和版本](../packages/core/src/privacy.ts)。修改政策需要用户重新确认时，同步更新 `PRIVACY_VERSION`，构建并发布 Web 与移动端。

部署时将 `/privacy` 回退至 `index.html`。无需修改 API 或数据库。浏览器按当前账号在本地记录确认版本，退出后清除。旧会话、政策版本变化或本地记录缺失时，先展示政策，用户可确认后继续或退出。浏览器禁用持久存储时，刷新页面需重新确认。

## 联调与构建

1. 开发服务器将 `/v1` 代理至根目录 .env 中 PORT 对应的本机端口，默认 3000。PUBLIC_URL 应指向浏览器能打开的 Web 源。分享链接和二维码由 API 生成，使用 `/invite#...` 预览。不要用链接自行生成二维码。
2. 创建时默认选择设备当前的 GMT 偏移，可自行更改。用餐和集合共用同一时区。修改时区时保留表单中填写的钟表时间，例如从 GMT+08:00 换到 GMT+09:00，19:00 仍显示为 19:00，实际时间提前一小时。固定偏移不会随夏令时变化。
3. `pnpm check` 检查类型并运行测试，`pnpm build` 生成 apps/web/dist。部署时将同源的 `/v1` 和 `/_AMapService/` 原样转发给 API，保留 Authorization、Origin、X-Fan-User、Cookie 和 Set-Cookie。保留隐藏目录 `.well-known` 并直接提供 [鸿蒙 App Linking](mobile.md#app-linking-邀请链接) 的 `/.well-known/applinking.json`，其余前端路由（包括 `/invite` 和 `/privacy`）回退至 index.html。避免在代理日志中记录回调查询参数、Authorization 或 Cookie。

## 计划卡片地图

首页「下一场饭局」和普通卡片共用地图背景。横幅中的饭局不会在下方列表重复出现。只有这一场时，首页仅显示横幅。

到用餐时间，横幅自动切换为「正在进行」，行程提示换成「上传饭局照片」。已加入的成员也可以在饭局详情中上传。一次可以选择多张照片，浏览器在本地逐张生成缩略图和预览图，与原文件一起上传。部分照片失败时会提示未上传数量，已上传的照片保留。浏览器无法直接解码 HEIC 时会按需加载本地解码器。原文件可能包含拍摄位置。缩略图一行放不下时，可横向滚动或点「展开全部」查看网格。点开照片后可左右滑动或用上一张、下一张按钮切换，查看上传者和时间。上传后 72 小时内可查看和保存原图。到期后可点「保存照片」下载 JPEG 预览图。发起人结束饭局后，横幅切换到下一场。已加入的成员可从「历史饭局」进入详情补传照片。已取消或已归档的饭局只能查看和保存已有照片。部署前请完成[饭局照片配置和迁移](api.md#饭局照片)。

已选定用餐地点且有坐标的计划，在卡片右侧显示以该地点为中心的静态地图。用餐时间待定时也会显示。未选地点、仅手填店名或地图加载失败时保留纯色背景。点击地图区域仍会打开计划详情。开发测试库中的地图点位仅供界面预览。

## 地图选点

在仓库根目录的 `.env` 配置以下变量，重启开发服务器。正式部署时在 API 服务端配置这三项。

| 变量 | 高德控制台类型 | 用途 |
| --- | --- | --- |
| `AMAP_KEY` | Web 服务 | 关键词搜索、周边搜索、逆地理编码、静态地图 |
| `AMAP_JS_KEY` | Web 端（JS API） | 浏览器加载动态地图，建议设置域名白名单 |
| `AMAP_JS_SECURITY_CODE` | 与 JS Key 配对的安全密钥 | 由同源代理添加，不能放入浏览器环境变量 |

打开「地图选点」时才加载[高德 JS API 2.0](https://lbs.amap.com/api/javascript-api-v2/summary)。同源 `/_AMapService/config` 仅返回公开的 JS Key。开发和预览服务器内置[安全密钥代理](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)，生产环境由 Fastify 提供相同路径。未配置动态地图或加载失败时，使用静态地图和搜索列表。未配置 Web 服务时仍可手动填写名称。

- 用餐、集合、提议和更换地点共用同一选点器。搜索城市、商圈或店名，点击地图标记或列表项可切换选择。
- 打开选点器时请求一次浏览器定位，请使用 HTTPS 或本机开发地址。允许后，后端通过高德 Web 服务把浏览器坐标转为高德坐标。定位仅在当前选点器使用，不写入饭局，除非手动选中该地点并提交。
- 普通搜索默认覆盖定位所在的整个城市，搜索框下方显示城市名。每次打开选点器只识别一次城市。定位成功后，「定位城市」排在选城列表第一项，随列表滚动。切换或筛选城市后仍可点击第一项切回。蓝点表示当前位置，可点击定位按钮回到该位置。
- 无论定位中、定位成功或失败，都可以点「选择城市」或「切换城市」，按城市或省份名称筛选。手选后地图移到该市，已有关键词会自动在全市重新搜索。稍后返回的定位结果不会覆盖选择。手选城市仅用于本次选点，距离仍按设备位置计算。定位失败且未选城市时按地图中心周围 1.5 公里搜索。
- 搜索列表和地图编号按距设备当前位置的直线距离从近到远排列。全市搜索会合并市内关键词结果和附近同名地点，按高德 ID 去重。未获得定位时保留服务返回顺序。直接点击地图时，第一项始终是点击坐标。
- 输入关键词后，动态地图显示「搜此区域」。拖动地图后点击按钮，在地图中心周围 1.5 公里内搜索该关键词。清空输入框或只输入空格时，按钮隐藏。
- 点击地图任意位置，第一项保留点击坐标，后续列出附近地点。确认后才回填。选择具体商户时附上高德 ID、坐标及可用地址。手动更改名称会清除关联信息。
- 设置用餐时间并选定带坐标的用餐地点后，打开详情会自动显示天气和出行建议。首页「下一场饭局」直接展示同一份预报。相同地点和用餐小时共用 10 分钟缓存，页面保持打开时到期自动更新。
- API 开发服务读取根目录的[天气和路线配置](api.md#环境服务)。

## 行程时间

在「设置」的「偏好交通方式」中选择步行、骑行、公交地铁或驾车，选择后自动保存到当前账号。首次为一场饭局计算行程时，默认选中偏好方式，未设置时默认驾车。更新已有行程时沿用该次行程的交通方式。单次计算可以临时更改方式，不影响账号偏好。

首页「下一场饭局」根据你自己的行程显示建议出发时间、交通方式和预计用时。有集合地点时优先前往集合地点，按集合时间减去路程耗时计算建议出发时间。没有集合时间或集合地点时，按用餐时间倒推，按设备时区显示，跨天时标明出发日期。未计算或移除自己的行程后，卡片隐藏这行信息。

饭局开始前，设置集合地点或选定用餐地点后，即使时间待定，已加入的成员也能在饭局详情的「参加成员」列表中，点击「我」这一行的「计算行程」。使用当前位置，或输入城市和出发地址并选中搜索结果，也可以在地图上选点。手机通过局域网 HTTP 地址访问时，浏览器可能禁用定位，可改用手动选点或 HTTPS。饭局终点已有坐标时只需选择出发地点。手填终点会预填地点名称，点选输入框下方的搜索结果或在地图上选点即可确认，此次选点不修改饭局。点击输入框右侧的地图图标可以选点和切换城市，右边的定位图标用于获取当前出发地。

选择步行、骑行、公交地铁或驾车后，自动查询最多三条路线。左右滑动路线卡片或点击分页圆点可切换方案。全屏动态地图同步高亮当前路线，支持拖动和缩放。卡片显示用时、距离和可用的道路或换乘信息。点击「选这条」后才会共享行程。起点和终点会用于地图服务查询。饭局成员只能看到姓名、交通方式、预计用时和更新时间。打开详情时每 8 秒同步一次已计算的结果，不会持续定位或重新查询路线。点击自己行程结果右侧的刷新按钮，可重新选择出发地和交通方式进行计算，也可以移除自己的记录。更换行程终点、完成或取消饭局时清除所有人的行程时间。集合地点未变时，更换餐厅会保留行程。

路线查询需要配置高德 Web 服务密钥 `AMAP_KEY`，动态背景需要配置[地图选点](#地图选点)使用的高德 JS API。已有数据库的升级步骤见[行程时间接口](api.md#行程时间)。

## Web 代码组织

Web 端采用分层 + 按业务域（Feature-Sliced）的组织方式，视图组件与平台适配清晰隔离：

- `apps/web/src/main.tsx`：同步主题变量并挂载 React 应用。
- `apps/web/src/styles/`：`global.css` 提供基础重置与移动端原生手感基线（无全局标签样式污染），`apply-theme.ts` 将 `@fan/design-tokens` 映射为 CSS 自定义属性。
- `apps/web/src/app/`：应用装配层，包含浏览器会话/邀请链接适配器（`use-browser-session.ts`）、工作区上下文（`workspace-provider.tsx`）、弹窗路由（`dialog-host.tsx`）和主入口视图（`app.tsx`）。切换账号时按用户 ID重新挂载工作区，避免沿用上一账号的状态。
- `apps/web/src/ui/`：领域无关的通用基础控件（`Avatar`、`ModalSheet`、`ConfirmDialog`、`Disclosure`、`EmptyState`、`ErrorBanner`、`TextField`），桌面端居中弹窗与移动端底部抽屉自动适配。
- `apps/web/src/layout/`：响应式页面壳层（`AppShell`、`Navigation`、`PageHeader`），桌面端为固定侧边栏，移动端为顶部毛玻璃栏与底部标签栏（适配安全区域）。
- `apps/web/src/features/`：按领域拆分的功能模块：
    - `account/`：登录提供方列表、退出、账号信息、好友 ID 复制、偏好交通方式和 MCP 设置。
    - `friends/`：好友列表、添加好友表单与好友选择器。
    - `invitations/`：邀请预览与分享链接/二维码卡片。
    - `places/`：地点输入框、地图选点弹窗、高德 JS API 2.0 加载与静态地图回退。
    - `plans/`：饭局列表与总览（`plans-view.tsx`、`components/`）、发起饭局（`create/`）、时间与时区编辑（`schedule/`，按需懒加载）和饭局详情各区块（`detail/`）。

所有组件样式均收敛在同级 `.module.css` 中，交互组件仅通过明确 Props 接收数据与回调，遵循 `@fan/core` 导出的跨端组件 Props 契约。

## React Native 接入边界

`apps/mobile` 的 [React Native 客户端](mobile.md) 直接使用以下五个工作区包。它们提供无 DOM 依赖的定义、逻辑与状态 Hook。

- `@fan/contracts`：计划、详情、邀请、环境服务和动作类型定义。
- `@fan/client` 支持 `createClient(base, token)` 和自动换取 Bearer 的同源浏览器模式 `createClient('', { userId })`。原生端传入设备可达的绝对地址。客户端自动携带计划版本，遇 `stale_version` 需刷新详情并由用户确认重试。
- `@fan/core`：纯函数领域逻辑与跨端定义，包括：
    - 业务规则与分组：`groupPlans`、`upcoming`、`planPermissions`、`getPlansForSection`、`getPlanRole`、`getPlanPlaceText`、`resolveMemberName`、`getAcceptedMemberCount`、`getInvitableFriends`、`filterFriends`、`getAvatarInitial`。
    - 时间与环境计算：`clockTime`、`instantAt`、`zoneOffset`、`offsetString`、`offsets`、`formatPlanTime`、`formatWeatherDate`、`projectToStaticMap`、`formatWeatherSummary`。
    - 统一文案、错误与导航定义：`PLAN_STATUS_LABELS`、`PLAN_EVENT_LABELS`、`MEMBER_RESPONSE_LABELS`、`NAV_TABS`、`DIALOG_TITLES`、`EMPTY_SECTION_COPY`、`ERROR_MESSAGES`、`getErrorText`。
    - 跨端组件 Props 契约：`AvatarProps`、`StatusBadgeProps`、`PlanCardProps`、`UpcomingBannerProps`、`PlanListProps`、`PlanScheduleSummaryProps`、`PlanActionsProps`、`PlanMembersProps`、`PlanHistoryProps`、`PlaceVotingProps`、`FriendPickerProps`、`FriendsViewProps`、`InvitationPreviewViewProps`、`AccountViewProps`、`NewPlanFormProps`、`ConfirmRequest` 等。
- `@fan/hooks`：完全无头（Headless）的 React 状态 Hook，Web 与 React Native 直接共用：
    - `useWorkspace(adapter)`：完整工作区状态机（各端仅注入存储与深链适配器）。
    - `useDashboard`、`usePlanDetail`、`usePlaceSearch`、`useSchedule`、`usePlacePicker`、`useStaticMap`、`usePlanWeather`、`useTravelTimes`、`useShareLink`、`useFriendPicker`。
- `@fan/design-tokens`：无单位的颜色、状态色板（`statusTones`、`memberResponseTones`）、头像色盘与 `getAvatarTint`、间距、圆角、字号、断点、布局尺寸与动效参数。Web 在 `styles/apply-theme.ts` 转为 CSS 变量，React Native 可直接用于 `StyleSheet`。各端仅需实现平台原生视图控件、导航容器、会话存储与剪贴板桥接。
