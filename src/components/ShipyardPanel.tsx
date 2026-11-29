import { useTranslation } from 'react-i18next'
import { SHIPS } from '../game/data/ships'
import { SHIP_TYPES, type Empire, type Planet, type ShipType } from '../game/types'
import { useGameStore } from '../store/gameStore'
import CompactQueue from './CompactQueue'
import { SHIP_ICON } from './icons'
import Cost from './ui/Cost'

interface Props {
  planet: Planet
  empire: Empire
  /** The Shipyard has a worker today. */
  working: boolean
  /** The player owns this colony. */
  editable: boolean
}

export default function ShipyardPanel({ planet, empire, working, editable }: Props) {
  const { t } = useTranslation()
  const { issue } = useGameStore.getState()
  const queue = planet.colony!.shipQueue
  const build = (ship: ShipType) => issue({ type: 'buildShip', empireId: empire.id, planetId: planet.id, ship })

  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('planet.shipyard')}</h3>
      {!working && <p className="mb-2 rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-200">{t('planet.shipyardIdle')}</p>}
      {editable && (
        <ul className="mb-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
          {SHIP_TYPES.map((ship) => {
            const def = SHIPS[ship]
            const locked = def.requires !== null && !empire.techs.includes(def.requires)
            return (
              <li key={ship}>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => build(ship)}
                  title={locked ? t('planet.locked', { tech: t(`tech.${def.requires}`) }) : undefined}
                  className="flex w-full items-center gap-2 rounded-lg border border-slate-700 px-2 py-1.5 text-left transition enabled:hover:border-sky-400 disabled:opacity-45"
                >
                  <span className="text-lg">{SHIP_ICON[ship]}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{t(`ship.${ship}`)}</span>
                    {locked ? (
                      <span className="block text-xs text-slate-500">{t('planet.locked', { tech: t(`tech.${def.requires}`) })}</span>
                    ) : (
                      <Cost credits={def.credits} alloys={def.alloys} days={def.days} have={empire} />
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <CompactQueue
        items={queue.map((o) => ({
          icon: SHIP_ICON[o.ship],
          name: t(`ship.${o.ship}`),
          daysLeft: o.daysLeft,
          progress: 1 - o.daysLeft / SHIPS[o.ship].days,
        }))}
        onCancel={editable ? (index) => issue({ type: 'cancelShip', empireId: empire.id, planetId: planet.id, index }) : undefined}
      />
    </section>
  )
}
