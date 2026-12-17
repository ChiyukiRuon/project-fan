import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'

const home = process.env.DEVECO_HOME || '/Applications/DevEco-Studio.app/Contents'
const cli = process.env.DEVECO_CLI_HOME
const tools = join(home, 'tools')
const nodeBin = cli ? join(cli, 'tool/node/bin') : join(tools, 'node/bin')
const cwd = fileURLToPath(new URL('../harmony/', import.meta.url))
const env = {
    ...process.env,
    DEVECO_SDK_HOME: process.env.DEVECO_SDK_HOME || join(cli || home, 'sdk'),
    PATH: [nodeBin, process.env.PATH].join(delimiter),
}

function run(tool, file, args) {
    const bin = cli ? join(cli, 'bin') : join(tools, tool, 'bin')
    execFileSync(join(bin, file), args, { cwd, env, stdio: 'inherit' })
}

function reactNative(...args) {
    execFileSync(process.execPath, ['../node_modules/react-native/cli.js', ...args], {
        cwd,
        stdio: 'inherit',
    })
}

const resources = 'entry/src/main/resources/rawfile'
const key = execFileSync(process.execPath, ['../scripts/map-key.mjs', 'harmony'], { cwd })
mkdirSync(join(cwd, resources), { recursive: true })
writeFileSync(join(cwd, resources, 'FanMapKey.txt'), key)
reactNative(
    'codegen-harmony',
    '--cpp-output-path',
    'entry/src/main/cpp/generated',
    '--ets-output-path',
    'entry/src/main/ets/generated',
)
reactNative(
    'bundle-harmony',
    '--dev',
    'false',
    '--bundle-output',
    resources + '/bundle.harmony.js',
    '--assets-dest',
    resources + '/assets',
)
run('ohpm', 'ohpm', ['install'])
run('hvigor', 'hvigorw', [
    'assembleHap',
    '--mode',
    'module',
    '-p',
    'module=entry@default',
    '--no-daemon',
])

if (process.argv.includes('--run')) {
    const hdc = join(env.DEVECO_SDK_HOME, 'default/openharmony/toolchains/hdc')
    const targets = execFileSync(hdc, ['list', 'targets'], { cwd, env, encoding: 'utf8' })
        .split(/\s+/)
        .filter((id) => id && id !== '[Empty]')
    const target = process.env.FAN_HARMONY_EMULATOR || (targets.length === 1 && targets[0])
    if (!target) throw new Error('请启动一台鸿蒙模拟器，或用 FAN_HARMONY_EMULATOR 指定目标设备')
    const device = (...args) => {
        const output = execFileSync(hdc, ['-t', target, ...args], { cwd, env, encoding: 'utf8' })
        if (/\[Fail\]|install failed|start ability failed/i.test(output)) throw new Error(output)
        return output
    }
    device('install', '-r', 'entry/build/default/outputs/default/entry-default-unsigned.hap')
    console.log(device('shell', 'aa', 'start', '-b', 'top.chiyukiruon.fan', '-a', 'EntryAbility'))
}
