import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlanetId, SystemId } from '../game/types'
import { cssColor, empireName, planetName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { sortByKey } from '../utils'

const PADDING = 40

/**
 * Picks a target for an atomic bomb: a small map of the systems the player knows, with the
 * known enemy colonies to click, and the same colonies as a list. A second click confirms.
 */
export default function AtomicBombDialog() {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const revealMap = useGameStore((s) => s.revealMap)
  const { setBombTargetingOpen, issue } = useGameStore.getState()
  const [target, setTarget] = useState<PlanetId | null>(null)
  if (!game) return null

  const empire = game.empires[game.playerId]
  const close = () => setBombTargetingOpen(false)
  const known = (id: SystemId) => revealMap || Boolean(empire.knowledge[id])
  const systems = Object.values(game.systems).filter((s) => known(s.id))
  const enemyColonies = Object.values(game.planets).filter((p) => p.colony && p.colony.owner !== game.playerId && known(p.systemId))
  const targets = sortByKey(
    enemyColonies.map((planet) => ({ planet, name: planetName(game, planet) })),
    'name',
  ).map((t) => t.planet)
  const targetSystems = new Set(targets.map((p) => p.systemId))

  const xs = systems.map((s) => s.x)
  const ys = systems.map((s) => s.y)
  const minX = Math.min(...xs) - PADDING
  const minY = Math.min(...ys) - PADDING
  const width = Math.max(...xs) - minX + PADDING
  const height = Math.max(...ys) - minY + PADDING
  const ownerColor = (id: SystemId) => {
    const colony = game.systems[id].planetIds.map((pid) => game.planets[pid].colony).find((c) => c)
    return colony ? cssColor(game.empires[colony.owner].color) : '#64748b'
  }
  const pickSystem = (id: SystemId) => {
    const first = targets.find((p) => p.systemId === id)
    if (first) setTarget(first.id)
  }
  const fire = () => {
    if (target && issue({ type: 'dropAtomicBomb', empireId: game.playerId, planetId: target })) {
      setTarget(null)
      if (empire.atomicBombs <= 1) close()
    }
  }
  const selected = target ? game.planets[target] : null

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 pad-safe-0 sm:pad-safe-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bomb-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col overflow-hidden border-slate-700 bg-slate-900 text-slate-200 shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-4xl sm:rounded-2xl sm:border"
      >
        <header className="flex items-start gap-3 border-b border-slate-700/70 px-5 py-4">
          <div className="flex-1">
            <h2 id="bomb-title" className="text-xl font-semibold">
              ☢ {t('bomb.title')}
            </h2>
            <p className="text-sm text-slate-400">{t('bomb.left', { count: empire.atomicBombs })}</p>
          </div>
          <button type="button" onClick={close} aria-label={t('bomb.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 md:flex-row">
          <svg
            viewBox={`${minX} ${minY} ${width} ${height}`}
            className="aspect-square w-full rounded-lg bg-slate-950 md:w-auto md:flex-1"
            role="img"
            aria-label={t('bomb.map')}
          >
            {game.lanes
              .filter(([a, b]) => known(a) && known(b))
              .map(([a, b]) => (
                <line
                  key={`${a}|${b}`}
                  x1={game.systems[a].x}
                  y1={game.systems[a].y}
                  x2={game.systems[b].x}
                  y2={game.systems[b].y}
                  stroke="#334155"
                  strokeWidth={3}
                />
              ))}
            {systems.map((s) => {
              const isTarget = targetSystems.has(s.id)
              const chosen = selected?.systemId === s.id
              return (
                <g key={s.id} onClick={() => pickSystem(s.id)} className={isTarget ? 'cursor-pointer' : ''}>
                  {chosen && <circle cx={s.x} cy={s.y} r={26} fill="none" stroke="#facc15" strokeWidth={4} />}
                  <circle cx={s.x} cy={s.y} r={isTarget ? 14 : 8} fill={ownerColor(s.id)} opacity={isTarget ? 1 : 0.6} />
                  <text x={s.x} y={s.y + 34} textAnchor="middle" fontSize={18} fill={isTarget ? '#e2e8f0' : '#64748b'}>
                    {s.name}
                  </text>
                </g>
              )
            })}
          </svg>

          <div className="flex flex-col gap-3 md:w-72">
            {targets.length === 0 ? (
              <p className="text-sm text-slate-400">{t('bomb.noTargets')}</p>
            ) : (
              <ul className="max-h-72 space-y-1 overflow-y-auto">
                {targets.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setTarget(p.id)}
                      className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-800 ${target === p.id ? 'bg-slate-800 ring-1 ring-amber-400' : ''}`}
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: cssColor(game.empires[p.colony!.owner].color) }} />
                      <span className="flex-1">{planetName(game, p)}</span>
                      <span className="text-xs text-slate-400">{empireName(t, game.empires[p.colony!.owner])}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-slate-400">{t('bomb.hint')}</p>
            <button
              type="button"
              disabled={!selected || empire.atomicBombs <= 0 || Boolean(game.outcome)}
              onClick={fire}
              className="rounded-md bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-40"
            >
              {selected ? t('bomb.drop', { planet: planetName(game, selected) }) : t('bomb.pick')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
