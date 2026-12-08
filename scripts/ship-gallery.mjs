// Builds ship-gallery.html: a standalone page showing every ship type as the 2D battles draw it
// (src/tactical/shipShapes.ts), to look at without playing. Run with `npm run dev:ships`, then open
// the file in a browser.
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'ship-gallery.html')

const result = await build({
  root,
  configFile: false,
  logLevel: 'warn',
  build: {
    write: false,
    minify: false,
    lib: { entry: resolve(root, 'scripts/ship-gallery/main.ts'), formats: ['iife'], name: 'ShipGallery' },
  },
})
const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output)
const chunk = outputs.find((o) => o.type === 'chunk')
if (!chunk) throw new Error('The gallery bundle produced no code.')

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sovereign Expanse – ships</title>
<style>
  body { margin: 0; padding: 24px; background: #0f172a; color: #e2e8f0; font: 14px system-ui, sans-serif; }
  h1 { margin: 0 0 12px; font-size: 22px; }
  h2 { font-size: 16px; color: #94a3b8; margin: 28px 0 10px; }
  h3 { margin: 8px 0 4px; font-size: 15px; }
  p { margin: 2px 0; color: #94a3b8; font-size: 12px; }
  #controls { display: flex; gap: 8px; align-items: center; position: sticky; top: 0; padding: 8px 0; background: #0f172a; z-index: 1; }
  #controls button { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #1e293b; cursor: pointer; }
  #controls label { margin-left: 16px; display: flex; gap: 8px; align-items: center; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
  .card { background: #1e293b; border-radius: 8px; padding: 10px; }
  canvas { display: block; border-radius: 6px; max-width: 100%; }
</style>
</head>
<body>
<h1>Ships in 2D battles</h1>
<div id="controls"></div>
<div id="gallery"></div>
<script>
${chunk.code}
</script>
</body>
</html>
`
writeFileSync(out, html)
console.log(`Wrote ${out}`)
