import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { COLONISABLE } from '../game/data/planets'
import { maxHull } from '../game/economy/modifiers'
import { fleetSpeed } from '../game/fleets/movement'
import { bombardBlocker, bombardersOf, daysToSurrender } from '../game/combat/bombard'
import { defendingTroops, invasionTroops } from '../game/combat/combat'
import { fleetAttack, fleetsAt, isBesieged, isDocked } from '../game/state'
import { SHIP_TYPES, type FleetId, type PlanetId, type ShipCounts, type ShipType } from '../game/types'
import { knowledgeOf } from '../game/galaxy/visibility'
import { cssColor, empireName, fleetLabel, planetName } from '../i18n/message'
import Toggle from './ui/Toggle'
import { GUARD_RANGE } from '../game/data/guard'
import RelationBadge from './RelationBadge'
import { useGameStore } from '../store/gameStore'
import { SHIP_ICON } from './icons'
import HoldButton from './ui/HoldButton'

export default function FleetPanel({ fleetId }: { fleetId: FleetId }) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const revealMap = useGameStore((s) => s.revealMap)
  const settings = useGameStore((s) => s.settings)
  const { selectFleet, issue, startPatrolPick } = useGameStore.getState()
  /** How many ships of each type to split off. */
  const [splitCounts, setSplitCounts] = useState<ShipCounts>({})
  /** The Disband button was clicked once (a second click confirms). */
  const [disbanding, setDisbanding] = useState(false)
  /** The planet a Planet Cracker is about to fire at (a second click confirms). */
  const [laserTarget, setLaserTarget] = useState<PlanetId | null>(null)
  const fleet = game?.fleets[fleetId]
  if (!game || !fleet) return null

  const owner = game.empires[fleet.owner]
  const mine = fleet.owner === game.playerId
  const empireId = game.playerId
  const docked = isDocked(fleet)
  const systemName = (id: (typeof fleet)['systemId']) =>
    revealMap || knowledgeOf(game.empires[game.playerId], id) !== 'unknown' ? game.systems[id].name : t('fleet.uncharted')
  const destination = fleet.path[fleet.path.length - 1]
  const speed = fleetSpeed(fleet, owner)
  const { guard } = fleet
  const etaDays = docked ? 0 : Math.ceil((fleet.path.length - fleet.progress) / speed)

  // Ships grouped by type, in the usual type order.
  const groups = SHIP_TYPES.map((type) => ({ type, ships: fleet.ships.filter((s) => s.type === type) })).filter((g) => g.ships.length > 0)
  const canSplit = mine && fleet.ships.length > 1
  // Splitting takes the most damaged ships of each type first (e.g. to send them home for repairs).
  const splitIds = groups.flatMap(({ type, ships }) =>
    [...ships]
      .sort((a, b) => a.hull / maxHull(a.type, owner) - b.hull / maxHull(b.type, owner))
      .slice(0, Math.min(splitCounts[type] ?? 0, ships.length))
      .map((s) => s.id),
  )
  // From the previous counts: holding − or + repeats this from a timer.
  const changeSplit = (type: ShipType, delta: number, max: number) =>
    setSplitCounts((counts) => ({ ...counts, [type]: Math.max(0, Math.min(max, (counts[type] ?? 0) + delta)) }))

  const others = mine && docked ? fleetsAt(game, fleet.systemId).filter((f) => f.owner === empireId && f.id !== fleet.id) : []
  const colonyTargets =
    mine && docked && fleet.ships.some((s) => s.type === 'colonyShip')
      ? game.systems[fleet.systemId].planetIds.map((id) => game.planets[id]).filter((p) => COLONISABLE[p.type] && !p.colony && !p.ruin)
      : []

  const troops = invasionTroops(fleet)
  const invasionTargets =
    mine && docked && troops > 0
      ? game.systems[fleet.systemId].planetIds.map((id) => game.planets[id]).filter((p) => p.colony && p.colony.owner !== empireId && isBesieged(game, p))
      : []

  // Orbital Lances: colonies this fleet bombards, or could.
  const bombardTargets = mine ? game.systems[fleet.systemId].planetIds.map((id) => game.planets[id]).filter((p) => bombardBlocker(game, fleet, p) === null) : []

  const laserTargets =
    mine && docked && fleet.ships.some((s) => s.type === 'planetCracker')
      ? game.systems[fleet.systemId].planetIds.map((id) => game.planets[id]).filter((p) => p.ruin !== 'shattered' && p.colony?.owner !== empireId)
      : []

  const action = 'rounded-md border border-slate-600 px-2.5 py-1 text-sm text-slate-200 hover:border-sky-400 hover:text-white disabled:opacity-40'

  return (
    <aside className="pointer-events-auto w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700/70 bg-slate-900/85 text-slate-200 shadow-xl">
      <header className="flex items-start gap-3 border-b border-slate-700/70 p-4">
        <span className="mt-1.5 size-3 shrink-0 rotate-45 rounded-sm" style={{ backgroundColor: cssColor(owner.color) }} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{fleetLabel(t, fleet)}</h2>
          <p className="text-xs text-slate-400">
            {!mine && (
              <>
                {empireName(t, owner)}
                <RelationBadge empireId={owner.id} />
                {' · '}
              </>
            )}
            {docked
              ? t('fleet.docked', { system: systemName(fleet.systemId) })
              : `${t('fleet.moving', { system: systemName(destination) })}, ${t('fleet.eta', { count: etaDays })}`}
            {' · '}
            {t('fleet.speed', { speed })}
          </p>
          {mine && fleet.guard && <p className="text-xs text-amber-300">{t('fleet.guarding', { system: systemName(fleet.guard.post) })}</p>}
          {mine && fleet.patrol && (
            <p className="text-xs text-amber-300">
              {t('fleet.patrolling', { a: systemName(fleet.patrol.systems[0]), b: systemName(fleet.patrol.systems[1]) })}
            </p>
          )}
        </div>
        <button type="button" onClick={() => selectFleet(null)} aria-label={t('fleet.close')} className="text-slate-500 hover:text-white">
          ✕
        </button>
      </header>

      <div className="space-y-3 p-3">
        <ul className="max-h-48 space-y-0.5 overflow-y-auto">
          {groups.map(({ type, ships }) => {
            const hull = ships.reduce((sum, s) => sum + s.hull, 0)
            const fullHull = ships.length * maxHull(type, owner)
            const name = t(`ship.${type}`)
            const splitting = Math.min(splitCounts[type] ?? 0, ships.length)
            return (
              <li key={type} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-slate-800/70">
                <span aria-hidden="true">{SHIP_ICON[type]}</span>
                <span className="flex-1">{t('fleet.shipCount', { ship: name, count: ships.length })}</span>
                <span className={`text-xs tabular-nums ${hull < fullHull - 1e-9 ? 'text-amber-300' : 'text-slate-400'}`}>
                  {t('fleet.hull', { hull: Math.ceil(hull), max: Math.round(fullHull) })}
                </span>
                {canSplit && (
                  <span className="flex items-center rounded-md bg-slate-950/60" title={t('fleet.splitCount', { ship: name })}>
                    <HoldButton
                      disabled={!docked || splitting === 0}
                      onStep={() => changeSplit(type, -1, ships.length)}
                      label={t('fleet.splitLess', { ship: name })}
                      className="px-1.5 text-slate-400 enabled:hover:text-white disabled:opacity-30"
                    >
                      −
                    </HoldButton>
                    <span className={`min-w-4 text-center text-xs tabular-nums ${splitting > 0 ? 'text-sky-300' : 'text-slate-500'}`}>{splitting}</span>
                    <HoldButton
                      disabled={!docked || splitting === ships.length}
                      onStep={() => changeSplit(type, 1, ships.length)}
                      label={t('fleet.splitMore', { ship: name })}
                      className="px-1.5 text-slate-400 enabled:hover:text-white disabled:opacity-30"
                    >
                      +
                    </HoldButton>
                  </span>
                )}
              </li>
            )
          })}
        </ul>

        {mine && (
          <>
            <p className="text-xs text-slate-400">{t('fleet.moveHint')}</p>
            {guard && (
              <div className="flex items-center justify-between gap-3 rounded-md bg-slate-950/40 px-2 py-1.5 text-sm">
                <span title={t('fleet.retakeHint')}>{t('fleet.retake')}</span>
                <Toggle
                  checked={guard.retake}
                  onChange={(retake) => issue({ type: 'setGuard', empireId, fleetId, guard: { ...guard, retake } })}
                  label={t('fleet.retake')}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {!docked && (
                <button type="button" className={action} onClick={() => issue({ type: 'stopFleet', empireId, fleetId })}>
                  {t('fleet.stop')}
                </button>
              )}
              <button
                type="button"
                className={`${action} border-amber-600/70 text-amber-200 hover:border-amber-400`}
                title={t('fleet.patrolHint')}
                onClick={() => startPatrolPick(fleetId)}
              >
                {t('fleet.patrol')}
              </button>
              {fleet.patrol && (
                <button type="button" className={action} onClick={() => issue({ type: 'setPatrol', empireId, fleetId, systems: null })}>
                  {t('fleet.stopPatrol')}
                </button>
              )}
              {guard ? (
                <button type="button" className={action} onClick={() => issue({ type: 'setGuard', empireId, fleetId, guard: null })}>
                  {t('fleet.stopGuard')}
                </button>
              ) : (
                fleetAttack(fleet) > 0 && (
                  <button
                    type="button"
                    className={`${action} border-amber-600/70 text-amber-200 hover:border-amber-400`}
                    title={t('fleet.guardHint', { range: GUARD_RANGE })}
                    onClick={() => issue({ type: 'setGuard', empireId, fleetId, guard: { post: destination ?? fleet.systemId, retake: true } })}
                  >
                    {t('fleet.guard')}
                  </button>
                )
              )}
              {others.map((other) => (
                <button
                  key={other.id}
                  type="button"
                  className={action}
                  onClick={() => issue({ type: 'mergeFleets', empireId, fleetId, otherFleetId: other.id })}
                >
                  {t('fleet.mergeWith', { fleet: fleetLabel(t, other) })}
                </button>
              ))}
              {colonyTargets.map((planet) => (
                <button
                  key={planet.id}
                  type="button"
                  className={`${action} border-emerald-600/70 text-emerald-200 hover:border-emerald-400`}
                  onClick={() => issue({ type: 'colonise', empireId, fleetId, planetId: planet.id })}
                >
                  {t('fleet.colonise', { planet: `${planetName(game, planet)} (${t(`planetType.${planet.type}`)})` })}
                </button>
              ))}
              {invasionTargets.map((planet) => {
                const defenders = Math.floor(defendingTroops(planet))
                return (
                  <button
                    key={planet.id}
                    type="button"
                    className={`${action} border-red-600/70 text-red-200 hover:border-red-400`}
                    onClick={() => issue({ type: 'invade', empireId, fleetId, planetId: planet.id, tactical: !settings.simulatedGroundBattles })}
                  >
                    {t('fleet.invade', { planet: planetName(game, planet) })}
                    <span className={`block text-xs ${troops > defendingTroops(planet) ? 'text-emerald-300' : 'text-red-300'}`}>
                      {t('fleet.invadeOdds', { troops, defenders })}
                    </span>
                  </button>
                )
              })}
              {bombardTargets.map((planet) => {
                const on = fleet.bombarding === planet.id
                // With it, or as it is if it already does.
                const days = daysToSurrender(game, planet, [...bombardersOf(game, planet).filter((f) => f.id !== fleet.id), fleet])
                return (
                  <button
                    key={planet.id}
                    type="button"
                    aria-pressed={on}
                    className={`${action} border-orange-600/70 text-orange-200 hover:border-orange-400 ${on ? 'bg-orange-900/60' : ''}`}
                    title={t('fleet.bombardHint')}
                    onClick={() => issue({ type: 'bombard', empireId, fleetId, planetId: on ? null : planet.id })}
                  >
                    {t(on ? 'fleet.stopBombard' : 'fleet.bombard', { planet: planetName(game, planet) })}
                    {days !== null && <span className="block text-xs text-orange-300">{t('fleet.surrender', { count: days })}</span>}
                  </button>
                )
              })}
              {laserTargets.map((planet) => (
                <button
                  key={planet.id}
                  type="button"
                  className={`${action} border-fuchsia-600/70 text-fuchsia-200 hover:border-fuchsia-400 ${laserTarget === planet.id ? 'bg-fuchsia-900/60' : ''}`}
                  onClick={() => {
                    if (laserTarget !== planet.id) setLaserTarget(planet.id)
                    else if (issue({ type: 'firePlanetLaser', empireId, fleetId, planetId: planet.id })) setLaserTarget(null)
                  }}
                >
                  {t(laserTarget === planet.id ? 'fleet.laserConfirm' : 'fleet.laser', { planet: planetName(game, planet) })}
                </button>
              ))}
              {canSplit && (
                <button
                  type="button"
                  className={action}
                  disabled={!docked || splitIds.length === 0 || splitIds.length === fleet.ships.length}
                  onClick={() => {
                    if (issue({ type: 'splitFleet', empireId, fleetId, shipIds: splitIds })) setSplitCounts({})
                  }}
                >
                  {splitIds.length > 0 ? t('fleet.splitN', { count: splitIds.length }) : t('fleet.split')}
                </button>
              )}
              <button
                type="button"
                className={`${action} ${disbanding ? 'border-red-400 bg-red-900/60 text-red-100' : ''}`}
                title={t('fleet.disbandHint')}
                onBlur={() => setDisbanding(false)}
                onClick={() => {
                  if (!disbanding) {
                    setDisbanding(true)
                    return
                  }
                  setDisbanding(false)
                  const shipIds = splitIds.length > 0 ? splitIds : fleet.ships.map((s) => s.id)
                  if (issue({ type: 'disbandShips', empireId, fleetId, shipIds })) setSplitCounts({})
                }}
              >
                {disbanding ? t('fleet.disbandConfirm', { count: splitIds.length || fleet.ships.length }) : t('fleet.disband')}
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  )
}
