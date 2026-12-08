// The ship gallery page (bundled by scripts/ship-gallery.mjs): every ship type drawn by the
// same code as the 2D battles, large and at battle scale, in a few empire colours.
import { SHIPS } from '../../src/game/data/ships'
import { SHIP_TYPES, type ShipType } from '../../src/game/types'
import en from '../../src/i18n/en-us.json'
import { drawShip, SHIP_SIZE } from '../../src/tactical/shipShapes'

const COLORS = [0x38bdf8, 0xf87171, 0x4ade80, 0xfacc15, 0xc084fc, 0xfb923c]
const BACKGROUND = '#020617'

let color = COLORS[0]
let heading = 0

const byMass = [...SHIP_TYPES].sort((a, b) => SHIP_SIZE[a] - SHIP_SIZE[b])
const armed = (type: ShipType) => SHIPS[type].attack > 0

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const el = document.createElement('canvas')
  const dpr = window.devicePixelRatio || 1
  el.width = width * dpr
  el.height = height * dpr
  el.style.width = `${width}px`
  el.style.height = `${height}px`
  const ctx = el.getContext('2d')!
  ctx.scale(dpr, dpr)
  return [el, ctx]
}

function clear(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, width, height)
}

/** One card per ship type: the ship enlarged, its name and numbers. */
function cards(): HTMLElement {
  const grid = document.createElement('div')
  grid.className = 'grid'
  const largest = Math.max(...Object.values(SHIP_SIZE))
  for (const type of byMass) {
    const card = document.createElement('div')
    card.className = 'card'
    const [el, ctx] = canvas(220, 160)
    clear(ctx, 220, 160)
    ctx.translate(110, 80)
    ctx.rotate(heading)
    // Same zoom for every card, so the sizes compare.
    drawShip(ctx, type, SHIP_SIZE[type] * (70 / largest), color, armed(type))
    const def = SHIPS[type]
    const bonus = Object.entries(def.damageVs)
      .filter(([, v]) => v !== 1)
      .map(([k, v]) => `×${v} vs ${k}`)
      .join(', ')
    card.append(el)
    card.insertAdjacentHTML(
      'beforeend',
      `<h3>${en.ship[type]}</h3>
       <p>${def.size} · ${armed(type) ? 'armed' : 'unarmed (outlined)'} · size ${SHIP_SIZE[type]}</p>
       <p>hull ${def.hull} · attack ${def.attack}${bonus ? ` · ${bonus}` : ''}</p>`,
    )
    grid.append(card)
  }
  return grid
}

/** Every ship side by side at battlefield scale (zoomed like a typical screen). */
function lineup(zoom: number): HTMLElement {
  const gap = 18
  const width = byMass.reduce((w, t) => w + SHIP_SIZE[t] * 2 * zoom + gap, gap)
  const height = 110
  const [el, ctx] = canvas(Math.ceil(width), height)
  clear(ctx, width, height)
  let x = gap
  for (const type of byMass) {
    const r = SHIP_SIZE[type] * zoom
    ctx.save()
    ctx.translate(x + r, height / 2)
    ctx.rotate(heading)
    ctx.scale(zoom, zoom)
    drawShip(ctx, type, SHIP_SIZE[type], color, armed(type))
    ctx.restore()
    x += r * 2 + gap
  }
  return el
}

/** Two fleets facing each other, as a battle starts. */
function skirmish(): HTMLElement {
  const width = 900
  const height = 380
  const [el, ctx] = canvas(width, height)
  clear(ctx, width, height)
  const enemy = COLORS.find((c) => c !== color)!
  const fleet: ShipType[] = ['battleship', 'cruiser', 'cruiser', 'monitor', 'destroyer', 'destroyer', 'frigate', 'frigate', 'frigate', 'suicideBomber']
  const support: ShipType[] = ['troopTransport', 'troopTransport', 'colonyShip', 'scout', 'planetCracker']
  const place = (ships: ShipType[], x: number, facing: number, c: number) =>
    ships.forEach((type, i) => {
      const y = 30 + ((height - 60) / ships.length) * (i + 0.5)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(facing)
      drawShip(ctx, type, SHIP_SIZE[type], c, armed(type))
      ctx.restore()
    })
  place(fleet, 260, 0, color)
  place(support, 170, 0, color)
  place(fleet, width - 260, Math.PI, enemy)
  place(support, width - 170, Math.PI, enemy)
  return el
}

function section(title: string, body: HTMLElement): HTMLElement {
  const s = document.createElement('section')
  s.innerHTML = `<h2>${title}</h2>`
  s.append(body)
  return s
}

function render() {
  const root = document.getElementById('gallery')!
  root.replaceChildren(
    section('Ship types (same zoom, smallest to largest)', cards()),
    section('At battle scale ×1', lineup(1)),
    section('At battle scale ×2', lineup(2)),
    section('Skirmish (battle scale)', skirmish()),
  )
}

function controls() {
  const bar = document.getElementById('controls')!
  for (const c of COLORS) {
    const b = document.createElement('button')
    b.style.background = `#${c.toString(16).padStart(6, '0')}`
    b.title = 'Empire colour'
    b.onclick = () => {
      color = c
      render()
    }
    bar.append(b)
  }
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.min = '0'
  slider.max = '360'
  slider.value = '0'
  slider.oninput = () => {
    heading = (Number(slider.value) * Math.PI) / 180
    render()
  }
  const label = document.createElement('label')
  label.append('Heading ', slider)
  bar.append(label)
}

controls()
render()
