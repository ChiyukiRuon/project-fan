import { defineConfig, loadEnv } from 'vite'
import type { PreviewServer, ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '../../', [
        'PORT',
        'RAUTHY_ISSUER',
        'AMAP_KEY',
        'AMAP_JS_',
        'QWEATHER_',
        'WEATHER_PROVIDERS',
        'ROUTE_PROVIDERS',
    ])
    async function installMapProxy(server: ViteDevServer | PreviewServer) {
        const path = pathToFileURL(resolve('../api/src/modules/environment/amap-js.ts')).href
        const module: typeof import('../api/src/modules/environment/amap-js.ts') = await import(
            path
        )
        const proxy = await module.createMapProxy(env)
        server.middlewares.use((req, res, next) => {
            if (req.url?.startsWith('/_AMapService/')) proxy.routing(req, res)
            else next()
        })
        server.httpServer?.once('close', () => void proxy.close())
    }
    return {
        define: { 'import.meta.env.FAN_RAUTHY': JSON.stringify(Boolean(env.RAUTHY_ISSUER)) },
        server: {
            host: '0.0.0.0',
            port: 5173,
            strictPort: true,
            proxy: { '/v1': 'http://127.0.0.1:' + (env.PORT || 3000) },
        },
        plugins: [
            react(),
            tailwind(),
            {
                name: 'fan-map-proxy',
                configureServer: installMapProxy,
                configurePreviewServer: installMapProxy,
            },
            {
                name: 'fan-demo',
                configureServer(server) {
                    if (env.RAUTHY_ISSUER) return
                    type Demo = typeof import('../api/src/demo.ts')
                    let instance: ReturnType<Demo['startDemo']> | undefined
                    const path = pathToFileURL(resolve('../api/src/demo.ts')).href
                    async function loadDemo() {
                        const module: Demo = await import(path)
                        return module.startDemo(env)
                    }
                    server.middlewares.use('/demo', async (req, res, next) => {
                        try {
                            instance ??= loadDemo()
                            const app = await instance
                            app.routing(req, res)
                        } catch (error) {
                            next(error)
                        }
                    })
                    server.httpServer?.once(
                        'close',
                        () => void instance?.then((app) => app.close()),
                    )
                },
            },
        ],
    }
})
