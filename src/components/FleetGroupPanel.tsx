import { useTranslation } from 'react-i18next'
import { SHIP_TYPES, type Command, type SystemId } from '../game/types'
import { GUARD_RANGE } from '../game/data/guard'
import { fleetAttack, isDocked } from '../game/state'
import { fleetLabel } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { ownSelected } from '../store/selection'
import { SHIP_ICON } from './icons'

/** Several of the player's fleets selected together: what they are, and orders for all of them. */
export default function FleetGroupPanel() {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const selectedFleetId = useGameStore((s) => s.selectedFleetId)
  const fleetGroup = useGameStore((s) => s.fleetGroup)
  const { issueAll, toggleFleet, selectFleet } = useGameStore.getState()
  if (!game) return null

  const empireId = game.playerId
  const fleets = ownSelected(game, { selectedFleetId, fleetGroup })
  const ships = fleets.flatMap((f) => f.ships)
  const counts = SHIP_TYPES.map((type) => ({ type, count: ships.filter((s) => s.type === type).length })).filter((c) => c.count > 0)
  const moving = fleets.filter((f) => !isDocked(f))
  const guards = fleets.filter((f) => f.guard)
  const armed = fleets.filter((f) => fleetAttack(f) > 0 && !f.guard)

  // Those stopped in the same system join the first of them.
  const bySystem = new Map<SystemId, typeof fleets>()
  for (const f of fleets) if (isDocked(f)) bySystem.set(f.systemId, [...(bySystem.get(f.systemId) ?? []), f])
  const merges = [...bySystem.values()].flatMap(([host, ...rest]) =>
    rest.map((f): Command => ({ type: 'mergeFleets', empireId, fleetId: host.id, otherFleetId: f.id })),
  )

  const action = 'rounded-md border border-slate-600 px-2.5 py-1 text-sm text-slate-200 hover:border-sky-400 hover:text-white'

  return (
    <aside className="pointer-events-auto w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700/70 bg-slate-900/85 text-slate-200 shadow-xl">
      <header className="flex items-start gap-3 border-b border-slate-700/70 p-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{t('fleetGroup.title', { count: fleets.length })}</h2>
          <p className="flex flex-wrap gap-x-2 text-xs text-slate-300">
            {counts.map(({ type, count }) => {
              const label = t('fleet.shipCount', { ship: t(`ship.${type}`), count })
              return (
                <span key={type} title={label} aria-label={label} className="flex items-center gap-0.5 tabular-nums">
                  <span aria-hidden="true">{SHIP_ICON[type]}</span>
                  <span aria-hidden="true">{count}</span>
                </span>
              )
            })}
          </p>
        </div>
        <button type="button" onClick={() => selectFleet(null)} aria-label={t('fleet.close')} className="text-slate-500 hover:text-white">
          ✕
        </button>
      </header>

      <div className="space-y-3 p-3">
        <ul className="max-h-48 space-y-0.5 overflow-y-auto">
          {fleets.map((fleet) => (
            <li key={fleet.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-slate-800/70">
              <button type="button" onClick={() => selectFleet(fleet.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate">{fleetLabel(t, fleet)}</span>
                <span className="block truncate text-xs text-slate-400">
                  {isDocked(fleet)
                    ? t('fleet.docked', { system: game.systems[fleet.systemId].name })
                    : t('fleet.moving', { system: game.systems[fleet.path[fleet.path.length - 1]].name })}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleFleet(fleet.id)}
                aria-label={t('fleetGroup.remove', { fleet: fleetLabel(t, fleet) })}
                className="px-1 text-slate-500 hover:text-white"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-slate-400">{t('fleetGroup.moveHint')}</p>
        <div className="flex flex-wrap gap-2">
          {moving.length > 0 && (
            <button type="button" className={action} onClick={() => issueAll(moving.map((f) => ({ type: 'stopFleet', empireId, fleetId: f.id })))}>
              {t('fleet.stop')}
            </button>
          )}
          {armed.length > 0 && (
            <button
              type="button"
              className={`${action} border-amber-600/70 text-amber-200 hover:border-amber-400`}
              title={t('fleetGroup.guardHint', { range: GUARD_RANGE })}
              onClick={() => issueAll(armed.map((f) => ({ type: 'setGuard', empireId, fleetId: f.id, guard: { post: f.path.at(-1) ?? f.systemId, retake: true } })))}
            >
              {t('fleet.guard')}
            </button>
          )}
          {guards.length > 0 && (
            <button type="button" className={action} onClick={() => issueAll(guards.map((f) => ({ type: 'setGuard', empireId, fleetId: f.id, guard: null })))}>
              {t('fleet.stopGuard')}
            </button>
          )}
          {merges.length > 0 && (
            <button type="button" className={action} title={t('fleetGroup.mergeHint')} onClick={() => issueAll(merges)}>
              {t('fleetGroup.merge')}
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
