# 后端与数据库设计

## 第一阶段范围

后端采用模块化单体架构。一个 Fastify 进程处理 HTTP 请求，PostgreSQL 统一保存用户、聚餐和待处理任务。客户端通过 `packages/contracts` 共享计划类型和状态规则。

已实现 [Rauthy 登录](web.md#rauthy-登录)、本地 Bearer 鉴权、单向好友、创建与查询计划、好友邀请、分享链接与二维码、响应、多选投票、确认、完成、取消、归档、事件记录、[移动端推送和实时活动后端](push.md)。[Web 客户端](web.md) 和[移动端](mobile.md) 已接入聚餐流程。候选项编辑仍待开发。

## 后端模块

`apps/api/src/server.ts` 负责读取启动配置、监听端口和关闭连接。`app.ts` 组装 Fastify 应用、注册错误处理器、业务路由和健康检查。`db.ts` 提供数据库连接、事务和空库初始化。

业务代码位于 `apps/api/src/modules/`。修改接口时，先按业务找到对应目录。

| 目录 | 负责的功能 |
| --- | --- |
| `auth/` | 第三方登录适配、浏览器会话、Bearer 令牌签发与校验、退出 |
| `mcp/` | Streamable HTTP 接入、MCP Token 鉴权与饭局工具注册 |
| `users/` | 用户资料、COS 头像上传、单向好友 |
| `plans/` | 计划创建与查询、好友邀请、成员响应、投票、饭局照片、状态变更、事件和提醒 |
| `invitations/` | 分享链接与二维码、匿名预览、加入和重置入口 |
| `push/` | 设备绑定、活动订阅、投递任务和渠道适配 |
| `travel-times/` | 出行时间的查询、发布和撤回 |
| `environment/` | 城市、地点、地图、路线和天气服务及供应商适配器 |

每个模块通过 `routes.ts` 注册路由，`controller.ts` 处理 HTTP 参数与响应，`service.ts` 执行业务规则。需要访问数据库时由模块内的 `repository.ts` 封装 SQL。复杂的请求校验放在 `schema.ts`，聚餐权限与状态规则见 `plans/rules.ts`。

受保护的数据库操作通过 `auth/session.ts` 在同一事务中校验会话、执行业务操作。跨模块调用传递当前事务的 `Sql`，例如通过分享链接加入时，邀请模块锁定计划，计划模块更新成员、版本、事件和提醒。发布出行时间时，服务先校验成员和目的地，释放数据库连接后查询路线，写入前再开启事务复核会话、成员和目的地。

## 登录方式和鉴权复用

新增登录方式时，实现 [LoginProvider](../apps/api/src/modules/auth/provider.ts) 并在 `server.ts` 的 providers 列表中注册。每个提供方使用独立的回调地址。适配器负责生成授权请求、验证回调和返回可信的签发方、主体标识、显示名及头像。相同的签发方与主体标识对应同一个本地账号。Web 从会话接口读取登录按钮的名称和 ID。

[令牌模块](../apps/api/src/modules/auth/tokens.ts) 独立于 Fastify 和具体的登录服务。服务端可用 `issueToken` 为已验证的本地用户签发令牌，使用 `parseBearer` 解析请求头，在事务中通过 `verifyToken` 取得用户 ID 和会话哈希，并通过 `revokeToken` 撤销单个令牌。

[MCP 凭证模块](../apps/api/src/modules/auth/mcp.ts) 使用独立的 `verifyMcpToken` 校验凭证。启用时为账号生成随机值，结合用户 ID 和服务端密钥计算 HMAC-SHA256，使用户能在设置中再次查看相同的 Token。关闭时删除随机值。[凭证管理接口](api.md#mcp-设置)使用饭计划的短期访问令牌。

[MCP 路由](../apps/api/src/modules/mcp/routes.ts)在每次请求时校验独立的 MCP Token，再由[官方 TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions)处理协议协商和工具调用。两种协议版本都使用无状态 HTTP，每次请求只绑定一个经验证的账号。[工具实现](../apps/api/src/modules/mcp/server.ts)复用业务模块的参数校验、权限、事务和天气缓存。写入失败时先回滚事务，再返回工具错误。

可通过 `MCP_TOKEN_SECRET` 指定至少 32 个字符的随机密钥。未配置时，首次签发会在 `apps/api/.mcp-signing.key` 生成本机密钥。多个 API 实例需配置相同密钥。更换密钥并重启后，旧 Token 失效。重新运行 `pnpm dev` 会随测试库重建清空 MCP 设置。

## 聚餐规则

```mermaid
stateDiagram-v2
    [*] --> draft
    [*] --> confirmed : 创建时已定时间和地点
    draft --> confirmed : 补齐时间和地点
    draft --> discussing : 任一已加入成员手动开启
    discussing --> draft : 地点已定，时间待定
    discussing --> confirmed : 时间和地点均已确定
    confirmed --> completed
    draft --> cancelled
    discussing --> cancelled
    confirmed --> cancelled
    completed --> archived
    cancelled --> archived
```

- 只需计划名即可创建，发起人自动加入。用餐时间和用餐地点都已确定才进入已确认状态。仅定用餐地点时保持草稿并关闭地点协商。候选地点不会自动开启协商。
- 集合时间和集合地点可独立填写或清除，不影响确认状态。集合时间不得晚于用餐时间。集合地点和用餐地点在 API 层共用 Place 结构。集合地点独立存入 meeting_place（JSONB），不参与用餐地点投票，也不作为行程估算的目的地。
- 创建时可批量邀请好友，之后任一已加入成员在草稿、协商中和已确认阶段都能邀请自己的好友。邀请可跨越状态变化，直到本人响应或计划完成、取消。未响应者届时失去访问权，历史仍保留邀请记录。
- 每个计划拥有唯一的邀请入口。所有已加入成员均可分享链接和二维码。持有有效链接即可匿名预览标题、状态、集合和用餐的时间与地点、参加人数，只有加入时需要登录。人数包含发起人和已接受的成员。预览不公开候选地点、成员名单、投票或历史。链接可重复使用，发起人重置入口或计划结束后失效。重置不移除已有成员。
- 待响应者可查看计划与候选地点，接受后可查看成员和历史（含投票），拒绝后不再显示成员详情，仍可通过有效链接预览和重新选择加入。
- 未定用餐地点时，任一已加入成员均可手动开启协商，发起人也可直接指定地点。协商中所有已加入成员均可多次提交地点、支持多个地点或撤票。发起人选定地点后关闭提议和投票。饭局结束前，发起人仍可修改时间和地点，已确认的饭局保持确认状态。
- 由发起人手动标记完成或取消。归档是终态，outcome 保留结果。当前允许提前完成，不自动按时间结束。
- 计划时间用 timestamptz 保存，time_zone 用于本地展示，默认 Asia/Shanghai。候选地点保存名称、地址、可选的供应商标识与外部地点 ID 和成对的经纬度，统一按 GCJ-02 接收。后续接入其他坐标系时在服务边界转换。

## 数据关系

```mermaid
erDiagram
    users ||--o{ browser_sessions : owns
    users ||--o{ access_tokens : owns
    users ||--o| mcp_tokens : enables
    browser_sessions |o--o{ access_tokens : issues
    users ||--o{ friendships : owns
    users ||--o{ friendships : added_as_friend
    users ||--o{ plans : hosts
    plans ||--|{ plan_members : includes
    users ||--o{ plan_members : joins
    plan_members ||--o{ plan_invite_tags : shares
    plan_members ||--o{ plan_photos : uploads
    plan_members ||--o| plan_travel_times : shares
    plans ||--o{ plan_options : offers
    plan_members ||--o{ plan_options : proposes
    plan_options ||--o{ votes : gets
    plan_members ||--o{ votes : casts
    plans ||--|{ plan_events : records
    plan_events ||--o{ notifications : schedules
    users ||--o{ notifications : receives
    users ||--o{ devices : registers
    devices ||--o{ push_deliveries : receives
    notifications ||--o{ push_deliveries : dispatches
    live_activities ||--o| push_deliveries : refreshes
    devices ||--o{ live_activities : displays
    plans ||--o{ live_activities : updates
```

| 数据 | 约束与查询策略 |
| --- | --- |
| users | 本地 UUID 标识用户。Rauthy 按签发方和主体标识（iss、sub）唯一绑定，同名用户互相独立。登录时仅在 `has_custom_name` 为假时同步显示名，未上传头像时从 ID Token 或校验过主体的 UserInfo 同步默认头像链接。上传后清空 avatar_url，在 `avatar_path` 保存相对路径 `avatars/<uuid>.jpg`。写入 COS 时加上 `fan/`，访问时由 `IMAGE_BASE_URL` 提供域名和目录前缀 |
| browser_sessions | Web 和移动端共用。保存凭证摘要、用户 ID、到期时间、创建时间 created_at 和最近活跃时间 last_seen_at。两项时间在创建时相同，成功换取令牌时更新 last_seen_at 并续期 30 天。普通 Bearer 请求和换取失败不更新时间。退出或重新登录时删除旧会话，级联撤销关联令牌 |
| access_tokens | 保存随机 Bearer 令牌的 SHA-256 摘要、用户 ID、到期时间及可选的浏览器会话关联。独立令牌不依赖浏览器 |
| mcp_tokens | 仅为开启 MCP 的用户保存用户 ID 和唯一随机值，不保存完整 Token |
| login_challenges | 保存登录提供方、一次性 state、PKCE 校验码摘要、nonce 和到期时间。回调原子消费匹配的记录，随后在事务外调用对应登录方验证身份 |
| friendships | 以 (user_id, friend_id) 为主键，禁止添加自己。A 添加 B 后即可邀请 B，B 的好友列表不变。删除好友仅影响自己的列表和后续邀请，已发出的聚餐邀请仍有效 |
| plans.invite_id、plan_invite_tags | 每个计划有唯一的随机入口 ID。已加入成员首次获取分享入口时生成 link 和 qr 两条记录。每人每渠道只有一个标记，(plan_id,tag) 在两个渠道间共同唯一。预览和加入时按入口及标记识别邀请人和渠道。重置只更换入口 ID |
| plans、plan_members | 以 owner_id 判定管理权限。只有无邀请人的成员生成 owner_plan_id，其唯一约束保证每个计划至多一人无邀请人。延迟外键在提交时确保此人就是发起人。仅 friend 可处于待响应或已拒绝状态，因此发起人必须已接受。其他成员的 inviter_id 指向本计划成员，link 和 qr 只在接受时写入。重复加入不改变首次记录 |
| plan_options、votes | 同一计划内按供应商和外部地点 ID 去重，缺少外部 ID 的手填地点除外。复合外键保证选项、投票者、最终选择都属于同一计划。服务在事务内锁定计划，仅允许已接受成员在协商中投票或撤票 |
| plan_photos | 保存照片 UUID、扩展名、预览文件是否存在、饭局、上传成员和时间。设备生成缩略图和预览，与原文件一次上传到私有 COS 目录，已加入成员可长期查看缩略图和预览图并保存预览图。上传后 72 小时内可访问原件，签名不超过该期限。COS 按单独的原图前缀异步清理。照片独立于饭局版本和行程。饭局完成后仍可补传，取消或归档后仅可查看和保存 |
| plan_travel_times | 每位已加入成员每场饭局最多一条记录。调用路线服务前后都检查成员资格、计划状态和选定的用餐地点 ID。行程单独更新，不写入计划历史。更换用餐地点或结束饭局时在同一事务内清空。只改集合地点或重新指定相同选项时保留 |
| plan_events | 计划 ID 和版本构成主键。kind 只接受 created、joined 和计划动作类型。新增动作时同步更新 schema.sql 的 CHECK 约束。事件记录操作者和动作，兼作待发布事件表 |
| notifications | 收件人、计划、事件版本、类型共同去重。部分索引定位到期且未发送、未撤销的任务 |
| devices、live_activities | 加密保存设备端点及活动令牌，活动按设备与计划唯一 |
| push_deliveries | 每个设备的投递结果、活动更新、领取租约与重试时间 |

事务先锁定计划行，再检查可见性、版本与角色。并发操作使用相同版本时只有一次成功。业务数据、事件、通知在同一事务提交。读取详情使用共享锁，避免选项与历史来自不同版本。个人计划仅按会话账号查询，按创建、待接受、已加入和参加过分组。参加记录以成员已接受且计划完成为准，归档后保留。当前历史全量返回，后续按版本分页。

## 数据库设计取舍与待办

- **更新时间**由写入逻辑维护。计划动作和新成员加入时同步更新版本和 updated_at，重置邀请入口不改变列表排序。行程更新只改变个人记录的时间。
- **查询索引**随查询路径增加。单向好友列表使用 friendships 的主键。将来按 friend_id 反查或批量清理好友关系时评估反向索引。投票统计和个人支持状态使用 votes 主键的前两列或全部三列。增加按计划和用户查询全部投票的接口时，再评估 (plan_id,user_id) 索引。
- **主键**在当前 PostgreSQL 17 环境使用 gen_random_uuid()。升级到 PostgreSQL 18 或更高版本且写入量显著增长时，可压测内部主键改用 uuidv7() 的收益。邀请入口和来源标记继续独立随机生成。
- **账号注销**在上线前明确数据保留期限和删除流程。拟保留用户 UUID 和历史计划，解除登录身份绑定，替换昵称，清除头像和个人偏好，撤销会话、令牌和设备绑定，清理双向涉及该用户的好友记录。还需确定未结束计划的转交或取消规则，检查事件载荷、行程、通知和备份中的个人信息。
- **多身份绑定**在需要同一账号绑定多个登录身份时引入 user_identities，保留签发方和主体标识的组合唯一性。当前每个本地账号最多绑定一个外部身份，可同时配置多个登录提供方。

## 后续服务边界

1. **通知与实时活动**。独立 worker 按设备投递。详见[部署与接口](push.md)。三端在登录后同步已绑定的设备，鸿蒙通过 Push Kit 接收普通通知，通过 [App Linking](mobile.md#app-linking-邀请链接) 打开 HTTPS 邀请。
2. **环境服务**。已实现[地点搜索、路线估算和天气查询](api.md#环境服务)。每项能力独立配置供应商顺序，业务接口与计划存储不依赖供应商返回格式。路线起点只用于当次请求。环境服务不可用时仍可手填地点和确认计划。天气按坐标、日期及可选的用餐小时合并并发请求。API 进程缓存成功预报 10 分钟，客户端仅复用剩余有效期，失败或无数据时不写入缓存。
3. **客户端**。Web 使用 React 和 HeroUI，移动端共享 React Native 和 HeroUI Native 界面。鸿蒙通过 RNOH 加载 HAP 内置的 JS 包，使用 ArkTS TurboModule 访问安全存储、日历、剪贴板、定位与系统时间选择器。详见[鸿蒙构建与迁移](mobile.md#鸿蒙)。
4. **上线前**。补齐登录与邀请频控、屏蔽、日志脱敏、密钥管理、数据保留与删除策略。拆分建表与运行账号权限，建立备份及恢复演练。

## 环境服务扩展

客户端只依赖 packages/contracts 的请求和结果类型。HTTP 层校验会话与请求参数，释放数据库连接后调用 `apps/api/src/modules/environment/service.ts`。该模块负责超时与按序回退，供应商适配器负责请求、鉴权、坐标和单位处理、响应校验与错误识别。config.ts 仅在启动时组合各项能力。

| 能力 | 当前适配器 | 约定 |
| --- | --- | --- |
| places | amap | 返回可直接提交的 Place 数组。reference.provider 和 reference.id 共同标识外部地点 |
| routes | amap | 返回步行、驾车、骑行或公交地铁的距离和用时估算，单位为米和秒。骑行和公交使用[路径规划 2.0](https://lbs.amap.com/api/webservice/guide/api/newroute)，公交先从起终点反查城市编码 |
| weather | qweather、amap | 和风按地点和用餐时刻匹配[逐小时预报](https://dev.qweather.com/docs/api/weather/weather-hourly-forecast/)。仅提供日期时按北京时间的自然日查询。高德从坐标查行政区编码，提供每日预报 |

新增供应商时，在 environment 下实现所需的 Providers 函数，传递 AbortSignal，校验响应后映射到共享类型。只在 config.ts 注册该供应商实际提供的能力，补充配置示例与模拟响应测试。无需新增计划表字段，也无需在前端判断供应商。历史地点依靠已保存的名称、地址与坐标展示，不能直接把旧外部 ID 交给另一供应商。

同一能力按配置顺序调用，单个供应商总超时 3 秒，包含适配器内多次请求。错误和超时会触发下一家。有效空搜索或空路线直接返回空数组。预报无对应日期返回 null 并继续查询，所有供应商都未给出结果时，若至少有一次有效的无数据响应则返回 404，否则返回 503。业务请求不携带供应商密钥，响应不转发原始异常。使用备用供应商时，查询坐标也会发送给备用方。

适配器参考了高德的[地点搜索](https://lbs.amap.com/api/webservice/guide/api-advanced/newpoisearch)、[路径规划](https://lbs.amap.com/api/webservice/guide/api/direction)、[逆地理编码](https://lbs.amap.com/api/webservice/guide/api/georegeo)和[天气查询](https://lbs.amap.com/api/webservice/guide/api/weatherinfo)，以及和风的[每日预报](https://dev.qweather.com/docs/api/weather/weather-daily-forecast/)和[身份认证](https://dev.qweather.com/docs/configuration/authentication/)。
