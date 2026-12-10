import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AGITATION_DAYS, MISSIONS, SPY_MISSIONS, type SpyMission } from '../game/data/espionage'
import { creditPrice, paysInAlloys } from '../game/economy/money'
import { missionBlocker, missionCost, missionOdds } from '../game/espionage/missions'
import { coloniesOf } from '../game/state'
import type { EmpireId, GameState, PlanetId } from '../game/types'
import { formatMessage, planetName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'

interface Props {
  game: GameState
  /** The empire spied on. */
  target: EmpireId
}

const percent = (chance: number) => Math.round(chance * 100)

/**
 * The missions the player's network on an empire can run. Those on a colony first ask which
 * (of the ones in sight); each needs a second click to confirm.
 */
export default function SpyMissions({ game, target }: Props) {
  const { t } = useTranslation()
  const { issue } = useGameStore.getState()
  const [mission, setMission] = useState<SpyMission | null>(null)
  // The colony clicked once (a second click confirms).
  const [arming, setArming] = useState<PlanetId | null>(null)
  const me = game.playerId
  const colonies = coloniesOf(game, target).filter((p) => game.empires[me].knowledge[p.systemId] === 'visible')

  const pick = (m: SpyMission | null) => {
    setMission(m)
    setArming(null)
  }
  const run = (m: SpyMission, planetId?: PlanetId) => {
    issue({ type: 'spyMission', empireId: me, target, mission: m, planetId })
    pick(null)
  }
  const button = 'rounded-lg border px-3 py-1.5 text-xs transition disabled:opacity-45'
  const armed = 'border-red-400 bg-red-900/60 text-red-100'
  const idle = 'border-violet-600/70 text-violet-200 enabled:hover:border-violet-400'

  return (
    <details className="mt-2">
      <summary className="cursor-pointer list-none text-xs text-slate-400">{t('espionage.missions')} ▸</summary>
      <ul className="mt-1 space-y-2">
        {SPY_MISSIONS.map((m) => {
          const blocker = missionBlocker(game, me, target, m)
          const odds = missionOdds(game, me, target, m)
          const chosen = mission === m && !blocker
          const price = creditPrice(game.empires[me], missionCost(game, me, m))
          const onColony = m !== 'stealResearch'
          return (
            <li key={m} className="rounded-md bg-slate-800/50 px-2 py-1.5 text-xs">
              <div className="flex items-start gap-3">
                <div className="flex-1">
                  <p>{t(`espionage.missionHint.${m}`, { days: AGITATION_DAYS })}</p>
                  <p className="text-slate-400">
                    {t(paysInAlloys(game.empires[me]) ? 'espionage.missionCostAlloys' : 'espionage.missionCost', { strength: MISSIONS[m].uses, ...price })} ·{' '}
                    {blocker
                      ? formatMessage(t, blocker, game)
                      : t('espionage.missionOdds', { success: percent(odds.success), caught: percent(odds.caught) })}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={blocker !== null}
                  aria-expanded={onColony ? chosen : undefined}
                  onClick={() => {
                    if (onColony) pick(chosen ? null : m)
                    else if (chosen) run(m)
                    else pick(m)
                  }}
                  className={`${button} ${chosen && !onColony ? armed : idle}`}
                >
                  {chosen && !onColony ? t('espionage.confirm') : t(`espionage.mission.${m}`)}
                </button>
              </div>
              {chosen && onColony && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-slate-400">{colonies.length > 0 ? t('espionage.chooseColony') : t('espionage.noColonies')}</span>
                  {colonies.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => (arming === p.id ? run(m, p.id) : setArming(p.id))}
                      className={`${button} ${arming === p.id ? armed : idle}`}
                    >
                      {arming === p.id ? t('espionage.confirm') : planetName(game, p)}
                    </button>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
