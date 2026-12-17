const path = require('node:path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const { createHarmonyMetroConfig } = require('@react-native-oh/react-native-harmony/metro.config')
const { withUniwindConfig } = require('uniwind/metro')
const writeAbout = require('../scripts/about.cjs')

writeAbout(true)
const harmony = createHarmonyMetroConfig({
    reactNativeHarmonyPackageName: '@react-native-oh/react-native-harmony',
})
const config = mergeConfig(getDefaultConfig(__dirname), harmony, {
    watchFolders: [path.resolve(__dirname, '../../..')],
    maxWorkers: 4,
    resolver: {
        blockList: [/\/\.cxx\//, /\/oh_modules\//, /\/harmony\/entry\/build\//],
        nodeModulesPaths: [
            path.join(__dirname, 'node_modules'),
            path.resolve(__dirname, '../node_modules'),
        ],
        resolveRequest(context, name, platform) {
            if (name === 'react' || name.startsWith('react/')) {
                return { type: 'sourceFile', filePath: require.resolve(name) }
            }
            return harmony.resolver.resolveRequest(context, name, platform)
        },
    },
})
module.exports = withUniwindConfig(config, { cssEntryFile: '../global.css' })
