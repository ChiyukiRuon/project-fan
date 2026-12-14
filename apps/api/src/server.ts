import { parseArgs } from 'node:util'
import { connect } from './db.ts'
import { connectDevelopment } from './dev-db.ts'
import { buildApp } from './app.ts'
import { configureRauthy } from './modules/auth/rauthy.ts'
import { registerMapSdk } from './modules/environment/amap-js.ts'
import { configureEnvironment } from './modules/environment/config.ts'
const { values } = parseArgs({
    options: { host: { type: 'string', default: '127.0.0.1' }, dev: { type: 'boolean' } },
})
const db = values.dev ? connectDevelopment() : connect()
const providers = [configureRauthy(process.env)].filter((provider) => provider !== undefined)
const app = buildApp(db, undefined, configureEnvironment(process.env), providers)
registerMapSdk(app, process.env)
app.addHook('onClose', () => db.close())
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void app.close())
console.log(await app.listen({ host: values.host, port: Number(process.env.PORT ?? 3000) }))
