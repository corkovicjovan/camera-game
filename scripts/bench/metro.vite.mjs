import { defineConfig } from 'vite'

// Second entry built after the PWA, so neither the menu's module graph nor the precache
// includes the experiment. Reuse the normal build's public art and hashed sprite URLs.
export default defineConfig({
  build: {
    emptyOutDir: false,
    copyPublicDir: false,
    license: { fileName: 'licenses/pixi/NOTICE.md' },
    assetsInlineLimit: file => file.endsWith('.webp') ? false : undefined,
    rollupOptions: {
      input: 'metro.html',
      output: {
        // As for the TF.js runtime, separate the vendor code from the app's size-budgeted JS.
        onlyExplicitManualChunks: true,
        manualChunks: id => id.includes('/node_modules/') ? 'pixi' : undefined,
        chunkFileNames: chunk => chunk.name === 'pixi' ? 'pixi/[name]-[hash].js' : 'assets/[name]-[hash].js'
      }
    }
  },
  plugins: [{
    name: 'pixi-console-text',
    transform(code, id) {
      // The optional console banner contains the project homepage, not a runtime request.
      if (id.endsWith('/pixi.js/lib/utils/sayHello.mjs')) return code.replaceAll('http://www.pixijs.com/', 'PixiJS')
    }
  }]
})
