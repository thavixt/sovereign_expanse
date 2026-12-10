import { DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BUILDINGS } from '../game/data/buildings'
import { PLANET_COLORS } from '../game/data/planets'
import { maxDefense } from '../game/combat/combat'
import { validateCommand } from '../game/commands'
import { daysToSurrender, firingOn } from '../game/combat/bombard'
import MegaprojectLabel from './MegaprojectLabel'
import { BASE_MORALE } from '../game/data/morale'
import { SECESSION_DAYS, UNREST_MORALE } from '../game/data/unrest'
import { colonyReport, habitabilityFor, moraleOutput } from '../game/economy/economy'
import { isBesieged } from '../game/state'
import type { Command, PlanetId } from '../game/types'
import { cssColor, empireName, formatRate, planetName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import BuildPalette, { type SurfaceTool } from './BuildPalette'
import CompactQueue from './CompactQueue'
import MerchantOfferCard from './MerchantOfferCard'
import { followPointer } from './dragPointer'
import { ALLOYS_ICON, BUILDING_ICON, CREDITS_ICON, RESEARCH_ICON } from './icons'
import { rushControl } from './rush'
import ShipQueue from './ShipQueue'
import ShipyardPanel from './ShipyardPanel'
import SurfaceGrid from './SurfaceGrid'

/** A planet's surface and, for the player's colonies, building and shipbuilding. */
export default function PlanetView({ planetId }: { planetId: PlanetId }) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { openPlanet, issue } = useGameStore.getState()
  const [tool, setTool] = useState<SurfaceTool>(null)
  // The tool being dragged from the palette (shown under the pointer), if any.
  const [dragging, setDragging] = useState<SurfaceTool>(null)
  // The last press started on the backdrop. A drag dropped outside the dialog ends with a click
  // on the backdrop too, which must not close the view.
  const pressedBackdrop = useRef(false)
  // A mouse drag starts after a few pixels, so a click still picks the tool; a finger has to
  // hold briefly, so swiping still scrolls the palette.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  )
  if (!game) return null

  const planet = game.planets[planetId]
  const colony = planet.colony
  const owner = colony ? game.empires[colony.owner] : null
  const mine = colony?.owner === game.playerId
  const offer = mine ? game.offers.find((o) => o.planetId === planetId && o.empireId === game.playerId) : undefined
  const report = colony ? colonyReport(game, planet) : null
  const buildable = planet.surface.filter((tile) => tile.terrain !== 'rough').length
  const shipyardTile = planet.surface.findIndex((tile) => tile.building === 'shipyard')

  /** The order a tool gives on a tile (null: nothing to do, e.g. demolishing an empty tile). */
  const commandFor = (use: Exclude<SurfaceTool, null>, tile: number): Command | null => {
    if (use !== 'demolish') return { type: 'build', empireId: game.playerId, planetId, tile, building: use }
    return planet.surface[tile].building ? { type: 'demolish', empireId: game.playerId, planetId, tile } : null
  }
  const applyTool = (use: SurfaceTool, tile: number) => {
    const command = use && commandFor(use, tile)
    if (command) issue(command)
  }
  const canDrop = (use: Exclude<SurfaceTool, null>, tile: number) => {
    const command = commandFor(use, tile)
    return command !== null && validateCommand(game, command) === null
  }
  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current?.tool as SurfaceTool) ?? null)
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null)
    const dropped = e.active.data.current?.tool as SurfaceTool
    const tile = e.over?.data.current?.tile as number | undefined
    if (dropped && tile !== undefined) applyTool(dropped, tile)
  }

  const surrender = daysToSurrender(game, planet, firingOn(game, planet))
  const stat = 'flex justify-between gap-3 text-sm'

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-slate-950/70 pad-safe-4"
      onPointerDown={(e) => (pressedBackdrop.current = e.target === e.currentTarget)}
      onClick={() => pressedBackdrop.current && openPlanet(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="planet-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-full w-full max-w-4xl xl:max-w-6xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-200 shadow-2xl"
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
            <MegaprojectLabel game={game} planetId={planetId} />
            {surrender !== null && <p className="mt-0.5 text-sm font-semibold text-red-300">{t('planet.bombarded', { count: surrender })}</p>}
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

        {/* Drops go to the tile under the pointer or finger, not the one the dragged label overlaps most. */}
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDragging(null)}
        >
          {planet.surface.length === 0 ? (
            <p className="rounded-lg bg-slate-800/60 p-6 text-center text-sm text-slate-400">{planet.ruin === 'shattered' ? t('ruin.shatteredHint') : t('planet.noSurface')}</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_41rem]">
              <div className="space-y-4">
                <SurfaceGrid
                  planet={planet}
                  working={report?.working ?? null}
                  onTileClick={mine ? (tile) => applyTool(tool, tile) : undefined}
                  canDrop={mine ? canDrop : undefined}
                />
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
                        rush={mine ? rushControl(game, planet, 'construction') : undefined}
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
                    <details className="text-sm sm:col-span-2">
                      <summary className="flex cursor-pointer list-none justify-between gap-3">
                        <span className="text-slate-400">{t('planet.morale')} ▸</span>
                        <span className={`tabular-nums ${report.morale < BASE_MORALE ? 'text-amber-300' : report.morale > BASE_MORALE ? 'text-emerald-300' : ''}`}>
                          {t('planet.moraleValue', { value: report.morale, output: Math.round((moraleOutput(report.morale) - 1) * 100) })}
                        </span>
                      </summary>
                      <ul className="mt-1 space-y-0.5 rounded-md bg-slate-800/50 px-2 py-1 text-xs">
                        <li className="flex justify-between text-slate-400">
                          <span>{t('morale.base')}</span>
                          <span className="tabular-nums">{BASE_MORALE}</span>
                        </li>
                        {report.moraleFactors.map((f) => (
                          <li key={f.reason} className="flex justify-between">
                            <span>{t(`morale.${f.reason}`)}</span>
                            <span className={`tabular-nums ${f.points < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{f.points > 0 ? `+${f.points}` : f.points}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                    {mine && colony.unrest > 0 && (
                      <p className={`text-sm sm:col-span-2 ${colony.unrest >= SECESSION_DAYS ? 'text-red-300' : 'text-amber-300'}`}>
                        {t(colony.unrest >= SECESSION_DAYS ? 'planet.unrestSecession' : 'planet.unrest', { count: colony.unrest, days: SECESSION_DAYS })}
                        <span className="block text-xs text-slate-400">{t('planet.unrestHint', { morale: UNREST_MORALE })}</span>
                      </p>
                    )}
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
                <div className="space-y-5 xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-5 xl:space-y-0">
                  {offer && (
                    <section className="xl:col-span-2 xl:mb-5">
                      <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('merchant.inOrbit')}</h3>
                      <MerchantOfferCard offer={offer} />
                    </section>
                  )}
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
          {/* What is being dragged, under the pointer. */}
          <DragOverlay dropAnimation={null} modifiers={[followPointer]}>
            {dragging && (
              <span
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-sm shadow-xl ${dragging === 'demolish' ? 'border-red-400 bg-red-950/90 text-red-200' : 'border-sky-400 bg-slate-900/95'}`}
              >
                {dragging === 'demolish' ? t('planet.demolish') : <><span className="text-2xl">{BUILDING_ICON[dragging]}</span>{t(`building.${dragging}`)}</>}
              </span>
            )}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  )
}
