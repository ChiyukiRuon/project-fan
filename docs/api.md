# 计划 API 联调

## 登录与会话

受保护的业务接口只接受 `Authorization: Bearer <accessToken>`。令牌由饭计划签发。直接提交浏览器 Cookie、用户 ID 或外部登录服务的访问令牌会返回 401。邀请预览和健康检查仍可匿名访问。

Web 与 API 使用同一源。浏览器发起登录、换取令牌和退出时，Origin 必须匹配 `PUBLIC_URL`。下表中的 `{provider}` 取自登录方式列表的 id，目前支持 [Rauthy](web.md#rauthy-登录)（`rauthy`）。

| 方法与路径 | 说明 |
| --- | --- |
| GET /v1/auth/session | 返回 `{ providers: [{ id, name }], userId, webOrigin }`。未登录或会话过期时 userId 为 null。没有登录方式时 providers 为空，省略 webOrigin |
| POST /v1/auth/{provider}/login | 无请求体。返回 `{ url }` 并设置 10 分钟有效的 HttpOnly 校验 Cookie，浏览器跳转到 url |
| GET /v1/auth/{provider}/callback | 供登录方回调。成功后设置 30 天有效的 HttpOnly 会话 Cookie 并跳转至 `/?login=success`，授权失败时跳转至 `/?login=failed` |
| POST /v1/auth/token | 携带会话 Cookie 和 `X-Fan-User`，无请求体。返回 `{ tokenType: 'Bearer', accessToken, expiresIn }`，expiresIn 为 900 秒。成功时同步续期浏览器会话和 Cookie，有效期从本次换取起算 30 天 |
| POST /v1/auth/logout | 携带会话 Cookie 和 `X-Fan-User` 时，撤销整个浏览器会话并清除 Cookie。显式携带 Authorization 时只撤销该 Bearer 令牌。成功返回 204 |

`X-Fan-User` 使用当前标签页从会话接口取得的 userId。服务端校验它与 Cookie 对应的账号是否一致，防止其他标签页换人后误操作。业务请求无需携带该字段。

### 移动端登录

[移动端](mobile.md) 共用 Rauthy 授权流程。iOS 和 Android 使用系统授权窗口，鸿蒙使用系统浏览器。开启 Rauthy 后可调用下列接口。所有请求均使用 POST，响应禁止缓存。

| 路径 | 请求和响应 |
| --- | --- |
| `/v1/auth/mobile/login` | 无请求体。返回授权地址 `url` 和 PKCE 校验值 `verifier`，应用单独存储校验值 |
| `/v1/auth/mobile/callback` | 提交 `{ url, verifier }`。url 为收到的完整回调地址。服务端核对回调前缀并一次性消费 10 分钟内的 state 和校验值，向 Rauthy 换码、验签，返回 `{ userId, mobileSession }` |
| `/v1/auth/mobile/token` | 提交 `{ userId, mobileSession }` 换取 900 秒有效的 Bearer 令牌，成功时将会话延长到 30 天后 |
| `/v1/auth/mobile/logout` | 提交 `{ userId, mobileSession }`，撤销该设备会话及关联令牌，返回 204 |

移动端和 Web 共用身份绑定和会话表。移动端的挑战记录及会话摘要输入使用独立的 `mobile:` 前缀。业务请求只携带短期 Bearer 令牌。请勿记录授权地址、回调参数、校验值或会话凭证。

## MCP 设置

使用当前账号的饭计划访问令牌请求以下接口。响应禁止缓存。MCP Token 仅用于下方的工具服务，无法调用登录、设置或其他业务接口。

| 方法与路径 | 说明 |
| --- | --- |
| GET /v1/me/mcp | 默认返回 `{ enabled: false }`。开启后返回 `{ enabled: true, token }` |
| POST /v1/me/mcp | 请求体为 `{ enabled: boolean }`，返回更新后的设置。重复开启保留现有 Token，关闭后立即撤销，再次开启会生成新 Token |

## MCP 工具服务

1. 登录饭计划，在「设置」中开启 MCP。复制服务地址和 Token。
2. 在支持 **Streamable HTTP** 和 Bearer 鉴权的 MCP 客户端中添加服务。Web 开发地址默认为 `http://127.0.0.1:5173/v1/mcp`，也可直连 API 的 `http://127.0.0.1:3000/v1/mcp`。跨设备使用时，请改用客户端能访问的 HTTPS 地址。
3. 若客户端提供 Bearer Token 输入框，直接粘贴 Token。若使用自定义请求头，填写 `Authorization: Bearer <MCP Token>`。不要把凭证写进 URL、对话或仓库。
4. 连接后可先尝试「列出我待响应的饭局」。持有 Token 的客户端也能创建、修改、取消饭局和邀请好友，请只授权可信客户端，建议开启写操作确认。退出登录不会撤销 Token。关闭 MCP 后，新请求立即返回 401。

服务与 API 一起启动，无需单独运行进程。每个请求都要携带 Token。服务支持 `server/discover` 和旧版 `initialize` 握手，通过 `tools/list` 发现工具，通过 `tools/call` 调用。使用 POST 发送 JSON，请求头包含 `Accept: application/json, text/event-stream`。不提供独立的 GET 事件流。携带 `Origin` 时必须匹配 `PUBLIC_URL` 的源，主机名应使用配置的公开域名、localhost 或 IP 地址。

| 工具 | 参数与用途 |
| --- | --- |
| `get_profile` | 无参数，查看当前账号的好友 ID、昵称和交通偏好 |
| `list_friends` | 无参数，获取可邀请的好友列表 `friends` |
| `list_plans` | 可选 `participants: true`，返回[四组饭局](#我的计划) |
| `get_plan` | 传 `id`，查看有权访问的详情、版本和候选地点 |
| `create_plan` | 见[创建与邀请](#创建与邀请)，最少传 `{"title":"周末聚餐"}`。填写 `inviteeIds` 会立即发送邀请 |
| `plan_action` | 传饭局 `id` 和包含 `kind`、`version` 的 `action`，支持[全部七种动作](#操作) |
| `get_invite_link` | 传饭局 `id`，返回当前成员的分享链接 `url`。仅限已加入且未结束的饭局 |
| `reset_invite_link` | 传饭局 `id`，重置邀请入口并返回新链接 `url`。仅发起人可操作，所有成员之前分享的链接和二维码立即失效 |
| `join_by_invite_link` | 传完整邀请链接 `url`，当前账号加入后返回饭局 `id` 和 `version`。重复加入不增加版本 |
| `list_travel_times` | 传 `id`，将 `travelDestinationId` 作为 `optionId`，获取已共享的行程 `travelTimes` |
| `search_places` | 例如 `{"query":{"keyword":"火锅","city":"杭州"}}`，返回 `places` |
| `estimate_routes` | 传 `origin`、`destination` 和 `mode`，返回 `routes`，不会共享行程 |
| `get_weather` | 传 `coordinates`、`date` 和可选的 `mealAt`，查看带来源的预报 |

要获取邀请链接，先从 `list_plans` 找到饭局 `id`，再调用 `get_invite_link`。持有链接的人可以加入饭局，请仅分享给受邀者。通过链接加入时，`join_by_invite_link` 只接受当前 `PUBLIC_URL` 对应的完整链接，请保留 `#` 和后面的全部内容。

收到应用内好友邀请时，先用 `get_plan` 核对饭局和当前版本。用户确认接受后，用下列参数调用 `plan_action`。将示例 ID 和版本替换为查询结果。

```json
{
    "id": "e9c1a88a-fae9-4206-b171-c58f6c81873c",
    "action": { "kind": "respond", "version": 2, "response": "accepted" }
}
```

业务失败时工具返回 `isError: true`，文本中包含业务错误码。遇到 `stale_version` 应重新获取详情并核对变化，避免自动覆盖他人的修改。地点、路线和天气查询会将相应查询参数发送给已配置的[环境服务](#环境服务)，未配置时返回 `environment_unavailable`，仍可手填地点创建饭局。

## 计划接口示例

以下示例使用饭计划签发的有效访问令牌。请勿将令牌写入脚本或提交到仓库。

```powershell
$base = 'http://127.0.0.1:3000/v1/plans'
$headers = @{ Authorization = 'Bearer ' + (Read-Host '输入饭计划访问令牌') }
$body = @{
    title = '周末晚餐'
    timeZone = 'Asia/Shanghai'
    mealAt = (Get-Date).AddDays(3).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    options = @(@{
        placeName = '街角餐厅'
    })
} | ConvertTo-Json -Depth 5
$plan = Invoke-RestMethod -Method Post -Uri $base -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $body
$url = "$base/$($plan.id)"
Invoke-RestMethod -Method Post -Uri "$url/actions" -Headers $headers -ContentType 'application/json' -Body '{"version":1,"kind":"transition","status":"discussing"}'
Invoke-RestMethod -Uri $url -Headers $headers
```

| 方法与路径 | 说明 |
| --- | --- |
| GET /health | 进程存活检查，免认证 |
| GET /v1/me | 返回 id、displayName、preferredRouteMode（默认 driving）和头像信息。已上传的头像使用 imageBaseUrl 和 avatarPath，未上传时可返回登录服务的 avatarUrl。可用 id 添加好友 |
| PUT /v1/me/profile | 提交 displayName、avatar 中的一项或两项。去除首尾空白后昵称应为 1 至 64 个字符，不能包含控制符或换行。成功返回更新后的本人资料，再次登录时保留自定义昵称和头像 |
| POST /v1/me/preferred-route-mode | 提交 `{"mode":"transit"}` 更新自己的偏好，成功返回 204。支持 walking、bicycling、transit、driving。偏好仅本人可见，修改后不会重新计算或更改已共享的行程 |
| POST /v1/plans | 仅 title 必填，返回 201 和计划摘要。每个方案可附加 address、reference 和 coordinates，坐标包含 longitude 和 latitude |
| GET /v1/me/plans | 按当前登录账号返回 created、pending、joined、past 四组计划摘要，无需参数 |
| GET /v1/plans/:id | 返回摘要、ownerId、本人 response、options。已接受成员另有 members 和 history，配置 COS 后还会返回 photos |
| POST /v1/plans/:id/photos | 已加入的成员在饭局进行中或已完成但未归档时上传一张照片，成功返回 201 和照片信息 |
| POST /v1/plans/:id/actions | 发送下表中的动作，成功返回更新后的摘要 |

## 头像上传与访问

Web 和移动端先在本机裁剪，再将正方形 JPEG 以 `data:image/jpeg;base64,...` 传入 `avatar`，边长最多 1024 像素。客户端按 JPEG 实际字节数检查，超过 1 MiB 时从同一裁剪区域逐步缩小并重新编码，直到满足上限。反向代理需为含 Base64 的请求体预留 1.5 MiB。API 鉴权、解码并重新编码图片，通过[腾讯云 COS Node.js SDK](https://cloud.tencent.com/document/product/436/31953)上传到 `fan/avatars/<uuid>.jpg`。上传成功后再次验证会话，在同一事务内更新头像路径和昵称。客户端不能指定对象键或上传外部 URL。

开发时在根目录 `.env` 设置以下变量并重启 API。生产环境由服务进程注入同名变量。访问域名需要能直接读取头像，推荐使用[自定义域名或 CDN](https://cloud.tencent.com/document/product/436/102489)。例如，存储桶设为私有，CDN 配置授权回源，允许客户端访问头像目录。API 不修改对象 ACL。

```dotenv
IMAGE_BASE_URL=https://images.example.com/fan/
COS_BUCKET=fan-1250000000
COS_REGION=ap-shanghai
COS_SECRET_ID=
COS_SECRET_KEY=
# 仅使用临时密钥时填写
COS_SESSION_TOKEN=
```

- `IMAGE_BASE_URL` 指向应用图片根目录，使用 HTTPS（本地回环允许 HTTP）。API 保留配置的路径前缀并补齐末尾的 `/`。数据库和接口中的 `avatarPath` 均为 `avatars/<uuid>.jpg`。按上例，客户端拼接 `imageBaseUrl` 与 `avatarPath` 后访问 `https://images.example.com/fan/avatars/<uuid>.jpg`。更换域名只需修改配置并重启 API。
- COS 凭证仅保存在服务端，授权范围可限定为该桶 `fan/avatars/*` 的 `cos:PutObject`。只配置访问地址可读取已有头像。未启用上传时仍可修改昵称，提交头像会返回 503 `avatar_unavailable`。格式错误返回 400 `invalid_avatar`，上传失败返回 502 `avatar_upload_failed`。
- 每次上传使用新键。旧头像和上传成功后数据库未写入的对象不会自动删除。清理前按 `fan/` 加上 `users.avatar_path` 核对仍在使用的键，测试环境和生产环境使用不同的桶。

### 个人资料迁移

新库已包含所需字段。已完成 001 至 004 的旧库先备份，依次执行 [005-display-name.sql](../apps/api/migrations/005-display-name.sql) 和 [006-avatar-path.sql](../apps/api/migrations/006-avatar-path.sql)。已执行 005 的库跳过该脚本。已执行旧版 006 的库需暂停旧 API 并重新执行新版 006，更新头像目录的校验规则。当前没有旧文件，无需迁移 COS 对象。确认 `IMAGE_BASE_URL` 指向应用目录后启动新版 API，最后发布客户端。原有昵称和登录服务的头像链接会保留。回滚 API 前先暂停登录，避免旧版登录逻辑覆盖自定义资料。

## 饭局照片

当状态为 `confirmed` 且已到用餐时间 `mealAt` 时，饭局正在进行。集合时间不触发切换。已加入的成员可以在饭局进行中上传照片，也可以在饭局已完成（`completed`）后补传。已取消或已归档的饭局只允许查看和保存已有照片。上传不会改变饭局版本或写入动态。

多选时客户端逐张上传，每张照片使用独立请求。设备从系统选图器提供的文件生成两张 JPEG，按照片方向显示，保持宽高比。通过一次 `POST /v1/plans/:id/photos` 提交 `multipart/form-data`，必须包含以下三个文件字段。

| 字段 | 内容 | 限制 | 私有 COS 路径 |
| --- | --- | --- | --- |
| `photo` | 系统提供的原件 | JPEG、PNG、WebP、GIF、HEIC、HEIF 或 AVIF，最大 32 MiB | `fan/photos/originals/<uuid>.<扩展名>` |
| `preview` | JPEG 预览 | 最长边 1536 像素，最大 4 MiB | `fan/photos/previews/<uuid>.jpg` |
| `thumbnail` | JPEG 缩略图 | 最长边 256 像素，最大 256 KiB | `fan/photos/thumbnails/<uuid>.jpg` |

API 读取原件的图片头并校验两张 JPEG，原样保存三个文件。原件可能包含拍摄位置等元数据。三个文件全部保存成功后再写入照片记录。部分上传失败或写入记录失败时，API 会尝试删除本次上传的对象。上传前和保存记录前均检查会话、参与状态和用餐时间。尚未开始、已取消或已归档时分别返回 409 `plan_not_started`、`plan_cancelled` 或 `plan_archived`，图片无效时返回 400，未配置存储时返回 503，写入 COS 失败时返回 502。

`GET /v1/plans/:id` 在 `photos` 中按上传时间倒序返回照片。每项包含 `id`、`userId`、`createdAt` 和有效期为 15 分钟的缩略图链接 `thumbnailUrl`、预览图链接 `url`、预览图下载链接 `previewDownloadUrl`。上传后 72 小时内还提供原图查看链接 `originalUrl` 和下载链接 `downloadUrl`，有效期取 15 分钟和剩余时间的较小值，按整秒向下取整。到期后省略这两个字段。下载文件名包含在签名中。待响应的邀请、邀请预览、列表摘要和 MCP 不返回照片链接。链接在有效期内可直接访问，请勿公开分享。

### 部署与迁移

1. 新库直接使用当前表结构。已有库完成 001 至 006 后，先备份，依次执行 [007-plan-photos.sql](../apps/api/migrations/007-plan-photos.sql)、[008-original-photos.sql](../apps/api/migrations/008-original-photos.sql) 和 [009-photo-previews.sql](../apps/api/migrations/009-photo-previews.sql)，跳过已执行的脚本。新版只展示 `has_previews=true` 的照片。空相册无需迁移文件。其他环境如有历史照片，暂停上传，按 UUID 将两张 JPEG 复制到新路径，缺少时从原件生成。仅复制未过期的原件。核对内容和私有权限后设置 `has_previews=true`，保留原有 `created_at`。切换后确认新路径可用，再清理旧路径的副本，避免旧文件绕过自动删除。
2. 复用[头像的 COS 配置](#头像上传与访问)。将 `fan/photos/*` 设为私有，确保桶策略和 CDN 不允许匿名读取该目录。给 API 凭证授予该目录的对象写入、私有 ACL 设置、读取及删除权限。删除用于清理上传期间饭局被取消或归档等情况下未关联的对象。无需开通图片处理。反向代理需允许此接口接收 37 MiB 的请求体。
3. 在未启用版本控制的 COS 桶添加[生命周期规则](https://cloud.tencent.com/document/product/436/17029) `fan-photo-originals-3d`，前缀仅为 `fan/photos/originals/`，当前版本按最后修改时间满 3 天后过期删除，保留其他规则。请勿对整个 `fan/photos/` 配置过期删除。已开启版本控制时还需处理历史版本。COS 每天扫描并异步删除，复制文件也会更新最后修改时间。API 按数据库中的上传时间控制原图访问，预览图和缩略图长期保留。
4. 协调升级 API、Web 和移动端，旧客户端需要同步更新以支持原图到期。用两个已加入的账号验证 JPEG、HEIC 原图上传、预览、结束后补传和归档后下载，并确认去掉签名后不能访问图片。回退前核对旧版本的对象路径和原图访问期限，避免重新开放已到期的原图。

## 我的计划

各组按最近更新时间倒序排列。仅使用会话中的用户身份，已拒绝的邀请不进入列表。传入 `?participants=1` 时，每个摘要额外返回 participants，为已参加者的昵称数组。待响应者收到 null，默认省略该字段。有头像时附带同顺序的头像链接数组 participantAvatarUrls，未设置头像的位置为 null。好友、已加入的成员和行程资料也会在有头像时返回 avatarUrl。

- created 包含我创建的全部计划，包括已取消和已归档的计划。
- pending 包含我尚未响应且计划未结束的好友邀请。接受后移入 joined，拒绝或计划结束后移除。
- joined 包含我已加入、由他人创建且尚未结束的计划。
- past 包含我已加入且已完成的聚餐，包括完成后归档的聚餐。自己创建并完成的计划同时出现在 created 和 past。参与者还可在 past 中找到已加入、有照片的已取消饭局，包括取消后归档的饭局。发起人通过 created 查看已取消的饭局。

## 创建与邀请

最小请求体为 `{"title":"周末聚餐"}`。可选字段包括 timeZone、集合时间 meetingAt、集合地点 meetingPlace、用餐时间 mealAt、受邀用户 UUID 数组 inviteeIds，以及用餐地点 mealPlace 或候选用餐地点数组 options（最多 20 项）。mealPlace 与非空 options 互斥。创建和邀请共用事务，重复邀请、邀请自己或用户不存在时整体回滚。

```json
{
    "title": "周末聚餐",
    "inviteeIds": ["e9c1a88a-fae9-4206-b171-c58f6c81873c"],
    "meetingAt": "2099-01-01T17:30:00+08:00",
    "meetingPlace": { "placeName": "地铁站", "address": "A 出口" },
    "mealAt": "2099-01-01T18:00:00+08:00",
    "mealPlace": { "placeName": "街角餐厅" }
}
```

将示例 UUID 替换为自己已添加的好友 ID。非好友无法定向邀请。集合信息可选，集合时间不能晚于用餐时间。options 只包含候选用餐地点。只有 mealAt 和已选用餐地点都存在时才会进入 confirmed。先定地点会结束地点协商并保留 draft，之后执行 setSchedule 自动确认。详情中的 proposedBy 标识提议者。邀请和响应在草稿、协商中和已确认阶段均有效，完成或取消后失效。

## 好友、链接与二维码

除邀请预览外，下列 API 均需登录。好友为单向关系，添加时无需对方同意。收到聚餐邀请后仍可接受或拒绝。所有已加入成员都可以邀请自己的好友、分享链接和二维码。仅发起人可以重置共享入口。

| 方法与路径 | 参数与行为 |
| --- | --- |
| POST /v1/friends | 提交 userId 立即添加好友，返回 id 和 displayName。重复添加返回同一好友 |
| GET /v1/friends | 仅返回自己添加的好友，每项包含 id 和 displayName |
| DELETE /v1/friends/:userId | 从自己的列表移除好友，返回 204，不影响对方列表或已发送的聚餐邀请 |
| GET /v1/plans/:id/invite-link | 返回唯一入口 id、当前成员的分享地址 url 和 PNG 数据 URL 格式的 qrCode |
| DELETE /v1/plans/:id/invite-link | 重置入口，使所有已发出的链接和二维码失效，返回 204 |
| POST /v1/invitations/preview | 只需链接中的 token，无需登录。返回 title、status、meetingAt、meetingPlace、mealAt、mealPlace、timeZone、participantCount |
| POST /v1/invitations/join | 提交 token，明确加入并返回计划 id、version，重复加入不重复写入 |

接续上文的 PowerShell 示例生成邀请。

```powershell
$share = Invoke-RestMethod -Method Get -Uri "$url/invite-link" -Headers $headers
$share.url
[IO.File]::WriteAllBytes("$env:TEMP/fan-invite.png", [Convert]::FromBase64String($share.qrCode.Split(',')[1]))
```

每个计划只有一个入口 ID。分享地址和二维码内容均指向 /invite，片段格式为 `#入口ID.来源标记`。标记区分分享者和渠道，客户端应直接展示返回的二维码。自行用 url 生成二维码会被记作链接。转发保留原分享者和渠道。

只有已加入的成员能查看成员列表。每条记录包含 userId、displayName、response、inviterId 和 inviteMethod，便于核对非好友的昵称。仅已加入且设置了头像的成员会附带 avatarUrl。friend 表示应用内好友邀请，link 和 qr 分别代表链接与二维码。后两者只有成功加入时才记录 accepted，重复加入不会改写来源。

PUBLIC_URL 指定生成邀请地址时使用的源，默认值为本地占位地址。将链接或二维码地址中 # 后的完整内容作为 token 提交给预览或加入接口。

预览中未设置的时间和地点返回 null，两个地点仅返回 placeName 和 address。participantCount 仅统计已加入成员，含发起人。预览不返回成员名单、候选地点或投票。拒绝应用内邀请后仍可凭有效链接预览。登录后主动加入会将待响应或已拒绝的邀请转为已接受。链接失效后预览和加入返回 404。

## 操作

每个动作必须包含当前整数 version，成功后使用响应中的新版本。optionId 来自详情的 options 数组。

| kind | 附加字段 | 允许的操作者 |
| --- | --- | --- |
| transition | status 取 discussing、completed、cancelled 或 archived，须符合[状态图](architecture.md) | 任一已加入成员可从 draft 开启 discussing，其他操作仅限发起人 |
| invite | inviteeIds 非空数组，兼容原有单人 userId，两者只能传一个 | 所有已加入成员，可邀请自己的好友。整批只增加一个版本，任意一人不可邀请时整批回滚 |
| respond | response 取 accepted 或 declined | 待响应者 |
| setSchedule | timeZone、meetingAt、meetingPlace、mealAt、mealPlace、optionId 至少提交一项。可在同一次更新中填写用餐地点 mealPlace 或选定候选地点 optionId，两者互斥。时间使用带时区的 ISO 格式。省略保留原值，集合字段传 null 可清除 | 发起人 |
| propose | places，每次提交 1 到 20 个地点，可多次提交 | 协商中的已接受成员 |
| vote | optionId、布尔值 support，false 表示撤票 | 协商中的已接受成员 |
| confirm | optionId 或 mealPlace 二选一，可跳过协商。饭局结束前可再次提交以更换用餐地点，保留原时间和提醒 | 发起人 |

创建计划、提议、确认和修改安排时，同一计划中 `reference.provider` 和 `reference.id` 均相同的用餐地点复用首次保存的选项。名称、地址、坐标、提议者和已有投票均保留。重复提议仍记录一次动作并增加版本。不同供应商的同名 ID 和未填写 reference 的地点分别保存。

创建和修改安排时，timeZone 支持固定偏移（如 `+08:00`）与已有的 IANA 时区（如 `Asia/Shanghai`）。只提交时区会保留已存的时间点。Web 端更改时区时会同时提交按新偏移换算后的用餐和集合时间。

手动进入 discussing 后，成员可提交 `{"kind":"propose","version":2,"places":[{"placeName":"甲餐厅"},{"placeName":"乙餐厅"}]}`。需要直接定地点时，发起人可在草稿阶段提交 `{"kind":"confirm","version":1,"mealPlace":{"placeName":"甲餐厅"}}`。

错误体包含 error 字段。400 表示输入无效，401 表示令牌无效或过期，403 表示无操作权限，404 表示计划不存在或不可见，409 表示版本或业务状态冲突。收到 stale_version 时先重新获取详情，再根据当前状态决定是否重新提交。

## 移动端推送

参见[同一账号跨设备同步的通知设置](push.md#账号通知设置)、[设备注册、解绑和实时活动订阅](push.md#设备接口)及[投递配置与数据库迁移](push.md#部署与迁移)。

## 行程时间

新库已包含行程表和集合地点标识。已有库先确认已完成 001 至 003 迁移。备份数据库、停止旧 API 和推送 worker 后，执行一次 [004-meeting-travel.sql](../apps/api/migrations/004-meeting-travel.sql)，再启动新版 API 和 worker，最后更新客户端。迁移只清除已设置集合地点的饭局中原先算到餐厅的行程，保留其他行程。由于没有保存出发坐标，受影响的成员需要重新计算。

`/v1/plans/:id/travel-times/:optionId` 需登录，`optionId` 取饭局的 `travelDestinationId`。有集合地点时使用集合地点标识，否则使用 `selectedOptionId`。两处都未设置时该值为 `null`，不请求行程接口。仅限未结束饭局中已加入的成员，允许用餐时间待定。三个操作均返回当前成员行程数组，包含 `userId`、`displayName`、`mode`、`durationSeconds`、`updatedAt`。

| 方法 | 行为 |
| --- | --- |
| GET | 获取已共享的行程时间 |
| POST | 提交 `origin`、`mode` 和预览返回的 `routeId`，省略 `routeId` 时默认选第一条。仅当饭局终点缺少坐标时须补交本次选定的 `destination` 坐标 |
| DELETE | 移除自己的行程时间 |

多路线功能无需新增数据库迁移。先升级 API，再更新 Web 和移动端。旧客户端仍可直接提交行程。新版客户端连接旧 API 时只能选第一条路线。

保存时服务端重新查找所选路径并采用最新用时。所选路线已不可用时返回 409 `route_changed`，应重新预览并选择。起终点均使用 GCJ-02。行程记录不包含出发地址和坐标，不增加计划版本。地点变更时返回 409 `destination_changed`，需要刷新详情。找不到路线时返回 404 `route_unavailable`，地图服务不可用时返回 503，失败不覆盖原记录。

## 环境服务

下列接口均需登录，POST 请求使用 JSON 请求体。当前面向中国大陆，使用 GCJ-02 经纬度和北京时间日期。客户端无需指定供应商。

`GET /v1/environment/cities` 返回手动选城列表。每项包含城市名 `name`、省份 `province`、搜索区域编码 `region` 和地图中心 `center`。服务端从[高德行政区域查询](https://lbs.amap.com/api/webservice/guide/api/district)获取数据，成功后在内存缓存 24 小时。

| POST 路径 | 请求 | 返回 |
| --- | --- | --- |
| /v1/environment/convert-gps | 浏览器 GPS 坐标对象（WGS-84），含 longitude 和 latitude | [高德转换](https://lbs.amap.com/api/webservice/guide/api/convert)后的 GCJ-02 坐标对象 |
| /v1/environment/map | center 为坐标对象，zoom 为 3 到 17 的整数 | image 为 512 × 288 的高德静态地图 Data URL |
| /v1/environment/city | GCJ-02 坐标对象，含 longitude 和 latitude | name 为定位城市名称，region 为搜索区域标识，可直接传入 places 的 city |
| /v1/environment/places | 三选一，传 keyword 和可选的 city、origin，传 center 和可选的 keyword，或只传 point | 关键词搜索指定 city 时限定该区域，附加 origin 时合并该市内靠近定位点的匹配地点。返回地点数组，客户端按直线距离排序 |
| /v1/environment/routes | origin、destination 均为坐标对象，mode 取 walking、bicycling、transit 或 driving | 按[高德路径规划 2.0](https://lbs.amap.com/api/webservice/guide/api/newroute)查询最多三条不同路线，每项含 routeId、distanceMeters 和 durationSeconds，可选 summary 为途经道路或公交线路，lines 为多段折线，每段由一组 `[经度, 纬度]` 构成 |
| /v1/environment/weather | coordinates、YYYY-MM-DD 格式的 date，可选带时区的 mealAt | 小时或每日预报、来源 attributions 和缓存剩余毫秒数 validForMs |

地图选点复用地点查询接口，`center` 和 `point` 都是包含 `longitude` 和 `latitude` 的坐标对象。传 `center` 时使用[高德周边搜索](https://lbs.amap.com/api/webservice/guide/api-advanced/newpoisearch)，半径 1500 米，关键词最多 80 个字符。传 `point` 时使用[逆地理编码](https://lbs.amap.com/api/webservice/guide/api/georegeo)，第一项保留点击坐标并用地址命名，后续最多返回 8 个周边地点。动态地图的独立凭据和同源代理见[地图选点](web.md#地图选点)。

地点示例

```json
{
    "placeName": "街角餐厅",
    "reference": { "provider": "amap", "id": "example" },
    "coordinates": { "longitude": 116.41, "latitude": 39.92 }
}
```

手填地点可省略 reference。天气查询使用用餐地点坐标，date 是北京时间的自然日。传入 mealAt 时，date 必须与该时刻对应。和风天气按用餐所在小时返回 forecastTime、condition、temperatureC，以及可用的 feelsLikeC、precipitationProbability（0 到 1）和 windScale。预报范围最多 240 小时。

省略 mealAt 或回退到高德时，每日预报包含 date、day、night、dayTemperatureC 和 nightTemperatureC。高德取白天和夜间温度，和风取白天最高与夜间最低。温度均为摄氏度。成功预报缓存 10 分钟，客户端按 validForMs 复用。展示天气时保留来源信息。

服务端在根目录 `.env` 中配置高德的 `AMAP_KEY` 或和风天气的 JWT 凭据，也可以同时配置两者。和风天气已停用旧配置 `QWEATHER_KEY`，请按[身份认证文档](https://dev.qweather.com/docs/configuration/authentication/)在控制台上传 Ed25519 公钥，并填写以下配置。

```dotenv
QWEATHER_HOST=控制台的专属域名
QWEATHER_DEVELOPER_ID=控制台设置中的开发者ID
QWEATHER_PROJECT_ID=项目ID
QWEATHER_KEY_ID=凭据ID
QWEATHER_PRIVATE_KEY_FILE=credentials/qweather-private.local.pem
```

主机仅填域名，不含协议与路径。在控制台「设置」中查找以 Q 开头的 10 位开发者 ID（`iss`），在「项目管理」中查找项目 ID（`sub`）和凭据 ID（`kid`）。私钥文件使用 PEM 格式，路径相对于仓库根目录，也可使用绝对路径。私钥仅保存在服务端。服务端在每次请求时自动签发短期 JWT。以下供应商顺序示例需要两套凭证。

```dotenv
PLACE_PROVIDERS=amap
ROUTE_PROVIDERS=amap
WEATHER_PROVIDERS=qweather,amap
```

重启 API 后生效。省略顺序时，天气优先使用和风天气，其次使用高德。其他能力使用高德。仅启用已配置凭证的供应商。显式设为空字符串可禁用单项能力。显式指定未配置或不支持该能力的供应商时启动报错。没有任何凭证时仍可使用聚餐功能。环境服务不可用返回 503 environment_unavailable，日期超出可用预报范围返回 404 forecast_unavailable。
