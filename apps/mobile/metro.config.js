const path = require('node:path')
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config')
const { withUniwindConfig } = require('uniwind/metro')
const writeAbout = require('./scripts/about.cjs')

writeAbout()
const config = mergeConfig(getDefaultConfig(__dirname), {
    watchFolders: [path.resolve(__dirname, '../..')],
    resolver: {
        nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
        resolveRequest(context, name, platform) {
            // Shared hooks and the native renderer must use the same React instance.
            if (name === 'react' || name.startsWith('react/')) {
                return { type: 'sourceFile', filePath: require.resolve(name) }
            }
            return context.resolveRequest(context, name, platform)
        },
    },
})
module.exports = withUniwindConfig(config, { cssEntryFile: './global.css' })
