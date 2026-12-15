import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('../ios/', import.meta.url))
const read = (file, ...args) => execFileSync(file, args, { encoding: 'utf8', cwd }).trim()
const run = (file, ...args) => execFileSync(file, args, { cwd, stdio: 'inherit' })
const { devices } = JSON.parse(read('xcrun', 'simctl', 'list', 'devices', 'available', '--json'))
const phones = Object.entries(devices)
    .filter(([runtime]) => Number(runtime.match(/\.iOS-(\d+)/)?.[1]) >= 26)
    .reverse()
    .flatMap(([, list]) => list.filter((device) => device.name.startsWith('iPhone')))
const requested = process.env.FAN_IOS_SIMULATOR
const phone = requested
    ? phones.find(({ name, udid }) => requested === name || requested === udid)
    : (phones.find(({ state }) => state === 'Booted') ?? phones[0])
if (!phone)
    throw new Error(
        '请在 Xcode 中安装 iOS 26 或更新版本的 iPhone 模拟器，并检查 FAN_IOS_SIMULATOR。',
    )

const id = phone.udid
run('xcrun', 'simctl', 'bootstatus', id, '-b')
const simulator = join(read('xcode-select', '-p'), 'Applications/Simulator.app')
if (existsSync(simulator)) run('open', simulator, '--args', '-CurrentDeviceUDID', id)
else run('open', 'devices://device/open?id=' + id)

run(
    'xcodebuild',
    '-quiet',
    '-workspace',
    'Fan.xcworkspace',
    '-scheme',
    'Fan',
    '-configuration',
    'Debug',
    '-destination',
    'id=' + id,
    '-derivedDataPath',
    'build/DerivedData',
    'build',
)
run(
    'xcrun',
    'simctl',
    'install',
    id,
    'build/DerivedData/Build/Products/Debug-iphonesimulator/Fan.app',
)
run('xcrun', 'simctl', 'launch', id, 'top.chiyukiruon.fan')
