import { useTranslation } from 'react-i18next'
import { SHIPS } from '../game/data/ships'
import type { Planet } from '../game/types'
import { useGameStore } from '../store/gameStore'
import CompactQueue from './CompactQueue'
import { SHIP_ICON } from './icons'
import { rushControl } from './rush'

interface Props {
  planet: Planet
  /** The player owns this colony. */
  editable: boolean
}

/** A colony's ship build queue, and the ship it builds continuously (if any). */
export default function ShipQueue({ planet, editable }: Props) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { issue } = useGameStore.getState()
  const colony = planet.colony!
  const owner = colony.owner
  const repeat = colony.repeatShip

  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('planet.shipQueue')}</h3>
      {repeat && (
        <p className="mb-2 flex items-center gap-2 rounded-md bg-violet-500/10 px-2 py-1 text-xs text-violet-200">
          <span className="flex-1">♾ {t('planet.repeating', { ship: t(`ship.${repeat}`) })}</span>
          {editable && (
            <button
              type="button"
              onClick={() => issue({ type: 'setRepeatShip', empireId: owner, planetId: planet.id, ship: null })}
              className="rounded px-1.5 text-violet-300 hover:bg-violet-500/20 hover:text-white"
            >
              {t('planet.stopRepeating')}
            </button>
          )}
        </p>
      )}
      <CompactQueue
        items={colony.shipQueue.map((o) => ({
          icon: SHIP_ICON[o.ship],
          name: t(`ship.${o.ship}`),
          daysLeft: o.daysLeft,
          progress: 1 - o.daysLeft / SHIPS[o.ship].days,
        }))}
        onCancel={editable ? (index) => issue({ type: 'cancelShip', empireId: owner, planetId: planet.id, index }) : undefined}
        rush={editable && game ? rushControl(game, planet, 'ships') : undefined}
      />
    </section>
  )
}
