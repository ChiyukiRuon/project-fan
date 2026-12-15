import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const env = fileURLToPath(new URL('../../../.env', import.meta.url))
if (existsSync(env)) process.loadEnvFile(env)
const platform = process.argv[2]
if (platform !== 'android' && platform !== 'ios') throw new Error('未知地图平台')
const key = process.env[platform === 'ios' ? 'AMAP_IOS_KEY' : 'AMAP_ANDROID_KEY']?.trim() ?? ''
if (key && !/^[a-z0-9]+$/i.test(key)) throw new Error('高德地图 Key 格式错误')
process.stdout.write(key)
