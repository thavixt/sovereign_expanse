import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import mkcert from 'vite-plugin-mkcert'
import { VitePWA } from 'vite-plugin-pwa'

/** Output of a git command, or null where git or the repository isn't available. */
function git(args: string): string | null {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return null
  }
}

/**
 * The version shown on the start screen: "<commit date> · <short hash>", e.g.
 * "2026.12.03 · 8568976". Both come from the commit itself, so they are the same wherever it
 * is built, even in a shallow clone (Vercel fetches only the last 10 commits, so a commit
 * count would be wrong there). The date is in the commit's own time zone, not the machine's.
 * "-dev" marks the dev server, and local builds with uncommitted changes; CI builds (Vercel
 * sets CI and VERCEL) are clean checkouts of a commit, whatever their install step leaves in
 * the working tree. Without git: "dev".
 */
function appVersion(command: 'build' | 'serve'): string {
  const date = git('log -1 --format=%cd --date=format:%y%m%d')
  const hash = git('rev-parse --short=4 HEAD')
  if (!date || !hash) return 'dev'
  const ci = Boolean(process.env.CI || process.env.VERCEL)
  const dirty = command === 'serve' || (!ci && Boolean(git('status --porcelain')))
  return `${date}-${hash}${dirty ? '-dev' : ''}`
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion(command)),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    // Local HTTPS for `npm run dev` / `npm run preview` (not used by `npm run build`).
    // First run downloads mkcert and installs its local CA into your trust store.
    // Skipped under vitest, which also loads this config in serve mode (e.g. in CI).
    process.env.VITEST ? null : mkcert(),
    VitePWA({
      // New versions install in the background and apply on the next load.
      registerType: 'autoUpdate',
      // Icons (favicon, apple-touch, 192/512, maskable) are generated from this image
      // at build time, added to the manifest, and linked in index.html.
      pwaAssets: {
        image: 'public/icon.svg',
        preset: 'minimal-2023',
      },
      manifest: {
        name: 'Sovereign Expanse',
        short_name: 'Sovereign',
        description: 'A real-time-with-pause space strategy game.',
        lang: 'en',
        display: 'fullscreen',
        orientation: "landscape",
        start_url: '/',
        theme_color: '#020617', // slate-950, matches the page background
        background_color: '#020617',
      },
      workbox: {
        // Precache everything so the installed app works fully offline.
        // (No `webmanifest` here: the plugin adds the manifest itself, and a duplicate
        // entry makes Workbox's precache fail silently.)
        globPatterns: ['**/*.{js,css,html,png,ico,svg}'],
        // PixiJS makes the vendor file larger than Workbox's 2 MiB default.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  build: {
    // PixiJS alone is ~600 kB minified; the vendor file is expected to be large.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        // Two files for the app itself: "vendor" (React, PixiJS, i18next, …) and "app"
        // (our code). Libraries change rarely, so after an update browsers and the
        // service worker usually only fetch the smaller app file again.
        entryFileNames: 'assets/app-[hash].js',
        codeSplitting: {
          groups: [{ name: 'vendor', test: /[\\/]node_modules[\\/]/ }],
        },
      },
    },
  },
  server: {
    port: 8345,
    host: true,
    open: true,
  },
}))
