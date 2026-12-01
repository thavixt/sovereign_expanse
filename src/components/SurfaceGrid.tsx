import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BUILDINGS } from '../game/data/buildings'
import { PLANET_SIZE_SIDE } from '../game/data/planets'
import type { Planet } from '../game/types'
import { BUILDING_ICON, TERRAIN_CLASS } from './icons'

interface Props {
  planet: Planet
  /** Per tile: true if its building is working today (from colonyReport). */
  working: boolean[] | null
  /** Called when a tile is clicked; omitted for planets the player can't build on. */
  onTileClick?: (tile: number) => void
}

/**
 * The planet's surface grid: terrain, buildings, and queued construction. Under it, a line
 * describes the tile last tapped or hovered (touch screens have no tooltips).
 */
export default function SurfaceGrid({ planet, working, onTileClick }: Props) {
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
      return working && !working[i]
        ? t('planet.unstaffed', { building: t(`building.${tile.building}`) })
        : t('planet.tileWithBuilding', { building: t(`building.${tile.building}`), terrain })
    }
    return queued ? t('planet.queuedOn', { building: t(`building.${queued.building}`), terrain }) : t('planet.tile', { terrain })
  }

  return (
    <div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${side}, minmax(0, 1fr))` }}>
        {planet.surface.map((tile, i) => {
          const queuedAt = queue.findIndex((o) => o.tile === i)
          const queued = queuedAt >= 0 ? queue[queuedAt] : null
          const idle = tile.building && working && !working[i]
          const title = describe(i)
          const progress = queued && queuedAt === 0 ? 1 - queued.daysLeft / BUILDINGS[queued.building].days : 0
          return (
            <button
              key={i}
              type="button"
              title={title}
              aria-label={title}
              disabled={!onTileClick}
              onClick={() => {
                setDescribed(i)
                onTileClick?.(i)
              }}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setDescribed(i)}
              className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-md border text-2xl transition enabled:hover:brightness-125 disabled:cursor-default ${TERRAIN_CLASS[tile.terrain]} ${queued ? 'border-dashed border-sky-400/70' : ''}`}
            >
              {tile.building && <span className={idle ? 'opacity-35 grayscale' : ''}>{BUILDING_ICON[tile.building]}</span>}
              {idle && <span className="absolute top-1 right-1 size-2 rounded-full bg-red-500" />}
              {queued && <span className="opacity-45">{BUILDING_ICON[queued.building]}</span>}
              {queued && queuedAt === 0 && (
                <span className="absolute inset-x-1 bottom-1 h-1 rounded-full bg-slate-950/70">
                  <span className="block h-full rounded-full bg-sky-400" style={{ width: `${progress * 100}%` }} />
                </span>
              )}
            </button>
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
