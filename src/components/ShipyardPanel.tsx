import { useTranslation } from 'react-i18next'
import { damageBonuses, SHIPS } from '../game/data/ships'
import { SHIP_TYPES, type Empire, type Planet, type ShipType } from '../game/types'
import { useGameStore } from '../store/gameStore'
import { SHIP_ICON } from './icons'
import { priceFor } from '../game/economy/money'
import Cost from './ui/Cost'
import { shipsLeft } from '../game/combat/superweapons'
import RallyPointPicker from './RallyPointPicker'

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

/** Where the ship list was last scrolled to, kept while the app runs (UI only, never saved). */
let shipListScroll = 0
const restoreShipListScroll = (list: HTMLUListElement | null) => {
  if (list) list.scrollTop = shipListScroll
}

export default function ShipyardPanel({ planet, empire, working, editable }: Props) {
  const { t } = useTranslation()
  const { issue } = useGameStore.getState()
  const queue = planet.colony!.shipQueue
  const repeat = planet.colony!.repeatShip
  const build = (ship: ShipType) => issue({ type: 'buildShip', empireId: empire.id, planetId: planet.id, ship })
  const setRepeat = (ship: ShipType | null) => issue({ type: 'setRepeatShip', empireId: empire.id, planetId: planet.id, ship })
  // Five (as many as can be paid for), and continuous building on or off. Each has its own
  // button (for touch screens); Ctrl/Cmd- and Shift-click on a ship do the same.
  const buildBatch = (ship: ShipType) => {
    for (let i = 0; i < BATCH_SIZE; i++) if (!build(ship)) break
  }
  const toggleRepeat = (ship: ShipType) => {
    if (repeat === ship) {
      setRepeat(null)
      return
    }
    if (setRepeat(ship) && queue.length === 0) build(ship)
  }
  const onShipClick = (ship: ShipType, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) buildBatch(ship)
    else if (e.shiftKey) toggleRepeat(ship)
    else build(ship)
  }
  const sideButton = 'w-9 shrink-0 rounded-lg border text-sm transition enabled:hover:border-sky-400 disabled:opacity-45'

  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('planet.shipyard')}</h3>
      {!working && <p className="mb-2 rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-200">{t('planet.shipyardIdle')}</p>}
      {editable && (
        <ul
          ref={restoreShipListScroll}
          onScroll={(e) => (shipListScroll = e.currentTarget.scrollTop)}
          className="mb-2 grid max-h-120 grid-cols-1 gap-1 overflow-y-auto"
        >
          {SHIP_TYPES.map((ship) => {
            const def = SHIPS[ship]
            const locked = def.requires !== null && !empire.techs.includes(def.requires)
            const left = shipsLeft(empire, ship)
            return (
              <li key={ship} className="flex gap-1">
                <button
                  type="button"
                  disabled={locked || left === 0}
                  onClick={(e) => onShipClick(ship, e)}
                  title={locked ? t('planet.locked', { tech: t(`tech.${def.requires}`) }) : t('planet.shipButtonHint')}
                  className={`relative flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition enabled:hover:border-sky-400 disabled:opacity-45 ${repeat === ship ? 'border-violet-400 bg-violet-500/10' : 'border-slate-700'}`}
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
                      <Cost {...priceFor(empire, def)} days={def.days} have={empire} />
                    )}
                    <span className="block truncate text-xs text-slate-400">
                      {[t(`shipClass.${def.size}`), ...damageBonuses(ship).map(({ target, value }) => t('shipClass.bonus', { value, target: t(`shipClass.target.${target}`) }))].join(' · ')}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  disabled={locked || left === 0}
                  onClick={() => buildBatch(ship)}
                  aria-label={t('planet.buildFive', { ship: t(`ship.${ship}`) })}
                  title={t('planet.buildFive', { ship: t(`ship.${ship}`) })}
                  className={`${sideButton} border-slate-700 text-slate-300`}
                >
                  ×5
                </button>
                <button
                  type="button"
                  disabled={locked || (left === 0 && repeat !== ship)}
                  onClick={() => toggleRepeat(ship)}
                  aria-pressed={repeat === ship}
                  aria-label={t('planet.buildContinuously', { ship: t(`ship.${ship}`) })}
                  title={t('planet.buildContinuously', { ship: t(`ship.${ship}`) })}
                  className={`${sideButton} ${repeat === ship ? 'border-violet-400 bg-violet-500/20 text-violet-200' : 'border-slate-700 text-slate-300'}`}
                >
                  ♾
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {editable && <p className="text-xs text-slate-500">{t('planet.shipButtonHint')}</p>}
      {editable && <RallyPointPicker planet={planet} empire={empire} />}
    </section>
  )
}
