import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PendingInvasion } from '../../game/types'
import { cssColor, empireName, planetName } from '../../i18n/message'
import { useGameStore } from '../../store/gameStore'
import { renderResolution } from '../../render/resolution'
import { fitView, toArena, type View } from '../../tactical/draw'
import type { BattleEnd } from '../../tactical/engine'
import {
  autoResolveGround,
  createGroundBattle,
  groundResult,
  groundUnitAt,
  orderGroundAttack,
  orderGroundMove,
  updateGroundBattle,
  type GroundBattle,
  type GroundSide,
} from '../../tactical/ground'
import { drawGroundBattle } from '../../tactical/groundDraw'

interface Snapshot {
  sides: { side: GroundSide; units: number; troops: number }[]
  ended: BattleEnd | null
}

function snapshotOf(battle: GroundBattle): Snapshot {
  const { troopsLeft, defendersLeft } = groundResult(battle)
  return {
    sides: [
      { side: 'invaders', units: battle.units.filter((u) => u.side === 'invaders').length, troops: troopsLeft },
      { side: 'defenders', units: battle.units.filter((u) => u.side === 'defenders').length, troops: defendersLeft },
    ],
    ended: battle.ended,
  }
}

/** A press that moves less than this (screen px) is a click, not a selection box. */
const CLICK_SLOP = 5
/** How often the HTML around the battlefield refreshes (ms). */
const PANEL_REFRESH = 200

/**
 * An invasion fought on the planet's surface in 2D (when "Simulated ground battles" is off),
 * as the invader or the defender. Time in the galaxy stands still meanwhile. Select units
 * with a click or a drag, right-click to move them or to attack an enemy unit.
 */
export default function GroundBattleView({ invasion }: { invasion: PendingInvasion }) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { resolveInvasion } = useGameStore.getState()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const battleRef = useRef<GroundBattle | null>(null)
  const selectedRef = useRef<Set<string>>(new Set())
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState<1 | 2>(1)
  const pausedRef = useRef(paused)
  const speedRef = useRef(speed)
  const [snapshot, setSnapshot] = useState<Snapshot>({ sides: [], ended: null })
  const { fleetId, planetId } = invasion

  useEffect(() => {
    pausedRef.current = paused
    speedRef.current = speed
  }, [paused, speed])

  useEffect(() => {
    const state = useGameStore.getState().game!
    const battle = createGroundBattle(state, fleetId, planetId)
    battleRef.current = battle
    selectedRef.current = new Set(battle.units.filter((u) => u.side === battle.playerSide).map((u) => u.id))
    const colors = new Map(state.empireOrder.map((id) => [id, state.empires[id].color]))
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    let view: View = fitView(1, 1)
    let box: { x1: number; y1: number; x2: number; y2: number } | null = null
    let press: { x: number; y: number } | null = null

    const resize = () => {
      const dpr = renderResolution()
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    let last = performance.now()
    let sinceRefresh = 0
    let frame = 0
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      if (!pausedRef.current && !battle.ended) {
        let left = dt * speedRef.current
        while (left > 0) {
          updateGroundBattle(battle, Math.min(left, 0.05))
          left -= 0.05
        }
      }
      for (const id of [...selectedRef.current]) if (!battle.units.some((u) => u.id === id)) selectedRef.current.delete(id)
      view = drawGroundBattle(ctx, canvas.clientWidth, canvas.clientHeight, battle, colors, selectedRef.current, box)
      sinceRefresh += dt * 1000
      if (sinceRefresh > PANEL_REFRESH || battle.ended) {
        sinceRefresh = 0
        setSnapshot(snapshotOf(battle))
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)

    const local = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      press = local(e)
      box = null
    }
    const onMove = (e: PointerEvent) => {
      if (!press) return
      const p = local(e)
      if (Math.hypot(p.x - press.x, p.y - press.y) > CLICK_SLOP) box = { x1: press.x, y1: press.y, x2: p.x, y2: p.y }
    }
    const onUp = (e: PointerEvent) => {
      if (e.button === 2) {
        const p = toArena(view, local(e).x, local(e).y)
        const ids = [...selectedRef.current]
        const target = groundUnitAt(battle, p.x, p.y)
        if (target && target.side !== battle.playerSide) orderGroundAttack(battle, ids, target.id)
        else orderGroundMove(battle, ids, p.x, p.y)
        return
      }
      if (!press) return
      const keep = e.shiftKey
      const mine = battle.units.filter((u) => u.side === battle.playerSide)
      if (box) {
        const a = toArena(view, Math.min(box.x1, box.x2), Math.min(box.y1, box.y2))
        const b = toArena(view, Math.max(box.x1, box.x2), Math.max(box.y1, box.y2))
        const inside = mine.filter((u) => u.x >= a.x && u.x <= b.x && u.y >= a.y && u.y <= b.y).map((u) => u.id)
        selectedRef.current = new Set([...(keep ? selectedRef.current : []), ...inside])
      } else {
        const p = toArena(view, press.x, press.y)
        const hit = groundUnitAt(battle, p.x, p.y)
        const ids = [...selectedRef.current]
        // Touch has no Shift: a tap on one of your own adds it to the selection, or takes it out.
        if (hit && hit.side === battle.playerSide && e.pointerType !== 'mouse') {
          const next = new Set(selectedRef.current)
          if (!next.delete(hit.id)) next.add(hit.id)
          selectedRef.current = next
        } else if (hit && hit.side === battle.playerSide) selectedRef.current = new Set([...(keep ? selectedRef.current : []), hit.id])
        // Touch has no right-click: with units selected, a tap orders them.
        else if (e.pointerType !== 'mouse' && ids.length > 0) {
          if (hit) orderGroundAttack(battle, ids, hit.id)
          else orderGroundMove(battle, ids, p.x, p.y)
        } else if (!keep) selectedRef.current = new Set()
      }
      press = null
      box = null
    }
    const onContextMenu = (e: Event) => e.preventDefault()
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        setPaused((p) => !p)
      }
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('keydown', onKey)
    }
  }, [fleetId, planetId])

  if (!game) return null
  const planet = game.planets[planetId]
  const fleet = game.fleets[fleetId]
  if (!planet?.colony || !fleet) return null
  const playerSide: GroundSide = fleet.owner === game.playerId ? 'invaders' : 'defenders'
  const ownerOf = (side: GroundSide) => game.empires[side === 'invaders' ? fleet.owner : planet.colony!.owner]
  const ended = snapshot.ended
  const finish = () => {
    if (battleRef.current) {
      const { troopsLeft, defendersLeft } = groundResult(battleRef.current)
      resolveInvasion(troopsLeft, defendersLeft)
    }
  }
  const outcomeKey = ended && `ground.outcome.${playerSide}.${ended}`
  const button = 'rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:border-sky-400 hover:text-white disabled:opacity-40'

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex flex-col bg-slate-950 pad-safe-0 text-slate-200" role="dialog" aria-modal="true" aria-labelledby="ground-title">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-700/70 bg-slate-900/30 px-4 py-2">
        <h2 id="ground-title" className="text-lg font-semibold text-amber-300">
          🪖 {t('ground.title', { planet: planetName(game, planet) })}
        </h2>
        <ul className="flex flex-wrap gap-4 text-sm">
          {snapshot.sides.map(({ side, units, troops }) => (
            <li key={side} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: cssColor(ownerOf(side).color) }} />
              {empireName(t, ownerOf(side))}
              <span className="text-slate-400 tabular-nums">
                {t(side === 'invaders' ? 'ground.tanks' : 'ground.militia', { count: units })} · {t('ground.troops', { count: Math.ceil(troops) })}
              </span>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => setPaused((p) => !p)} aria-keyshortcuts="Space" disabled={!!ended}>
            {paused ? t('tactical.resume') : t('tactical.pause')}
          </button>
          <button type="button" className={button} onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))} disabled={!!ended}>
            {t('tactical.speed', { speed })}
          </button>
          <button
            type="button"
            className={button}
            disabled={!!ended}
            onClick={() => {
              const battle = battleRef.current
              if (battle) selectedRef.current = new Set(battle.units.filter((u) => u.side === battle.playerSide).map((u) => u.id))
            }}
          >
            {t('tactical.selectAll')}
          </button>
          <button
            type="button"
            className={button}
            disabled={!!ended}
            onClick={() => {
              const battle = battleRef.current
              if (!battle) return
              autoResolveGround(battle)
              setSnapshot(snapshotOf(battle))
            }}
          >
            {t('tactical.autoResolve')}
          </button>
          {playerSide === 'invaders' && (
            <button type="button" className={`${button} border-amber-600/70 text-amber-200`} disabled={!!ended} onClick={finish}>
              {t('ground.retreat')}
            </button>
          )}
        </div>
      </header>
      <p className="bg-slate-900/40 px-4 py-1 text-xs text-slate-400">{t(playerSide === 'invaders' ? 'ground.hintInvader' : 'ground.hintDefender')}</p>
      <div className="relative min-h-0 flex-1">
        <canvas ref={canvasRef} className="block h-full w-full touch-none" />
        {ended && outcomeKey && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60">
            <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
              <p className={`text-2xl font-bold ${ended === 'victory' ? 'text-emerald-300' : ended === 'defeat' ? 'text-red-300' : 'text-slate-200'}`}>
                {t(outcomeKey, { planet: planetName(game, planet) })}
              </p>
              <ul className="mt-3 space-y-1 text-sm text-slate-300">
                {snapshot.sides.map(({ side, troops }) => (
                  <li key={side}>
                    {empireName(t, ownerOf(side))}: {t('ground.troops', { count: Math.ceil(troops) })}
                  </li>
                ))}
              </ul>
              <button type="button" className="mt-5 w-full rounded-lg bg-sky-500 py-2 font-semibold text-slate-950 hover:bg-sky-400" onClick={finish}>
                {t('tactical.continue')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
