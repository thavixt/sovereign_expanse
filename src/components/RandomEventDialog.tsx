import { useTranslation } from 'react-i18next'
import { BAD_EVENTS } from '../game/data/events'
import type { FleetId, PlanetId, RandomEvent, SystemId } from '../game/types'
import { formatMessage, planetName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import MerchantOfferCard from './MerchantOfferCard'

const EVENT_ICON: Record<RandomEvent, string> = {
  oreDiscovery: '⛏️',
  tradeWindfall: '💰',
  alloyCache: '🔩',
  breakthrough: '💡',
  settlers: '🏘️',
  derelictShip: '🛸',
  epidemic: '🦠',
  meteorStrike: '☄️',
  embezzlement: '🕳️',
  merchant: '🛒',
  solarFlare: '☀️',
  mutiny: '🏴',
  ancientRuins: '🏛️',
  refugees: '🧳',
  pirateRaid: '☠️',
}

/**
 * A random event that just happened to the player (it paused the game): what happened, and a
 * button to what it touched (the planet, the found ship, the research panel), if anything.
 */
export default function RandomEventDialog({ entryId }: { entryId: number }) {
  const { t } = useTranslation()
  const log = useGameStore((s) => s.game?.log)
  const planets = useGameStore((s) => s.game?.planets)
  const systems = useGameStore((s) => s.game?.systems)
  const empires = useGameStore((s) => s.game?.empires)
  const fleets = useGameStore((s) => s.game?.fleets)
  const offers = useGameStore((s) => s.game?.offers)
  const { closeRandomEvent, focusSystem, selectSystem, selectFleet, openPlanet, setResearchOpen } = useGameStore.getState()
  const entry = log?.find((e) => e.id === entryId)
  if (!entry || !planets || !systems || !empires || !fleets || !offers) return null

  const event = entry.message.key.slice('log.event.'.length) as RandomEvent
  const bad = BAD_EVENTS.includes(event)
  const params = entry.message.params ?? {}
  const planet = typeof params.planet === 'string' ? planets[params.planet as PlanetId] : undefined
  const fleet = typeof params.fleet === 'string' ? fleets[params.fleet as FleetId] : undefined
  const system = typeof params.system === 'string' ? systems[params.system as SystemId] : undefined
  // A merchant's deal, while it waits.
  const offer = event === 'merchant' ? offers.find((o) => o.id === params.offer) : undefined

  const show = (() => {
    if (event === 'breakthrough') return { label: t('randomEvent.openResearch'), go: () => setResearchOpen(true) }
    if (fleet)
      return {
        label: t(event === 'derelictShip' ? 'randomEvent.showShip' : 'randomEvent.showFleet'),
        go: () => {
          focusSystem(fleet.systemId)
          selectSystem(fleet.systemId)
          selectFleet(fleet.id)
        },
      }
    // The planet, while it still exists as the player knows it.
    if (planet?.colony)
      return {
        label: t('randomEvent.showPlanet', { planet: planetName({ systems }, planet) }),
        go: () => {
          focusSystem(planet.systemId)
          selectSystem(planet.systemId)
          openPlanet(planet.id)
        },
      }
    if (system)
      return {
        label: t('randomEvent.showSystem', { system: system.name }),
        go: () => {
          focusSystem(system.id)
          selectSystem(system.id)
        },
      }
    return null
  })()

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/50 pad-safe-4" onClick={() => closeRandomEvent(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="random-event-title"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-2xl border bg-slate-900 p-5 text-slate-200 shadow-2xl ${bad ? 'border-red-700/70' : 'border-slate-700'}`}
      >
        <header className="mb-3 flex items-center gap-3">
          <span className="text-3xl" aria-hidden="true">
            {EVENT_ICON[event]}
          </span>
          <h2 id="random-event-title" className={`flex-1 text-lg font-semibold ${bad ? 'text-red-200' : 'text-slate-100'}`}>
            {t(`randomEvent.title.${event}`)}
          </h2>
          <button type="button" onClick={() => closeRandomEvent(false)} aria-label={t('system.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>
        <p className="mb-5 text-sm text-slate-300">{formatMessage(t, entry.message, { planets, systems, empires })}</p>
        {event === 'merchant' && (
          <div className="-mt-2 mb-5">
            {offer ? <MerchantOfferCard offer={offer} onAnswered={() => closeRandomEvent(false)} /> : <p className="text-sm text-slate-400">{t('merchant.gone')}</p>}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {show && (
            <button
              type="button"
              onClick={() => {
                closeRandomEvent(false)
                show.go()
              }}
              className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 transition hover:border-slate-400 hover:text-white"
            >
              {show.label}
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => closeRandomEvent(true)}
            className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            {t(offer ? 'merchant.later' : 'randomEvent.continue')}
          </button>
        </div>
      </div>
    </div>
  )
}
