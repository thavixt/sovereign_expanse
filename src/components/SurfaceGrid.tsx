import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ADJACENCY } from '../game/data/buildings'
import { PLANET_SIZE_SIDE } from '../game/data/planets'
import { hasAdjacencyBonus } from '../game/economy/economy'
import type { Planet } from '../game/types'
import type { SurfaceTool } from './BuildPalette'
import SurfaceTile from './SurfaceTile'

interface Props {
  planet: Planet
  /** Per tile: true if its building is working today (from colonyReport). */
  working: boolean[] | null
  /** Called when a tile is clicked; omitted for planets the player can't build on. */
  onTileClick?: (tile: number) => void
  /** Whether a tool dragged from the build palette could be dropped on a tile. */
  canDrop?: (tool: Exclude<SurfaceTool, null>, tile: number) => boolean
}

/**
 * The planet's surface grid: terrain, buildings, and queued construction. Its tiles take
 * clicks and tools dragged from the build palette. Under it, a line describes the tile last
 * tapped or hovered (touch screens have no tooltips).
 */
export default function SurfaceGrid({ planet, working, onTileClick, canDrop }: Props) {
  const { t } = useTranslation()
  const side = PLANET_SIZE_SIDE[planet.size]
  const queue = planet.colony?.construction ?? []
  const [described, setDescribed] = useState<number | null>(null)

  /** What a tile holds: its terrain, its building (and whether it is staffed) or what is queued there. */
  const describe = (i: number): string => {
    const tile = planet.surface[i]
    const terrain = t(`terrain.${tile.terrain}`)
    const queued = queue.find((o) => o.tile === i)
    if (tile.building) {
      if (working && !working[i]) return t('planet.unstaffed', { building: t(`building.${tile.building}`) })
      const text = t('planet.tileWithBuilding', { building: t(`building.${tile.building}`), terrain })
      const rule = ADJACENCY[tile.building]
      return rule && hasAdjacencyBonus(planet, i) ? `${text} ${t('planet.adjacencyActive', { next: t(`building.${rule.next}`) })}` : text
    }
    return queued ? t('planet.queuedOn', { building: t(`building.${queued.building}`), terrain }) : t('planet.tile', { terrain })
  }

  return (
    <div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${side}, minmax(0, 1fr))` }}>
        {planet.surface.map((tile, i) => {
          const queuedAt = queue.findIndex((o) => o.tile === i)
          return (
            <SurfaceTile
              key={i}
              tile={tile}
              index={i}
              description={describe(i)}
              idle={Boolean(tile.building && working && !working[i])}
              bonus={hasAdjacencyBonus(planet, i)}
              queued={queuedAt >= 0 ? { ...queue[queuedAt], first: queuedAt === 0 } : null}
              onClick={
                onTileClick &&
                (() => {
                  setDescribed(i)
                  onTileClick(i)
                })
              }
              onHover={() => setDescribed(i)}
              canDrop={canDrop}
            />
          )
        })}
      </div>
      {onTileClick && (
        <p className="mt-1.5 min-h-4 truncate text-xs text-slate-400" aria-live="polite">
          {described !== null && planet.surface[described] ? describe(described) : t('planet.tileHint')}
        </p>
      )}
    </div>
  )
}
