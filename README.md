# Project FAN · 饭计划

统一管理聚餐的发起、协商、确认、提醒和归档。提供响应式 Web 客户端、后端原型、跨端共享包和集成测试。

| 工作区 | 职责 |
| --- | --- |
| apps/api | Node.js 24、TypeScript、Fastify、Zod、PostgreSQL |
| packages/contracts | 共享计划类型和状态流转规则 |
| packages/client | 带类型的 HTTP 请求客户端 |
| packages/core | 饭局分组、权限判断等纯函数 |
| packages/hooks | React 与 React Native 共用的数据加载、计划操作和地点搜索 Hook |
| packages/design-tokens | 跨端颜色、间距、字号和圆角 |
| apps/web | React、TypeScript、HeroUI、Vite，适配桌面和手机浏览器 |
| apps/mobile | [移动端开发与模拟器](docs/mobile.md)，iOS 26+、Android 和鸿蒙共享 React Native 与 HeroUI Native 界面，鸿蒙使用 RNOH |

[Rauthy 登录配置](docs/web.md#rauthy-登录) · [后端与数据库设计](docs/architecture.md) · [接口和联调示例](docs/api.md) · [MCP 客户端接入](docs/api.md#mcp-工具服务) · [数据库结构](apps/api/schema.sql)

## 本地开发

使用 Node.js 24 和 pnpm 9.9.0。先按 [Rauthy 登录配置](docs/web.md#rauthy-登录) 准备登录服务，再在仓库根目录的 PowerShell 运行以下命令。已有本机 PostgreSQL 时，在 `.env` 设置 `DATABASE_URL` 并跳过 Docker 步骤。已有 `.env` 时保留自己的配置。

```powershell
pnpm install --frozen-lockfile
pnpm check
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait db
pnpm dev
```

**每次运行 `pnpm dev` 都会重建本机测试库 `fan_dev` 的 `fixture` schema**，清除上次的测试修改和短期令牌，保留同一签发方尚未过期的浏览器登录会话。首次运行需要建库权限。代码热重载保留本次数据。另开终端运行 `pnpm web`，在配置的 Web 地址登录。[示例饭局](docs/web.md#开发测试库) 会分配给从原库复制的账号。

API 默认监听 `0.0.0.0:3000`，可访问 http://127.0.0.1:3000/health 检查进程。登录成功后，Web 自动获取饭计划签发的短期 Bearer 令牌，详见[登录与会话](docs/api.md#登录与会话)。

本地使用[和风天气](docs/api.md#环境服务)或[移动端推送](docs/push.md)时，将私钥和服务账号文件统一放在仓库根目录的 `credentials/` 下（按需创建，Git 已忽略）。已有凭证从根目录移入后，按 [.env.example](.env.example) 更新 `.env` 中对应的文件路径，并重启相关的 API 或推送 worker。

图片上传请参见[头像配置](docs/api.md#头像上传与访问)和[饭局照片配置与迁移](docs/api.md#饭局照片)。地图和天气凭证均可选。参见[环境服务配置与接口](docs/api.md#环境服务)和[适配器扩展说明](docs/architecture.md#环境服务扩展)。

## 验证

`pnpm check` 依次执行类型检查和集成测试，默认使用内存中的 PGlite，无需外部服务。用真实 PostgreSQL 测试时，请在当前终端设置独立测试库的连接串。测试账号需要创建 schema 的权限，测试结束会删除本次生成的随机 schema。

```powershell
$env:TEST_DATABASE_URL = 'postgresql://fan:fan@127.0.0.1:5432/fan'
pnpm test
Remove-Item Env:TEST_DATABASE_URL
```

`pnpm format` 格式化 TypeScript。`pnpm db:init` 仅用于空库，直接执行 apps/api/schema.sql。
