import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Too large to keep on the device for what needs a connection anyway: scanning barcodes, and previews of links. */
const notOffline = /barcodes|zxing|share\.png|robots\.txt|sw\.js/

/** Writes the service worker with the list of files that the app needs to start without a connection. */
function serviceWorker(): Plugin {
  let directory = ''
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved: (config) => {
      directory = join(config.root, config.build.outDir)
    },
    closeBundle: () => {
      const files = readdirSync(directory, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && !notOffline.test(entry.name))
        .map((entry) => join(entry.parentPath, entry.name))
        .sort()
      const source = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
      const version = createHash('sha256').update(source)
      for (const file of files) version.update(readFileSync(file))
      const paths = files.map((file) => file.slice(directory.length).replace('/index.html', '/'))
      writeFileSync(
        join(directory, 'sw.js'),
        source.replace('__VERSION__', version.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(paths)),
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    proxy: { '/api': 'http://localhost:8080' },
  },
})
