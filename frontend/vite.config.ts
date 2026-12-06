import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

function simLocalAuthPlugin(): Plugin {
  return {
    name: 'om3ga-sim-local-auth',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__sim_local_auth', (_req, res) => {
        let token = ''
        try {
          const cfgPath = join(homedir(), '.cc-g2', 'config.json')
          if (existsSync(cfgPath)) {
            const parsed = JSON.parse(readFileSync(cfgPath, 'utf8'))
            token = String(parsed?.token ?? '')
          }
        } catch {}
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ backendUrl: 'http://127.0.0.1:8787', token }))
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), simLocalAuthPlugin()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
    dedupe: ['react', 'react-dom', 'react-router', '@evenrealities/even_hub_sdk', '@jappyjan/even-better-sdk', 'upng-js'],
  },
})
