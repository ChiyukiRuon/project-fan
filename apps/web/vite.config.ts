import { defineConfig, loadEnv } from 'vite'
import type { PreviewServer, ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '../../', ['PORT', 'AMAP_JS_'])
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
        ],
    }
})
