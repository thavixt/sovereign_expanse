import { useTranslation } from 'react-i18next'
import { coloniesOf } from '../game/state'
import type { Empire, Planet, PlanetId } from '../game/types'
import { planetName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { sortByKey } from '../utils'

interface Props {
  /** The colony with the Shipyard. */
  planet: Planet
  empire: Empire
}

/** Where the colony's new ships go on their own: one of the empire's other colonies, or nowhere. */
export default function RallyPointPicker({ planet, empire }: Props) {
  const { t } = useTranslation()
  const game = useGameStore((s) => s.game)
  const { issue } = useGameStore.getState()
  if (!game) return null

  const current = planet.colony!.rallyPoint
  const targets = coloniesOf(game, empire.id).filter((p) => p.systemId !== planet.systemId)
  // A rally point that is no longer one of your colonies (lost since) still shows as chosen.
  if (current && !targets.some((p) => p.id === current)) targets.push(game.planets[current])
  const options = sortByKey(
    targets.map((p) => ({ id: p.id, name: planetName(game, p) })),
    'name',
  )

  return (
    <label className="mt-2 block text-xs text-slate-400" title={t('planet.rallyHint')}>
      <span className="mb-1 block font-semibold tracking-wider text-slate-500 uppercase">{t('planet.rallyPoint')}</span>
      <select
        value={current ?? ''}
        onChange={(e) => issue({ type: 'setRallyPoint', empireId: empire.id, planetId: planet.id, target: (e.target.value || null) as PlanetId | null })}
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-200 focus:border-sky-400 focus:outline-none"
      >
        <option value="">{t('planet.rallyNone')}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  )
}
