import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { hvigor } from '@ohos/hvigor'
import { appTasks, type OhosAppContext, OhosPluginId } from '@ohos/hvigor-ohos-plugin'

hvigor.getRootNode().afterNodeEvaluate((node) => {
    const context: OhosAppContext = node.getContext(OhosPluginId.OHOS_APP_PLUGIN)
    const file = join(context.getProjectPath(), '../version.xcconfig')
    const version = parseEnv(readFileSync(file, 'utf8'))
    const config = context.getAppJsonOpt()
    config.app.versionName = version.MARKETING_VERSION
    config.app.versionCode = Number(version.CURRENT_PROJECT_VERSION)
    context.setAppJsonOpt(config)
})

export default { system: appTasks, plugins: [] }
