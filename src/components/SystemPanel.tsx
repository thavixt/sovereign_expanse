import { useTranslation } from 'react-i18next'
import { STAR_COLORS } from '../game/data/galaxy'
import { PLANET_COLORS } from '../game/data/planets'
import { maxDefense } from '../game/combat/combat'
import { fleetsAt, isBesieged } from '../game/state'
import type { SystemId } from '../game/types'
import { knowledgeOf } from '../game/galaxy/visibility'
import { cssColor, empireName, fleetLabel, planetName } from '../i18n/message'
import MegaprojectLabel from './MegaprojectLabel'
import RelationBadge from './RelationBadge'
import { useGameStore } from '../store/gameStore'
import { ownSelected, selectedIds } from '../store/selection'

const PLANET_DOT_SIZE = { small: 'size-3', medium: 'size-4', large: 'size-5' } as const

export default function SystemPanel({ systemId }: { systemId: SystemId }) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const revealMap = useGameStore((s) => s.revealMap)
  const selectedFleetId = useGameStore((s) => s.selectedFleetId)
  const fleetGroup = useGameStore((s) => s.fleetGroup)
  const { selectSystem, selectFleet, toggleFleet, openPlanet, sendFleets } = useGameStore.getState()
  if (!game) return null

  const system = game.systems[systemId]
  const player = game.empires[game.playerId]
  const knowledge = revealMap ? 'visible' : knowledgeOf(player, systemId)
  const known = knowledge !== 'unknown'
  // Other empires' fleets only while the system is in sensor range.
  const fleets = fleetsAt(game, systemId).filter((f) => f.owner === game.playerId || knowledge === 'visible')
  const selected = new Set(selectedIds({ selectedFleetId, fleetGroup }))
  // The player's selected fleets that aren't already here or on their way.
  const sendable = ownSelected(game, { selectedFleetId, fleetGroup }).filter((f) => (f.path.at(-1) ?? f.systemId) !== systemId)

  return (
    <aside className="pointer-events-auto w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700/70 bg-slate-900/85 text-slate-200 shadow-xl">
      <header className="flex items-start gap-3 border-b border-slate-700/70 p-4">
        <span
          className="mt-1 size-4 shrink-0 rounded-full shadow-[0_0_12px_currentColor]"
          style={{ backgroundColor: known ? cssColor(STAR_COLORS[system.star]) : '#475569', color: known ? cssColor(STAR_COLORS[system.star]) : 'transparent' }}
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{known ? system.name : t('system.unknownName')}</h2>
          <p className="text-xs text-slate-400">
            {known && `${t(`star.${system.star}`)} · `}
            {t(`knowledge.${knowledge}`)}
            {known && ` · ${t('system.lanes', { count: system.neighbours.length })}`}
          </p>
        </div>
        <button type="button" onClick={() => selectSystem(null)} aria-label={t('system.close')} className="text-slate-500 hover:text-white">
          ✕
        </button>
      </header>

      {game.battles[systemId] && (knowledge === 'visible' || game.battles[systemId].sides.some((s) => s.empireId === game.playerId)) && (
        <p className="border-b border-red-500/30 bg-red-500/10 px-4 py-1.5 text-sm font-semibold text-red-300">⚔ {t('system.battle')}</p>
      )}

      {sendable.length > 0 && (
        <div className="border-b border-slate-700/70 p-2">
          <button
            type="button"
            onClick={() => sendFleets(systemId)}
            title={t('system.sendFleetHint')}
            className="w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            {sendable.length === 1 ? t('system.sendFleet', { fleet: fleetLabel(t, sendable[0]) }) : t('system.sendFleets', { count: sendable.length })}
          </button>
        </div>
      )}

      {known ? (
        <div className="p-2">
          <h3 className="px-2 pt-1 pb-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('system.planets')}</h3>
          <ul>
            {system.planetIds.map((pid) => {
              const planet = game.planets[pid]
              const colony = knowledge === 'visible' ? planet.colony : null
              const owner = colony ? game.empires[colony.owner] : null
              return (
                <li key={pid}>
                  <button
                    type="button"
                    onClick={() => openPlanet(pid)}
                    title={t('system.openPlanetHint')}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-800"
                  >
                    <span className="flex w-5 justify-center">
                      <span className={`${PLANET_DOT_SIZE[planet.size]} rounded-full`} style={{ backgroundColor: cssColor(PLANET_COLORS[planet.type]) }} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{planetName(game, planet)}</span>
                      <span className="block text-xs text-slate-400">
                        {t(`planetSize.${planet.size}`)} · {t(`planetType.${planet.type}`)}
                      </span>
                      <MegaprojectLabel game={game} planetId={pid} />
                    </span>
                    {owner && colony ? (
                      <span className="text-right text-xs">
                        <span className="block font-medium" style={{ color: cssColor(owner.color) }}>
                          {t('system.colonyOf', { empire: empireName(t, owner) })}
                          <RelationBadge empireId={owner.id} />
                        </span>
                        <span className="block text-slate-400">{t('system.population', { value: colony.population.toFixed(1) })}</span>
                        {isBesieged(game, planet) ? (
                          <span className="block font-semibold text-red-300">{t('system.besieged')}</span>
                        ) : (
                          <span className="block text-slate-500 tabular-nums">
                            {t('system.defense', { value: Math.ceil(colony.defense), max: maxDefense(game, planet) })}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className={`text-xs ${planet.ruin ? 'text-fuchsia-300' : 'text-slate-500'}`}>
                        {planet.ruin ? t(`ruin.${planet.ruin}`) : planet.type === 'gas' ? t('system.uninhabitable') : t('system.uncolonised')}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
          {fleets.length > 0 && (
            <>
              <h3 className="px-2 pt-3 pb-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('system.fleets')}</h3>
              <ul>
                {fleets.map((fleet) => (
                  <li key={fleet.id}>
                    <button
                      type="button"
                      onClick={(e) => (e.shiftKey ? toggleFleet(fleet.id) : selectFleet(fleet.id))}
                      aria-pressed={selected.has(fleet.id)}
                      className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-800 ${selected.has(fleet.id) ? 'bg-slate-800' : ''}`}
                    >
                      <span className="ml-1.5 size-2.5 rotate-45 rounded-sm" style={{ backgroundColor: cssColor(game.empires[fleet.owner].color) }} />
                      <span className="flex-1">{fleetLabel(t, fleet)}</span>
                      {fleet.owner !== game.playerId && (
                        <span className="text-xs" style={{ color: cssColor(game.empires[fleet.owner].color) }}>
                          {t('system.fleetOf', { empire: empireName(t, game.empires[fleet.owner]) })}
                          <RelationBadge empireId={fleet.owner} />
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : (
        <p className="p-4 text-sm text-slate-400">{t('system.unknownHint')}</p>
      )}
    </aside>
  )
}
