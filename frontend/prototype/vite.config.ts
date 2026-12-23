import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Puts the script and styles into the page, so that the drafts are one file. */
const oneFile = (): Plugin => ({
  name: 'one-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html']
    if (page?.type !== 'asset') return
    let html = String(page.source)
    for (const [name, file] of Object.entries(bundle)) {
      if (file.type === 'chunk') {
        const code = file.code.replaceAll('</script', '<\\/script')
        html = html.replace(/<script type="module"[^>]*src=[^>]*><\/script>/, '')
        html = html.replace('</body>', () => `<script type="module">${code}</script></body>`)
        delete bundle[name]
      } else if (name.endsWith('.css')) {
        html = html.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${String(file.source)}</style>`)
        delete bundle[name]
      }
    }
    page.source = html
  },
})

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react(), tailwindcss(), oneFile()],
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  build: { assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, outDir: 'dist', emptyOutDir: true },
})
