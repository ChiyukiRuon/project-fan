# Web 开发与跨端复用

## 本地体验

在仓库根目录执行 `pnpm web`，访问 http://127.0.0.1:5173 。首次打开会初始化 PGlite，开发服务器通过 `/demo` 转发给内存中的 Fastify 实例，复用 API 路由和数据校验。演示数据由所有访问同一开发服务器的浏览器共享，重启后重置。演示账号仅供本地体验，请勿公开开发服务器或录入真实个人信息。

`pnpm web` 和 `pnpm dev` 在开发时均监听 `0.0.0.0`，仅在可信网络中运行。同一局域网的手机可访问 `http://<电脑的局域网 IPv4 地址>:5173`。Web 端仍通过本机代理访问 API，无需从手机直连 API 端口。

点击头像可切换到演示好友「柚子」。可以先以「小满」发起饭局并邀请「柚子」，切换后在「收到的邀请」接受，进入详情协商和投票。切回「小满」后选择地点和时间。已完成和已取消的自建饭局可以从历史中归档。

饭局结束前，发起人可在详情中点击「编辑」，在同一页修改用餐地点、时区、用餐时间、集合地点和集合时间，点击「保存安排」一次提交。更换用餐地点时可以重选候选地点或填写新地点。填写了集合地点或集合时间后，饭局详情和邀请预览会先显示集合安排，再显示用餐安排。

饭局列表、即将开始的饭局、详情和动态都按查看者设备的当前时区显示时间。只有创建或编辑安排时，才会分开显示时间和时区。

## 联调与构建

1. 按 [README](../README.md) 启动数据库和 API。头像菜单中粘贴 `pnpm seed` 输出的 token 登录。会话只保存在当前标签页的 sessionStorage。开发令牌过期后需重新获取。
2. 开发服务器将 `/v1` 代理至根目录 .env 中 PORT 对应的本机端口，默认 3000。PUBLIC_URL 应指向浏览器能打开的 Web 源。分享链接和二维码由 API 生成，使用 `/invite#...` 预览。不要用链接自行生成二维码。
3. 创建时默认选择设备当前的 GMT 偏移，可自行更改。用餐和集合共用同一时区。修改时区时保留表单中填写的钟表时间，例如从 GMT+08:00 换到 GMT+09:00，19:00 仍显示为 19:00，实际时间提前一小时。固定偏移不会随夏令时变化。
4. `pnpm check` 检查类型并运行测试，`pnpm build` 生成 apps/web/dist。生产构建不包含演示服务。部署时将 `/v1` 和 `/_AMapService/` 原样转发给 API，其他前端路径（包括 `/invite`）回退至 index.html。现有后端仅提供开发会话，正式上线前仍需完成认证。

演示服务在首次请求时加载 API 模块。修改 `apps/api/src/` 下的代码后，需要停止并重新执行 `pnpm web`，仅刷新页面或让 Vite 热更新前端不会替换已加载的后端模块。重启会重置内存演示数据。

## 计划卡片地图

首页「下一场饭局」和普通卡片共用地图背景。横幅中的饭局不会在下方列表重复出现。只有这一场时，首页仅显示横幅。

已选定用餐地点且有坐标的计划，在卡片右侧显示以该地点为中心的静态地图。用餐时间待定时也会显示。未选地点、仅手填店名或地图加载失败时保留纯色背景。点击地图区域仍会打开计划详情。演示库中的地图点位仅供界面预览。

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
- 演示服务读取根目录的[天气和路线配置](api.md#环境服务)。

## 行程时间

首页「下一场饭局」根据你自己的行程显示建议出发时间、交通方式和预计用时。建议出发时间由用餐时间减去路程耗时得到，按设备时区显示，跨天时标明出发日期。未计算或移除自己的行程后，卡片隐藏这行信息。

饭局选定用餐地点后，即使时间待定，已加入的成员也能在详情中点击「计算行程」。使用当前位置，或输入城市和出发地址并选中搜索结果，也可以在地图上选点。手机通过局域网 HTTP 地址访问时，浏览器可能禁用定位，可改用手动选点或 HTTPS。只有店名、没有坐标的用餐地点，需要先选中对应的分店，这次选择不会修改饭局。

选择步行、骑行、公交地铁或驾车后计算。起点和终点会用于地图服务查询。饭局成员只能看到姓名、交通方式、预计用时和更新时间。打开详情时每 8 秒同步一次已计算的结果，不会持续定位或重新查询路线。点击「更新行程」可重新计算或移除自己的记录。更换用餐地点、完成或取消饭局时清除所有人的行程时间。

路线查询需要配置高德 Web 服务密钥 `AMAP_KEY`。已有数据库的升级步骤见[行程时间接口](api.md#行程时间)。

## Web 代码组织

Web 端采用分层 + 按业务域（Feature-Sliced）的组织方式，视图组件与平台适配清晰隔离：

- `apps/web/src/main.tsx`：同步主题变量并挂载 React 应用。
- `apps/web/src/styles/`：`global.css` 提供基础重置与移动端原生手感基线（无全局标签样式污染），`apply-theme.ts` 将 `@fan/design-tokens` 映射为 CSS 自定义属性。
- `apps/web/src/app/`：应用装配层，包含浏览器会话/邀请链接适配器（`use-browser-session.ts`）、工作区上下文（`workspace-provider.tsx`）、弹窗路由（`dialog-host.tsx`）和主入口视图（`app.tsx`）。切换账号时通过 `key={session.token}` 重新挂载工作区，避免沿用上一账号的状态。
- `apps/web/src/ui/`：领域无关的通用基础控件（`Avatar`、`ModalSheet`、`ConfirmDialog`、`Disclosure`、`EmptyState`、`ErrorBanner`、`TextField`），桌面端居中弹窗与移动端底部抽屉自动适配。
- `apps/web/src/layout/`：响应式页面壳层（`AppShell`、`Navigation`、`PageHeader`），桌面端为固定侧边栏，移动端为顶部毛玻璃栏与底部标签栏（适配安全区域）。
- `apps/web/src/features/`：按领域拆分的功能模块：
    - `account/`：账号信息、好友 ID 复制与开发会话切换。
    - `friends/`：好友列表、添加好友表单与好友选择器。
    - `invitations/`：邀请预览与分享链接/二维码卡片。
    - `places/`：地点输入框、地图选点弹窗、高德 JS API 2.0 加载与静态地图回退。
    - `plans/`：饭局列表与总览（`plans-view.tsx`、`components/`）、发起饭局（`create/`）、时间与时区编辑（`schedule/`，按需懒加载）和饭局详情各区块（`detail/`）。

所有组件样式均收敛在同级 `.module.css` 中，交互组件仅通过明确 Props 接收数据与回调，遵循 `@fan/core` 导出的跨端组件 Props 契约。

## React Native 接入边界

`apps/mobile` 已直接依赖五个共享工作区包，后续编写 React Native 手机版可直接复用所有无 DOM 依赖的定义、逻辑与状态 Hook：

- `@fan/contracts`：计划、详情、邀请、环境服务和动作类型定义。
- `@fan/client`：`createClient(base, token)` 接收不带尾斜杠的服务源和会话令牌。原生端传入设备可达的绝对地址；客户端自动携带计划版本，遇 `stale_version` 需刷新详情并由用户确认重试。
- `@fan/core`：纯函数领域逻辑与跨端定义，包括：
    - 业务规则与分组：`groupPlans`、`upcoming`、`planPermissions`、`getPlansForSection`、`getPlanRole`、`getPlanPlaceText`、`resolveMemberName`、`getAcceptedMemberCount`、`getInvitableFriends`、`filterFriends`、`getAvatarInitial`。
    - 时间与环境计算：`clockTime`、`instantAt`、`zoneOffset`、`offsetString`、`offsets`、`formatPlanTime`、`formatWeatherDate`、`projectToStaticMap`、`formatWeatherSummary`。
    - 统一文案、错误与导航定义：`PLAN_STATUS_LABELS`、`PLAN_EVENT_LABELS`、`MEMBER_RESPONSE_LABELS`、`NAV_TABS`、`DIALOG_TITLES`、`EMPTY_SECTION_COPY`、`ERROR_MESSAGES`、`getErrorText`。
    - 跨端组件 Props 契约：`AvatarProps`、`StatusBadgeProps`、`PlanCardProps`、`UpcomingBannerProps`、`PlanListProps`、`PlanScheduleSummaryProps`、`PlanActionsProps`、`PlanMembersProps`、`PlanHistoryProps`、`PlaceVotingProps`、`FriendPickerProps`、`FriendsViewProps`、`InvitationPreviewViewProps`、`AccountViewProps`、`NewPlanFormProps`、`ConfirmRequest` 等。
- `@fan/hooks`：完全无头（Headless）的 React 状态 Hook，Web 与 React Native 直接共用：
    - `useWorkspace(adapter)`：完整工作区状态机（各端仅注入存储与深链适配器）。
    - `useDashboard`、`usePlanDetail`、`usePlaceSearch`、`useSchedule`、`usePlacePicker`、`useStaticMap`、`usePlanWeather`、`useTravelTimes`、`useShareLink`、`useFriendPicker`。
- `@fan/design-tokens`：无单位的颜色、状态色板（`statusTones`、`memberResponseTones`）、头像色盘与 `getAvatarTint`、间距、圆角、字号、断点、布局尺寸与动效参数。Web 在 `styles/apply-theme.ts` 转为 CSS 变量，React Native 可直接用于 `StyleSheet`。各端仅需实现平台原生视图控件、导航容器、会话存储与剪贴板桥接。
