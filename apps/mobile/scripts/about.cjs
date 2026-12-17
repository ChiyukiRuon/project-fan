const { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { parseEnv } = require('node:util')

const mobile = resolve(__dirname, '..')
const harmony = join(mobile, 'harmony')

function packageLicense(root, name) {
    const directory = join(root, 'node_modules', name)
    const { version } = require(join(directory, 'package.json'))
    const files = readdirSync(directory).filter((file) => /^(license|notice)\b/i.test(file))
    const text = files
        .map((file) => readFileSync(join(directory, file), 'utf8').trim())
        .join('\n\n')
    if (!text) throw Error(`找不到 ${name} 的许可文件`)
    return { name, version, text }
}

// Metro 按平台解析 about.json 和 about.harmony.json，应用内可离线阅读许可原文。
module.exports = function writeAbout(isHarmony = false) {
    const config = parseEnv(readFileSync(join(mobile, 'version.xcconfig'), 'utf8'))
    if (
        !/^\d+\.\d+\.\d+$/.test(config.MARKETING_VERSION) ||
        !/^[1-9]\d*$/.test(config.CURRENT_PROJECT_VERSION)
    )
        throw Error('version.xcconfig 中的应用版本或构建号无效')
    const dependencies = new Map()
    for (const root of isHarmony ? [mobile, harmony] : [mobile]) {
        for (const name of Object.keys(require(join(root, 'package.json')).dependencies)) {
            if (!name.startsWith('@fan/')) dependencies.set(name, root)
        }
    }
    if (isHarmony) {
        dependencies.delete('react-native-keychain')
        dependencies.delete('@react-native-community/datetimepicker')
    }
    const licenses = Array.from(dependencies, ([name, root]) => packageLicense(root, name))
    const about = {
        version: config.MARKETING_VERSION,
        build: Number(config.CURRENT_PROJECT_VERSION),
        licenses: licenses.sort((a, b) => a.name.localeCompare(b.name, 'en')),
    }
    const output = join(mobile, 'build')
    mkdirSync(output, { recursive: true })
    const file = join(output, isHarmony ? 'about.harmony.json' : 'about.json')
    const json = JSON.stringify(about)
    if (!existsSync(file) || readFileSync(file, 'utf8') !== json) writeFileSync(file, json)
}
