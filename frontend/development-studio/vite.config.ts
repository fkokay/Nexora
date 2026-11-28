import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.NEXORA_API_PROXY_TARGET || 'http://localhost:5080'
  const studioTarget = env.NEXORA_STUDIO_PROXY_TARGET || 'http://localhost:5081'

  return {
    plugins: [react()],
    test: { include: ['src/**/*.{test,spec}.{ts,tsx}'], maxWorkers: 4 },
    server: {
      host: '0.0.0.0',
      port: 5175,
      proxy: {
        '/api': { target: apiTarget, changeOrigin: true },
        '/health': { target: apiTarget, changeOrigin: true },
        '/studio': { target: studioTarget, changeOrigin: true },
      },
    },
    preview: { host: '0.0.0.0', port: 4174 },
    // Monaco için elle parça grubu tanımlanmaz: WorkspaceCodeEditor onu dinamik
    // import ile yükler, varsayılan bölme ilk yüklemenin dışında tutar. Eski
    // `maxSize` grubu Monaco'yu döngüsel parçalara bölüp üretimde
    // "c is not a constructor" hatasıyla çalışmaz hale getiriyordu ve
    // önyükleme yardımcısını bu gruba koyduğu için index.html'e sızıyordu.
  }
})
