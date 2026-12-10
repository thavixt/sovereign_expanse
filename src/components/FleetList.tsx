import { useTranslation } from 'react-i18next'
import { maxHull } from '../game/economy/modifiers'
import { fleetSpeed } from '../game/fleets/movement'
import { SHIP_TYPES, type Fleet } from '../game/types'
import { fleetLabel } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { selectedIds } from '../store/selection'
import { SHIP_ICON } from './icons'

/**
 * The player's fleets in one list: where each is and what it is doing, its ships by type
 * (icons, with names on hover) and its hull when damaged. Clicking one selects it and
 * centres the map on it; its checkbox (or Shift-click) selects several.
 */
export default function FleetList() {
  const { t } = useTranslation()
  const fleets = useGameStore((s) => s.game?.fleets)
  const systems = useGameStore((s) => s.game?.systems)
  const battles = useGameStore((s) => s.game?.battles)
  const player = useGameStore((s) => (s.game ? s.game.empires[s.game.playerId] : undefined))
  const selectedFleetId = useGameStore((s) => s.selectedFleetId)
  const fleetGroup = useGameStore((s) => s.fleetGroup)
  const { selectFleet, toggleFleet, focusSystem, setFleetListOpen } = useGameStore.getState()
  if (!fleets || !systems || !player) return null

  // Object order: the order the fleets were created, so the list stays put as they move.
  const own = Object.values(fleets).filter((f) => f.owner === player.id)

  const selected = new Set(selectedIds({ selectedFleetId, fleetGroup }))

  const status = (fleet: Fleet): string => {
    if (fleet.path.length === 0) {
      if (battles?.[fleet.systemId]) return t('fleetList.inBattle', { system: systems[fleet.systemId].name })
      return t('fleet.docked', { system: systems[fleet.systemId].name })
    }
    const days = Math.ceil((fleet.path.length - fleet.progress) / fleetSpeed(fleet, player))
    return `${t('fleet.moving', { system: systems[fleet.path[fleet.path.length - 1]].name })}, ${t('fleet.eta', { count: days })}`
  }

  const focus = (fleet: Fleet) => {
    selectFleet(fleet.id)
    // The nearer end of the lane it is on.
    focusSystem(fleet.path.length > 0 && fleet.progress >= 0.5 ? fleet.path[0] : fleet.systemId)
  }

  return (
    <section
      aria-label={t('fleetList.title')}
      className="pointer-events-auto flex max-h-full min-h-0 w-80 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-slate-700/70 bg-slate-900/85 text-sm text-slate-200 shadow-xl"
    >
      <header className="flex items-center justify-between border-b border-slate-700/60 py-1 pr-1 pl-3">
        <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('fleetList.heading', { count: own.length })}</h2>
        <button type="button" onClick={() => setFleetListOpen(false)} aria-label={t('fleetList.close')} className="px-2 py-1 text-slate-500 hover:text-white">
          ✕
        </button>
      </header>
      {own.length === 0 ? (
        <p className="p-3 text-slate-500">{t('fleetList.none')}</p>
      ) : (
        <ul className="min-h-0 overflow-y-auto p-1">
          {own.map((fleet) => {
            const counts = SHIP_TYPES.map((type) => ({ type, count: fleet.ships.filter((s) => s.type === type).length })).filter((c) => c.count > 0)
            const hull = fleet.ships.reduce((sum, s) => sum + s.hull, 0)
            const fullHull = fleet.ships.reduce((sum, s) => sum + maxHull(s.type, player), 0)
            const hullPercent = Math.floor((hull / fullHull) * 100)
            const patrol = fleet.patrol
            return (
              <li key={fleet.id} className={`flex items-center rounded-md hover:bg-slate-800/70 ${selected.has(fleet.id) ? 'bg-sky-900/40 ring-1 ring-sky-500/50' : ''}`}>
                {/* Selects several fleets (the only way on a touch screen, which has no Shift). */}
                <label className="flex cursor-pointer items-center self-stretch pr-1 pl-2" title={t('fleetList.select')}>
                  <input
                    type="checkbox"
                    checked={selected.has(fleet.id)}
                    onChange={() => toggleFleet(fleet.id)}
                    aria-label={t('fleetList.selectFleet', { fleet: fleetLabel(t, fleet) })}
                    className="size-4 accent-sky-500"
                  />
                </label>
                <button
                  type="button"
                  onClick={(e) => (e.shiftKey ? toggleFleet(fleet.id) : focus(fleet))}
                  aria-current={selected.has(fleet.id)}
                  className="min-w-0 flex-1 px-1.5 py-1.5 text-left"
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{fleetLabel(t, fleet)}</span>
                    {hullPercent < 100 && (
                      <span className="shrink-0 text-xs tabular-nums text-amber-300" title={t('fleet.hull', { hull: Math.ceil(hull), max: Math.round(fullHull) })}>
                        {t('fleetList.hullPercent', { percent: hullPercent })}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-slate-400">
                    {fleet.guard ? `${t('fleet.guarding', { system: systems[fleet.guard.post].name })} · ${status(fleet)}` : patrol ? t('fleet.patrolling', { a: systems[patrol.systems[0]].name, b: systems[patrol.systems[1]].name }) : status(fleet)}
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                    {counts.map(({ type, count }) => {
                      const label = t('fleet.shipCount', { ship: t(`ship.${type}`), count })
                      return (
                        <span key={type} title={label} aria-label={label} className="flex items-center gap-0.5 text-xs tabular-nums text-slate-300">
                          <span aria-hidden="true">{SHIP_ICON[type]}</span>
                          <span aria-hidden="true">{count}</span>
                        </span>
                      )
                    })}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
