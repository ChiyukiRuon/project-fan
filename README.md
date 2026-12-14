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
| apps/mobile | React Native 工作区占位，目标为 iOS、Android 和鸿蒙 |

[Rauthy 登录配置](docs/web.md#rauthy-登录) · [后端与数据库设计](docs/architecture.md) · [接口和联调示例](docs/api.md) · [数据库结构](apps/api/schema.sql)

## 本地开发

使用 Node.js 24 和 pnpm 9.9.0。在根目录执行 `pnpm install --frozen-lockfile` 和 `pnpm web`，打开 http://127.0.0.1:5173 。未配置 Rauthy 时，开发服务器默认以演示账号进入，使用独立的内存数据库，重启后重置。无需 Docker 即可体验创建、邀请和地点投票。详见 [Web 开发与跨端复用](docs/web.md)。

使用 Rauthy 或联调后端时，在仓库根目录的 PowerShell 运行以下命令。已有本机 PostgreSQL 时，在 `.env` 设置 `DATABASE_URL` 并跳过 Docker 步骤。已有 `.env` 时保留自己的配置。

```powershell
pnpm install --frozen-lockfile
pnpm check
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --wait db
pnpm dev
```

**每次运行 `pnpm dev` 都会重建本机测试库 `fan_dev` 的 `fixture` schema**，清除上次的测试修改和登录会话。首次运行需要建库权限。代码热重载保留本次数据。另开终端运行 `pnpm web`，重新使用 Rauthy 登录即可查看[杭州示例饭局](docs/web.md#开发测试库)。

API 默认监听 `0.0.0.0:3000`，可访问 http://127.0.0.1:3000/health 检查进程。需要 Bearer 令牌时，在 API 启动后运行 `pnpm seed`。它在测试库新建开发账号，令牌在一天后或下次重置时失效。示例密码和令牌仅供本地使用。

地图和天气凭证均可选。参见[环境服务配置与接口](docs/api.md#环境服务)和[适配器扩展说明](docs/architecture.md#环境服务扩展)。

## 验证

`pnpm check` 依次执行类型检查和集成测试，默认使用内存中的 PGlite，无需外部服务。用真实 PostgreSQL 测试时，请在当前终端设置独立测试库的连接串。测试账号需要创建 schema 的权限，测试结束会删除本次生成的随机 schema。

```powershell
$env:TEST_DATABASE_URL = 'postgresql://fan:fan@127.0.0.1:5432/fan'
pnpm test
Remove-Item Env:TEST_DATABASE_URL
```

`pnpm format` 格式化 TypeScript。`pnpm db:init` 仅用于空库，直接执行 apps/api/schema.sql。
