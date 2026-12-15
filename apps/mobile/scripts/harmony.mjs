import { execFileSync } from 'node:child_process'
import { join, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'

const home = process.env.DEVECO_HOME || '/Applications/DevEco-Studio.app/Contents'
const tools = join(home, 'tools')
const cwd = fileURLToPath(new URL('../harmony/', import.meta.url))
const env = {
    ...process.env,
    DEVECO_SDK_HOME: process.env.DEVECO_SDK_HOME || join(home, 'sdk'),
    PATH: [join(tools, 'node/bin'), process.env.PATH].join(delimiter),
}

function run(tool, file, args) {
    execFileSync(join(tools, tool, 'bin', file), args, { cwd, env, stdio: 'inherit' })
}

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
    const target = process.env.FAN_HARMONY_EMULATOR || '127.0.0.1:5557'
    const device = (...args) => {
        const output = execFileSync(hdc, ['-t', target, ...args], { cwd, env, encoding: 'utf8' })
        if (/\[Fail\]|install failed|start ability failed/i.test(output)) throw new Error(output)
        return output
    }
    const mapped = device('fport', 'ls')
        .split('\n')
        .some(
            (line) =>
                line.trim().split(/\s+/).join(' ') === target + ' tcp:5173 tcp:5173 [Reverse]',
        )
    if (!mapped) device('rport', 'tcp:5173', 'tcp:5173')
    device('install', '-r', 'entry/build/default/outputs/default/entry-default-unsigned.hap')
    console.log(device('shell', 'aa', 'start', '-b', 'top.chiyukiruon.fan', '-a', 'EntryAbility'))
}
