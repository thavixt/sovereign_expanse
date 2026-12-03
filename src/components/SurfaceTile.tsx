import { useDndContext, useDroppable } from '@dnd-kit/core'
import { BUILDINGS } from '../game/data/buildings'
import type { BuildingType, Tile } from '../game/types'
import type { SurfaceTool } from './BuildPalette'
import { BUILDING_ICON, TERRAIN_CLASS } from './icons'

interface Props {
  tile: Tile
  index: number
  /** What the tile holds, for its label (see SurfaceGrid). */
  description: string
  /** Its building is not working today (no worker). */
  idle: boolean
  /** Its building gets its adjacency bonus (ADJACENCY). */
  bonus: boolean
  /** Construction queued on it, and whether it is the one being built now. */
  queued: { building: BuildingType; daysLeft: number; first: boolean } | null
  /** Omitted for planets the player can't build on: the tile is then inert. */
  onClick?: () => void
  onHover: () => void
  /** Whether dropping a dragged tool here would work. */
  canDrop?: (tool: Exclude<SurfaceTool, null>, tile: number) => boolean
}

/** One surface tile: a button to click, and a drop target for tools dragged from the build palette. */
export default function SurfaceTile({ tile, index, description, idle, bonus, queued, onClick, onHover, canDrop }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id: `tile-${index}`, data: { tile: index }, disabled: !onClick })
  const { active } = useDndContext()
  const dragged = active?.data.current?.tool as Exclude<SurfaceTool, null> | undefined
  // While a tool is dragged: tiles that would take it are outlined, the one under it ringed (red if it wouldn't).
  const valid = dragged && canDrop ? canDrop(dragged, index) : false
  const dropClass = !dragged ? '' : isOver ? (valid ? 'ring-2 ring-sky-300' : 'ring-2 ring-red-400') : valid ? 'ring-1 ring-sky-400/50' : ''
  const progress = queued?.first ? 1 - queued.daysLeft / BUILDINGS[queued.building].days : 0

  return (
    <button
      ref={setNodeRef}
      type="button"
      title={description}
      aria-label={description}
      disabled={!onClick}
      onClick={onClick}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onHover()}
      className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-md border text-2xl transition enabled:hover:brightness-125 disabled:cursor-default ${TERRAIN_CLASS[tile.terrain]} ${queued ? 'border-dashed border-sky-400/70' : ''} ${dropClass}`}
    >
      {tile.building && <span className={idle ? 'opacity-35 grayscale' : ''}>{BUILDING_ICON[tile.building]}</span>}
      {idle && <span className="absolute top-1 right-1 size-2 rounded-full bg-red-500" />}
      {bonus && !idle && <span className="absolute top-0.5 left-1 text-xs leading-none text-amber-300" aria-hidden="true">✦</span>}
      {queued && <span className="opacity-45">{BUILDING_ICON[queued.building]}</span>}
      {queued?.first && (
        <span className="absolute inset-x-1 bottom-1 h-1 rounded-full bg-slate-950/70">
          <span className="block h-full rounded-full bg-sky-400" style={{ width: `${progress * 100}%` }} />
        </span>
      )}
    </button>
  )
}
