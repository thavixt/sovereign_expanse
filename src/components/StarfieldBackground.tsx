import { useEffect, useRef } from 'react'
import { Rng } from '../game/rng'

/** Star colours, as on the galaxy map's backdrop. */
const COLORS = ['#ffffff', '#cbd5e1', '#bfdbfe', '#fde68a']

/** Three depths: far stars are small, dim and slow; near ones bigger, brighter and faster. */
const LAYERS = [
  { count: 260, size: [0.4, 0.9], alpha: [0.25, 0.6], speed: 4 },
  { count: 110, size: [0.7, 1.3], alpha: [0.4, 0.8], speed: 9 },
  { count: 35, size: [1.1, 1.8], alpha: [0.6, 0.95], speed: 16 },
] as const

/** The pattern repeats every this many px (stars wrap around a tile this size). */
const TILE = 1024

interface Star {
  x: number
  y: number
  r: number
  alpha: number
  color: string
  twinkle: number
}

/**
 * A slowly drifting field of stars behind the start screen. The drift direction turns
 * gently over time, and nearer layers move faster (parallax). Static for people who ask
 * their system for reduced motion.
 */
export default function StarfieldBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    // A fixed seed: the same sky every time, like the map backdrop.
    const rng = new Rng(20261129)
    const layers: Star[][] = LAYERS.map((layer) =>
      Array.from({ length: layer.count }, () => ({
        x: rng.range(0, TILE),
        y: rng.range(0, TILE),
        r: rng.range(layer.size[0], layer.size[1]),
        alpha: rng.range(layer.alpha[0], layer.alpha[1]),
        color: rng.pick(COLORS),
        twinkle: rng.range(0, Math.PI * 2),
      })),
    )
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let width = 0
    let height = 0
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    let frame = 0
    const start = performance.now()
    const draw = (now: number) => {
      const t = still ? 0 : (now - start) / 1000
      // The drift direction wanders slowly (a full turn takes a few minutes).
      const heading = 0.6 + 0.9 * Math.sin(t / 47) + 0.4 * Math.sin(t / 19)
      ctx.clearRect(0, 0, width, height)
      LAYERS.forEach((layer, i) => {
        const dx = Math.cos(heading) * layer.speed * t
        const dy = Math.sin(heading) * layer.speed * t
        for (const star of layers[i]) {
          // Wrap around the tile, then repeat the tile across the screen.
          const baseX = (((star.x + dx) % TILE) + TILE) % TILE
          const baseY = (((star.y + dy) % TILE) + TILE) % TILE
          const twinkle = still ? 1 : 0.8 + 0.2 * Math.sin(t * 1.3 + star.twinkle)
          ctx.globalAlpha = star.alpha * twinkle
          ctx.fillStyle = star.color
          for (let x = baseX; x < width; x += TILE) {
            for (let y = baseY; y < height; y += TILE) {
              ctx.beginPath()
              ctx.arc(x, y, star.r, 0, Math.PI * 2)
              ctx.fill()
            }
          }
        }
      })
      ctx.globalAlpha = 1
      if (!still) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 h-full w-full" />
}
