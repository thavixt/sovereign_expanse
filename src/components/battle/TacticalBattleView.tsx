import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EmpireId, GameState, ShipId, SystemId } from '../../game/types'
import { cssColor, empireName } from '../../i18n/message'
import { useGameStore } from '../../store/gameStore'
import { renderResolution } from '../../render/resolution'
import { drawBattle, fitView, toArena, type View } from '../../tactical/draw'
import {
  autoResolve,
  battleResult,
  createBattle,
  orderAttack,
  orderMove,
  unitAt,
  updateBattle,
  type BattleEnd,
  type TacticalBattle,
} from '../../tactical/engine'

interface Snapshot {
  owners: { id: EmpireId; alive: number; lost: number }[]
  ended: BattleEnd | null
}

/** The battle's numbers for the panels: ships alive and lost per empire, and how it ended. */
/** Empires in turn order, the pirates (not in it) last. */
const battleOrder = (state: GameState): EmpireId[] => [...state.empireOrder, ...Object.values(state.empires).filter((e) => e.pirate).map((e) => e.id)]

function snapshotOf(battle: TacticalBattle, order: readonly EmpireId[]): Snapshot {
  const owners = order
    .map((id) => ({
      id,
      alive: battle.units.filter((u) => u.owner === id).length,
      lost: battle.destroyed.filter((u) => u.owner === id).length,
    }))
    .filter((o) => o.alive + o.lost > 0)
  return { owners, ended: battle.ended }
}

/** A press that moves less than this (screen px) is a click, not a selection box. */
const CLICK_SLOP = 5
/** How often the HTML around the battlefield refreshes (ms). */
const PANEL_REFRESH = 200

/**
 * A ship battle fought in 2D (when "Simulated fleet battles" is off). Time in the galaxy
 * stands still meanwhile. Select ships with a click or a drag, right-click to move them or
 * to attack an enemy ship. The result goes back to the game when the player continues.
 */
export default function TacticalBattleView({ systemId }: { systemId: SystemId }) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { resolveBattle } = useGameStore.getState()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const battleRef = useRef<TacticalBattle | null>(null)
  const selectedRef = useRef<Set<ShipId>>(new Set())
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState<1 | 2>(1)
  const pausedRef = useRef(paused)
  const speedRef = useRef(speed)
  // What the panels show, refreshed from the battle a few times a second.
  const [snapshot, setSnapshot] = useState<Snapshot>({ owners: [], ended: null })

  useEffect(() => {
    pausedRef.current = paused
    speedRef.current = speed
  }, [paused, speed])

  // The battle and its render loop.
  useEffect(() => {
    const state = useGameStore.getState().game!
    const battle = createBattle(state, systemId)
    battleRef.current = battle
    selectedRef.current = new Set(battle.units.filter((u) => u.owner === battle.playerId).map((u) => u.id))
    const colors = new Map(Object.values(state.empires).map((e) => [e.id, e.color]))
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
        // Small fixed steps keep the fight the same at any frame rate.
        let left = dt * speedRef.current
        while (left > 0) {
          updateBattle(battle, Math.min(left, 0.05))
          left -= 0.05
        }
      }
      for (const id of [...selectedRef.current]) if (!battle.units.some((u) => u.id === id)) selectedRef.current.delete(id)
      view = drawBattle(ctx, canvas.clientWidth, canvas.clientHeight, battle, colors, selectedRef.current, box)
      sinceRefresh += dt * 1000
      if (sinceRefresh > PANEL_REFRESH || battle.ended) {
        sinceRefresh = 0
        setSnapshot(snapshotOf(battle, battleOrder(state)))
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
        // Orders for the selected ships.
        const p = toArena(view, local(e).x, local(e).y)
        const ids = [...selectedRef.current]
        const target = unitAt(battle, p.x, p.y)
        if (target && target.owner !== battle.playerId) orderAttack(battle, ids, target.id)
        else orderMove(battle, ids, p.x, p.y)
        return
      }
      if (!press) return
      const keep = e.shiftKey
      const mine = battle.units.filter((u) => u.owner === battle.playerId)
      if (box) {
        const a = toArena(view, Math.min(box.x1, box.x2), Math.min(box.y1, box.y2))
        const b = toArena(view, Math.max(box.x1, box.x2), Math.max(box.y1, box.y2))
        const inside = mine.filter((u) => u.x >= a.x && u.x <= b.x && u.y >= a.y && u.y <= b.y).map((u) => u.id)
        selectedRef.current = new Set([...(keep ? selectedRef.current : []), ...inside])
      } else {
        const p = toArena(view, press.x, press.y)
        const hit = unitAt(battle, p.x, p.y)
        const ids = [...selectedRef.current]
        // Touch has no Shift: a tap on one of your own adds it to the selection, or takes it out.
        if (hit && hit.owner === battle.playerId && e.pointerType !== 'mouse') {
          const next = new Set(selectedRef.current)
          if (!next.delete(hit.id)) next.add(hit.id)
          selectedRef.current = next
        } else if (hit && hit.owner === battle.playerId) selectedRef.current = new Set([...(keep ? selectedRef.current : []), hit.id])
        // Touch has no right-click: with ships selected, a tap orders them.
        else if (e.pointerType !== 'mouse' && ids.length > 0) {
          if (hit) orderAttack(battle, ids, hit.id)
          else orderMove(battle, ids, p.x, p.y)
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
  }, [systemId])

  if (!game) return null
  const ended = snapshot.ended
  // Battle actions (event handlers may use the battle itself).
  const withBattle = (action: (battle: TacticalBattle) => void) => () => {
    if (battleRef.current) action(battleRef.current)
  }
  const button = 'rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-200 hover:border-sky-400 hover:text-white disabled:opacity-40'

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex flex-col bg-slate-950 pad-safe-0 text-slate-200" role="dialog" aria-modal="true" aria-labelledby="battle-title">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-slate-700/70 bg-slate-900/35 px-4 py-2">
        <h2 id="battle-title" className="text-lg font-semibold text-red-300">
          ⚔ {t('tactical.title', { system: game.systems[systemId].name })}
        </h2>
        <ul className="flex flex-wrap gap-4 text-sm">
          {snapshot.owners.map(({ id, alive, lost }) => (
            <li key={id} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: cssColor(game.empires[id].color) }} />
              {empireName(t, game.empires[id])}
              <span className="text-slate-400 tabular-nums">
                {t('tactical.ships', { count: alive })}
                {lost > 0 && <span className="text-red-300"> ({t('tactical.lost', { count: lost })})</span>}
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
              if (battle) selectedRef.current = new Set(battle.units.filter((u) => u.owner === battle.playerId).map((u) => u.id))
            }}
          >
            {t('tactical.selectAll')}
          </button>
          <button
            type="button"
            className={button}
            disabled={!!ended}
            onClick={withBattle((battle) => {
              autoResolve(battle)
              setSnapshot(snapshotOf(battle, battleOrder(game)))
            })}
          >
            {t('tactical.autoResolve')}
          </button>
          <button
            type="button"
            className={`${button} border-amber-600/70 text-amber-200`}
            disabled={!!ended}
            onClick={withBattle((battle) => resolveBattle(battleResult(battle), true))}
          >
            {t('tactical.withdraw')}
          </button>
        </div>
      </header>
      <p className="bg-slate-900/40 px-4 py-1 text-xs text-slate-400">{t('tactical.hint')}</p>
      <div className="relative min-h-0 flex-1">
        <canvas ref={canvasRef} className="block h-full w-full touch-none" />
        {ended && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60">
            <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
              <p className={`text-2xl font-bold ${ended === 'victory' ? 'text-emerald-300' : ended === 'defeat' ? 'text-red-300' : 'text-slate-200'}`}>
                {t(`report.outcome.${ended}`)}
              </p>
              <ul className="mt-3 space-y-1 text-sm text-slate-300">
                {snapshot.owners.map(({ id, alive, lost }) => (
                  <li key={id}>
                    {empireName(t, game.empires[id])}: {t('tactical.ships', { count: alive })}, {t('tactical.lost', { count: lost })}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="mt-5 w-full rounded-lg bg-sky-500 py-2 font-semibold text-slate-950 hover:bg-sky-400"
                onClick={withBattle((battle) => resolveBattle(battleResult(battle), false))}
              >
                {t('tactical.continue')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
