# 移动端推送

API 负责绑定设备和记录饭局事件，独立进程负责投递。[三端客户端](mobile.md#饭局通知与集合动态)已实现通知授权、设备注册和点击跳转。当前接入 APNs、FCM HTTP v1 和 HarmonyOS 5+ Push Kit，国内 Android 厂商通道及鸿蒙实况窗尚未接入。

## 部署与迁移

升级较早的开发库前，先备份并对照 [当前表结构](../apps/api/schema.sql) 检查会话和邀请数据。分类迁移会在用户表增加四个布尔字段。缺少 `browser_sessions.created_at`、`last_seen_at` 时，登录后换取访问令牌会失败。补齐两列并用迁移时间初始化旧记录，保留原到期时间。若邀请标记仍在 `plan_members`，需补齐 `owner_plan_id` 和发起人约束，把原有 `link_tag`、`qr_tag` 按渠道复制到 `plan_invite_tags`，核对数量并验证旧链接。

1. 新库沿用 `pnpm db:init`。旧库先备份，确认已执行 [001](../apps/api/migrations/001-plan-travel-times.sql)，再由数据库维护账号执行一次 [002-push.sql](../apps/api/migrations/002-push.sql)。脚本保留现有通知。如果旧版占位表已有设备，事务会中止。先备份核对来源，安排客户端重新注册，再清理旧绑定并重跑。已完成 002 的数据库只需执行一次 [003-notification-settings.sql](../apps/api/migrations/003-notification-settings.sql)。先停止所有旧 worker，升级数据库，再更新 API 和全部 worker，最后发布客户端。已有账号的总开关和三个分类均默认开启，保留原来的设备绑定和接收范围。
2. 参考 [.env.example](../.env.example)。以 `openssl rand -hex 32` 生成 `PUSH_SECRET`，同一环境的 API 和 worker 保持一致，不同环境分开。端点用 AES-256-GCM 加密，另用独立派生密钥计算 HMAC-SHA256 去重。直接换密钥会使原端点无法解密，换密钥前需安排重新加密或重新注册。未配置时注册设备返回 503，其他饭局功能仍可用。
3. 仅给 worker 提供所需的平台凭证，至少配置一个渠道。本地开发时将凭证放在仓库根目录的 `credentials/` 下，按 [.env.example](../.env.example) 填写相对于仓库根目录的路径。部署时建议使用仓库外的绝对路径。禁止提交密钥和服务账号文件。
4. 在根目录运行 `pnpm push:worker`，连接 `DATABASE_URL`。FCM 鉴权和推送请求会读取进程环境中的 `HTTPS_PROXY` 和 `NO_PROXY`，未配置代理时直连。本机开发先启动 `pnpm dev`，再另开终端运行 `pnpm push:worker --dev`，仅使用 `fan_dev.fixture`。重建开发库前先停止 worker。开发模式仍会向已配置的平台发送请求，使用独立测试凭证和测试设备。
5. 回退时先停止 worker，再回退 API。保留用户表中的通知设置和原有数据。旧 worker 不会检查用户已关闭的分类，请暂停普通通知投递，直到恢复支持分类的 worker。需要完全恢复旧结构时使用迁移前备份，并单独核对迁移后新增的数据。

| 渠道 | worker 配置 |
| --- | --- |
| APNs | `APNS_KEY_FILE` 指向 .p8，设置 `APNS_KEY_ID`、`APNS_TEAM_ID`。默认包名为 `top.chiyukiruon.fan`。`APNS_ENVIRONMENT` 显式填写 `sandbox` 或 `production`，分别处理 `apns-sandbox` 或 `apns`。如需同时投递两个环境，各起一个对应进程。 |
| FCM | `FCM_SERVICE_ACCOUNT_FILE` 指向具有发送权限的 Google 服务账号 JSON。使用 [FCM 注册后的 FID](https://firebase.google.com/docs/cloud-messaging/migrate/tokens-to-fids)。 |
| HarmonyOS | `HUAWEI_SERVICE_ACCOUNT_FILE` 指向推送服务 API 的[服务账号密钥](https://developer.huawei.com/consumer/cn/doc/harmonyos-Guides/push-jwt-token/)，需包含 `key_id`、`sub_account` 和 `private_key`。客户端配置 `agconnect-services.json` 不能用于签名。缺少 `project_id` 时填写 `HUAWEI_PROJECT_ID`，两处同时指定时必须一致。默认发送测试消息，正式发送显式设置 `HUAWEI_TEST_MESSAGE=false`。按下表分别配置各场景的已获批分类。 |

## 账号通知设置

同一账号的所有设备共用四个开关。接口使用当前用户的 Bearer 令牌，不需要先注册设备。每次只更新指定字段，不同设备对不同分类的修改可以合并。多端修改同一字段时，以数据库最后一次成功写入为准。

| 接口 | 行为 |
| --- | --- |
| GET /v1/me/notification-settings | 获取当前账号设置，默认返回 `{"enabled":true,"invitations":true,"changes":true,"reminders":true}` |
| PUT /v1/me/notification-settings/:key | 提交 `{"enabled":false}` 或 `{"enabled":true}`，成功返回 204。key 为总开关 `enabled` 或下表中的分类名 |

| 分类 | 事件 | 华为 worker 环境变量 |
| --- | --- | --- |
| `invitations` 好友聚餐邀请 | `invite` | `HUAWEI_INVITATIONS_CATEGORY` |
| `changes` 饭局安排变更 | `confirmed`、`changed`、`cancelled` | `HUAWEI_CHANGES_CATEGORY` |
| `reminders` 集合与用餐提醒 | `reminder` | `HUAWEI_REMINDERS_CATEGORY` |

升级时移除旧的 `HUAWEI_CATEGORY`。各场景仅在[华为审批](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/push-apply-right/)通过后填写对应的 `SUBSCRIPTION` 或 `WORK`，其余留空，留空时请求省略分类字段。更新配置后重启 worker。

总开关和对应分类都开启时才分配普通通知。每次实际投递前再次检查，已关闭的任务标记为 `skipped`，重新开启不会补发已跳过的任务。通知偏好独立于设备注册、令牌刷新和集合动态。

## 设备接口

以下设备接口均使用当前用户的 Bearer 令牌。客户端生成随机 UUID 作为 `installationId`，保存在安装实例中。令牌轮换、重新登录或切换账号时用同一安装 ID 重新提交完整配置。

| 方法与路径 | 输入与返回 |
| --- | --- |
| `PUT /v1/me/devices` | 提交 `installationId`、`provider`、`endpoint`，苹果可同时提交 `startToken`。返回 200 和 `{"id":"设备 UUID","plans":["已订阅的饭局 UUID"]}`。 |
| `DELETE /v1/me/devices/:id` | 幂等解绑自己的设备，同时移除活动和投递记录，返回 204。 |
| `PUT /v1/me/devices/:id/activities/:planId` | 为本人设备订阅或更新活动，返回 204。要求已参加、已确认、用餐时间未到。 |
| `DELETE /v1/me/devices/:id/activities/:planId` | 取消预约或停止向本机推送此活动，返回 204。客户端负责同时结束本地展示。 |

- `apns` 和 `apns-sandbox` 的 `endpoint` 为普通通知 Device Token。苹果令牌均用十六进制字符串。可选的 `startToken` 为 ActivityKit Push-to-Start Token，省略会清除远程启动能力及尚未启动的预约。
- `fcm` 的 `endpoint` 为通过注册回调取得的 22 字符 FID。`huawei` 填写 Push Token。
- 同一渠道和安装 ID 在同一账号下重复注册保持设备 ID。换账号或端点转移时移除旧绑定，保存最新返回的 ID。注销设备前先解绑。浏览器或移动登录会话删除时自动解绑，单独撤销短期 Bearer 不会删除长期会话。
- 设备不存在或不属于本人时订阅返回 404。场景不支持或令牌类型不匹配返回 400。饭局已结束或不可用时返回 409，客户端应结束本地展示。

## 通知与实时活动

邀请立即入队。已确认的饭局按未来集合时间或用餐时间提前一小时提醒，剩余不足一小时立即提醒。已接受的成员会在确认、调整安排或取消时收到通知，操作人除外。普通通知携带 `id`、`planId` 和 `kind`，类型依次为 `invite`、`reminder`、`confirmed`、`changed`、`cancelled`。客户端用当前会话重新拉取详情，处理已无权限的情况。

- **iOS** 用户选择预约后提交 `{"mode":"scheduled"}`。默认在集合前 15 分钟请求远程启动，集合时间已过或未设时按用餐时间计算。已进入窗口会尽快发送。收到启动推送后，或用户从本地开启时，提交 `{"mode":"active","token":"活动独立令牌"}`，后续令牌轮换也要重新提交。远程启动成功后等待客户端回传，避免重复启动。详见 [ActivityKit 推送格式](https://developer.apple.com/documentation/ActivityKit/starting-and-updating-live-activities-with-activitykit-push-notifications)。
- **Android** 用户开启跟踪时提交 `{"mode":"active"}`。FCM 发送数据消息，客户端按 `event` 的 `update` 或 `end` 更新或移除系统通知，`state` 是 JSON 字符串。
- **HarmonyOS** 仅支持普通通知。点击时系统将 `clickAction.data` 传入 `Want.parameters`。应用在冷启动和再次唤起时读取 `planId`，等待登录完成后用当前账号查询详情。

iOS 属性类型为 `MealAttributes`，静态属性包含字符串 `planId`、`subscriptionId` 和 `proof`。服务端生成的 `proof` 仅授权这一条订阅的令牌回传，不可作为用户登录令牌，也不要记录到日志。活动删除后凭证随之失效。

锁屏时系统可在登录凭证仍不可读的情况下唤醒应用。此时原生模块向 `PUT /v1/push/activities/:subscriptionId/token` 发送 `Authorization: Bearer <proof>` 和 `{"token":"十六进制活动令牌"}`，系统结束活动时发送 `{"token":null}`。该接口仅能更新或移除已有订阅。成功返回 204，签名错误返回 401，订阅不存在返回 404，饭局已结束时更新返回 409。

动态状态与 Android 共用以下结构，时间采用 Unix 秒。

```json
{
    "status": "confirmed",
    "mealAt": 1800000000,
    "meetingAt": null,
    "travelSeconds": [720, 1080],
    "version": 3
}
```

`travelSeconds` 是最近共享的最多六条预计行程时长，按更新时间倒序，不含姓名和坐标。行程更新不会增加饭局 `version`。改期、换地点、共享或撤回行程都会刷新活动。到用餐时间、完成或取消时发送结束事件，状态分别为 `ended`、`completed`、`cancelled`。客户端应在恢复前台时核对实际状态，避免离线漏收结束消息。

## 投递与排查

- 任务到期时一次性确定收件设备，之后注册的设备不会补发历史通知。未配置渠道的设备任务等待对应 worker。每个 worker 最多并发处理四条，事务内使用 `SKIP LOCKED` 和一分钟租约，网络调用在事务外执行。
- 临时失败从 30 秒开始指数退避，最多再试五次。邀请有效期 24 小时、提醒一小时、其他普通通知六小时。除取消外，最晚截至用餐时间。响应邀请、改期或结束后会跳过已失效任务。平台已接收或正在传输的消息可能仍然到达。
- `notifications.dispatched_at` 代表已完成设备分配，`sent_at` 代表至少一家平台接受了请求。逐设备查看 `push_deliveries` 的 `attempts`、`next_attempt_at` 和 `result`。平台受理不代表用户已读。活动只保留最新待发送状态，结束后清理。
- 进程在发送后、回写前中断可能导致重复投递，客户端按通知 ID 去重。活动共用一个 ID，需按事件刷新。日志只记录任务标识、渠道、处理结果及尝试次数，排查时不要记录令牌。
