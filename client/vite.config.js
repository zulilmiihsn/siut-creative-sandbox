import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const noopSocket = fileURLToPath(new URL('./src/utils/noopSocket.js', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const isCloudflare = mode === 'cloudflare'
  const useHttps = env.HTTPS === 'true' || env.HTTPS === '1'

  let https = false
  if (useHttps) {
    try {
      const keyPath = env.SSL_KEY_PATH
      const certPath = env.SSL_CERT_PATH
      if (keyPath && certPath && fs.existsSync(keyPath) && fs.existsSync(certPath)) {
        https = {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath)
        }
      } else {
        https = true
      }
    } catch {
      https = true
    }
  }

  return {
    plugins: [react()],
    resolve: isCloudflare
      ? { alias: { 'socket.io-client': noopSocket } }
      : undefined,
    server: {
      port: 5173,
      open: true,
      https
    },
    build: {
      target: 'es2020',
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: isCloudflare
              ? ['react', 'react-dom', 'react-router-dom']
              : ['react', 'react-dom', 'react-router-dom', 'socket.io-client']
          }
        }
      },
      chunkSizeWarningLimit: 2000,
      minify: 'terser',
      terserOptions: {
        compress: {
          drop_console: true,
          drop_debugger: true
        }
      }
    }
  }
})
