import { useTranslation } from 'react-i18next'
import { INTEL_LEVELS, SPY_FUNDINGS } from '../game/data/espionage'
import { empireReport } from '../game/economy/economy'
import { dailyCost } from '../game/economy/money'
import { intelLevel, networkCost } from '../game/espionage/networks'
import type { EmpireId, GameState } from '../game/types'
import { formatRate } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import SpyMissions from './SpyMissions'
import FundingButtons from './ui/FundingButtons'

interface Props {
  game: GameState
  /** The empire spied on. */
  target: EmpireId
}

/** The player's spy network on an empire: its strength, its funding, and the finances it reveals. */
export default function IntelSection({ game, target }: Props) {
  const { t } = useTranslation()
  const { issue } = useGameStore.getState()
  const me = game.playerId
  const network = game.empires[me].networks[target]
  const strength = network?.strength ?? 0
  const level = intelLevel(network)
  const empire = game.empires[target]

  return (
    <section className="mt-3 rounded-lg border border-slate-700/70 bg-slate-900/40 px-3 py-2 text-sm">
      <div className="flex justify-between gap-3">
        <h3 className="text-slate-400">
          <span aria-hidden="true">🕵️</span> {t('espionage.title')}
        </h3>
        <span className="tabular-nums">{t('espionage.strength', { value: Math.floor(strength) })}</span>
      </div>
      <div
        role="progressbar"
        aria-label={t('espionage.title')}
        aria-valuenow={Math.floor(strength)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="relative mt-1 h-1.5 rounded-full bg-slate-700"
      >
        <div className="h-full rounded-full bg-violet-400" style={{ width: `${strength}%` }} />
        {INTEL_LEVELS.map((from) => (
          <span key={from} className="absolute inset-y-0 w-0.5 bg-slate-950" style={{ left: `${from}%` }} />
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-400">
        {t(`espionage.level.${level}`)}
        {level < INTEL_LEVELS.length && ` ${t(`espionage.next.${level + 1}`, { strength: INTEL_LEVELS[level] })}`}
      </p>
      {level >= 1 && (
        <p className="mt-1 text-xs text-slate-200">
          {t('espionage.finances', {
            credits: Math.floor(empire.credits),
            rate: formatRate(empireReport(game, target).credits),
            alloys: Math.floor(empire.alloys),
            techs: empire.techs.length,
          })}{' '}
          {empire.researching ? t('espionage.researching', { tech: t(`tech.${empire.researching}`) }) : t('espionage.noResearch')}
        </p>
      )}
      <FundingButtons
        label={t('espionage.funding')}
        value={network?.funding ?? 'none'}
        costs={SPY_FUNDINGS.map((f) => dailyCost(game.empires[me], networkCost(game, target, f)))}
        onChange={(funding) => issue({ type: 'fundNetwork', empireId: me, target, funding })}
      />
      {network && <SpyMissions game={game} target={target} />}
    </section>
  )
}
