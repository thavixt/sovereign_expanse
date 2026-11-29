import { useTranslation } from 'react-i18next'
import { SHIPS } from '../game/data/ships'
import { SHIP_TYPES, type Empire, type Planet, type ShipType } from '../game/types'
import { useGameStore } from '../store/gameStore'
import CompactQueue from './CompactQueue'
import { SHIP_ICON } from './icons'
import Cost from './ui/Cost'
import { shipsLeft } from '../game/superweapons'

interface Props {
  planet: Planet
  empire: Empire
  /** The Shipyard has a worker today. */
  working: boolean
  /** The player owns this colony. */
  editable: boolean
}

/** Ships queued by one Ctrl-click. */
const BATCH_SIZE = 5

export default function ShipyardPanel({ planet, empire, working, editable }: Props) {
  const { t } = useTranslation()
  const { issue } = useGameStore.getState()
  const queue = planet.colony!.shipQueue
  const repeat = planet.colony!.repeatShip
  const build = (ship: ShipType) => issue({ type: 'buildShip', empireId: empire.id, planetId: planet.id, ship })
  const setRepeat = (ship: ShipType | null) => issue({ type: 'setRepeatShip', empireId: empire.id, planetId: planet.id, ship })
  // Click: one ship. Ctrl/Cmd-click: five (as many as can be paid for). Shift-click: build it
  // continuously (or stop, if it already is).
  const onShipClick = (ship: ShipType, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      for (let i = 0; i < BATCH_SIZE; i++) if (!build(ship)) break
      return
    }
    if (!e.shiftKey) {
      build(ship)
      return
    }
    if (repeat === ship) {
      setRepeat(null)
      return
    }
    if (setRepeat(ship) && queue.length === 0) build(ship)
  }

  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('planet.shipyard')}</h3>
      {!working && <p className="mb-2 rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-200">{t('planet.shipyardIdle')}</p>}
      {editable && (
        <ul className="mb-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
          {SHIP_TYPES.map((ship) => {
            const def = SHIPS[ship]
            const locked = def.requires !== null && !empire.techs.includes(def.requires)
            const left = shipsLeft(empire, ship)
            return (
              <li key={ship}>
                <button
                  type="button"
                  disabled={locked || left === 0}
                  onClick={(e) => onShipClick(ship, e)}
                  title={locked ? t('planet.locked', { tech: t(`tech.${def.requires}`) }) : t('planet.shipButtonHint')}
                  aria-pressed={repeat === ship}
                  className={`relative flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition enabled:hover:border-sky-400 disabled:opacity-45 ${repeat === ship ? 'border-violet-400 bg-violet-500/10' : 'border-slate-700'}`}
                >
                  {repeat === ship && (
                    <span className="absolute top-1 right-1.5 text-xs text-violet-300" title={t('planet.repeating', { ship: t(`ship.${ship}`) })}>
                      ♾
                    </span>
                  )}
                  <span className="text-lg">{SHIP_ICON[ship]}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm">
                      {t(`ship.${ship}`)}
                      {!locked && Number.isFinite(left) && <span className="ml-1 text-xs text-fuchsia-300">{t('planet.shipsLeft', { count: left })}</span>}
                    </span>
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
      {repeat && (
        <p className="mb-2 flex items-center gap-2 rounded-md bg-violet-500/10 px-2 py-1 text-xs text-violet-200">
          <span className="flex-1">♾ {t('planet.repeating', { ship: t(`ship.${repeat}`) })}</span>
          {editable && (
            <button type="button" onClick={() => setRepeat(null)} className="rounded px-1.5 text-violet-300 hover:bg-violet-500/20 hover:text-white">
              {t('planet.stopRepeating')}
            </button>
          )}
        </p>
      )}
      {editable && <p className="mb-2 text-xs text-slate-500">{t('planet.shipButtonHint')}</p>}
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
