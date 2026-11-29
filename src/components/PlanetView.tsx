import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BUILDINGS } from '../game/data/buildings'
import { PLANET_COLORS } from '../game/data/planets'
import { maxDefense } from '../game/combat'
import { colonyReport, habitabilityFor } from '../game/economy'
import { isBesieged } from '../game/state'
import type { PlanetId } from '../game/types'
import { cssColor, empireName, formatRate, planetName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import BuildPalette, { type SurfaceTool } from './BuildPalette'
import CompactQueue from './CompactQueue'
import { ALLOYS_ICON, BUILDING_ICON, CREDITS_ICON, RESEARCH_ICON } from './icons'
import ShipQueue from './ShipQueue'
import ShipyardPanel from './ShipyardPanel'
import SurfaceGrid from './SurfaceGrid'

/** A planet's surface and, for the player's colonies, building and shipbuilding. */
export default function PlanetView({ planetId }: { planetId: PlanetId }) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { openPlanet, issue } = useGameStore.getState()
  const [tool, setTool] = useState<SurfaceTool>(null)
  if (!game) return null

  const planet = game.planets[planetId]
  const colony = planet.colony
  const owner = colony ? game.empires[colony.owner] : null
  const mine = colony?.owner === game.playerId
  const report = colony ? colonyReport(game, planet) : null
  const buildable = planet.surface.filter((tile) => tile.terrain !== 'rough').length
  const shipyardTile = planet.surface.findIndex((tile) => tile.building === 'shipyard')

  const onTileClick = (tile: number) => {
    if (!tool) return
    if (tool === 'demolish') {
      if (planet.surface[tile].building) issue({ type: 'demolish', empireId: game.playerId, planetId, tile })
    } else {
      issue({ type: 'build', empireId: game.playerId, planetId, tile, building: tool })
    }
  }

  const stat = 'flex justify-between gap-3 text-sm'

  return (
    <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/70 pad-safe-4" onClick={() => openPlanet(null)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="planet-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-full w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-200 shadow-2xl"
      >
        <header className="mb-4 flex items-start gap-3">
          <span className="mt-1 size-6 shrink-0 rounded-full" style={{ backgroundColor: cssColor(PLANET_COLORS[planet.type]) }} />
          <div className="flex-1">
            <h2 id="planet-title" className="text-xl font-semibold">
              {planetName(game, planet)}
            </h2>
            <p className="text-sm text-slate-400">
              {t(`planetSize.${planet.size}`)} · {t(`planetType.${planet.type}`)}
              {planet.type !== 'gas' && !planet.ruin && ` · ${t('planet.habitability', { value: Math.round(habitabilityFor(planet.type, owner ?? game.empires[game.playerId]) * 100) })}`}
              {planet.type !== 'gas' && ` · ${t('planet.buildableTiles', { count: buildable })}`}
            </p>
            {planet.ruin && <p className="mt-0.5 text-sm text-fuchsia-300">{t(`ruin.${planet.ruin}Hint`)}</p>}
            {owner && (
              <p className="mt-0.5 text-sm" style={{ color: cssColor(owner.color) }}>
                {empireName(t, owner)}
              </p>
            )}
          </div>
          <button type="button" onClick={() => openPlanet(null)} aria-label={t('system.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>

        {planet.surface.length === 0 ? (
          <p className="rounded-lg bg-slate-800/60 p-6 text-center text-sm text-slate-400">{planet.ruin === 'shattered' ? t('ruin.shatteredHint') : t('planet.noSurface')}</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="space-y-4">
              <SurfaceGrid planet={planet} working={report?.working ?? null} onTileClick={mine && tool ? onTileClick : undefined} />
              {colony && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <section>
                    <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('planet.construction')}</h3>
                    <CompactQueue
                      items={colony.construction.map((o) => ({
                        icon: BUILDING_ICON[o.building],
                        name: t(`building.${o.building}`),
                        daysLeft: o.daysLeft,
                        progress: 1 - o.daysLeft / BUILDINGS[o.building].days,
                      }))}
                      onCancel={mine ? (index) => issue({ type: 'cancelConstruction', empireId: game.playerId, planetId, index }) : undefined}
                    />
                  </section>
                  {shipyardTile >= 0 && <ShipQueue planet={planet} editable={mine} />}
                </div>
              )}
              {colony && report && owner && (
                <div className="grid grid-cols-1 gap-x-6 gap-y-1 rounded-lg bg-slate-800/50 p-3 sm:grid-cols-2">
                  <div className={stat}>
                    <span className="text-slate-400">{t('planet.population')}</span>
                    <span className="tabular-nums">
                      {t('planet.populationValue', { pop: colony.population.toFixed(1), cap: Math.round(report.housing * 10) / 10 })}
                    </span>
                  </div>
                  <div className={stat}>
                    <span className="text-slate-400">{t('planet.workers')}</span>
                    <span className={`tabular-nums ${report.workers < report.jobs ? 'text-amber-300' : ''}`}>
                      {t('planet.workersValue', { workers: report.workers, jobs: report.jobs })}
                    </span>
                  </div>
                  <div className={stat}>
                    <span className="text-slate-400">{t('planet.defense')}</span>
                    <span className={`tabular-nums ${colony.defense <= 0 ? 'text-red-300' : ''}`}>
                      {t('planet.defenseValue', { value: Math.ceil(colony.defense), max: maxDefense(game, planet) })}
                    </span>
                  </div>
                  {isBesieged(game, planet) && <p className="text-sm text-red-300 sm:col-span-2">{t('planet.besieged')}</p>}
                  <div className={`${stat} sm:col-span-2`}>
                    <span className="text-slate-400">{t('planet.output')}</span>
                    <span className="flex gap-3 tabular-nums">
                      <span title={t('topBar.credits')}>
                        <span role="img" aria-label={t('topBar.credits')}>{CREDITS_ICON}</span> {formatRate(report.tax + report.credits - report.upkeep)}
                      </span>
                      <span title={t('topBar.alloys')}>
                        <span role="img" aria-label={t('topBar.alloys')}>{ALLOYS_ICON}</span> {formatRate(report.alloys)}
                      </span>
                      <span title={t('topBar.research')}>
                        <span className="text-violet-300">{RESEARCH_ICON}</span> {formatRate(report.research)}
                      </span>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {colony && owner && (
              <div className="space-y-5">
                {mine ? (
                  <section>
                    <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('planet.build')}</h3>
                    <BuildPalette empire={owner} tool={tool} onToolChange={setTool} />
                  </section>
                ) : (
                  <p className="text-sm text-slate-500">{t('planet.notYours')}</p>
                )}
                {shipyardTile >= 0 && report && (
                  <ShipyardPanel planet={planet} empire={owner} working={report.working[shipyardTile]} editable={mine} />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
