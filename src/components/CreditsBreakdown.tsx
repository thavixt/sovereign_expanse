import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'
import { ADMINISTRATION, ALLOYS_PER_CREDIT } from '../game/data/economy'
import { paysInAlloys } from '../game/economy/money'
import { empireReport } from '../game/economy/economy'
import { formatRate } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { CREDITS_ICON } from './icons'
import Resource from './ui/Resource'

/**
 * The credits in the top bar. A click or tap opens where the day's credits come from and go
 * to (tax, buildings, upkeep, administration, spies): a popover rather than a tooltip, which
 * touch screens don't have.
 */
export default function CreditsBreakdown() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const credits = useGameStore((s) => (s.game ? s.game.empires[s.game.playerId].credits : 0))
  // Numbers only, so the bar re-renders when they change, not on every tick.
  const r = useGameStore(
    useShallow((s) => {
      if (!s.game) return { net: 0, tax: 0, buildings: 0, trade: 0, buildingUpkeep: 0, shipUpkeep: 0, administration: 0, espionage: 0, inAlloys: false, mined: 0 }
      const report = empireReport(s.game, s.game.playerId)
      const inAlloys = paysInAlloys(s.game.empires[s.game.playerId])
      return {
        inAlloys,
        mined: report.production.alloys,
        net: inAlloys ? report.alloys : report.credits,
        tax: report.tax,
        buildings: report.production.credits,
        trade: report.trade,
        buildingUpkeep: report.buildingUpkeep,
        shipUpkeep: report.shipUpkeep,
        administration: report.administration,
        espionage: report.espionage,
      }
    }),
  )
  // Cryptocurrency: the credits are frozen, and what would be credits is alloys.
  const credit = (value: number) => (r.inAlloys ? value * ALLOYS_PER_CREDIT : value)
  const inCredits: [string, number][] = [
    [t('credits.tax'), r.tax],
    [t('credits.buildings'), r.buildings],
    ...(r.trade > 0 ? [[t('credits.trade'), r.trade] as [string, number]] : []),
    [t('credits.buildingUpkeep'), -r.buildingUpkeep],
    [t('credits.shipUpkeep'), -r.shipUpkeep],
    [t('credits.administration'), -r.administration],
    ...(r.espionage > 0 ? [[t('credits.espionage'), -r.espionage] as [string, number]] : []),
  ]
  const rows: [string, number][] = [...(r.inAlloys ? [[t('credits.mines'), r.mined] as [string, number]] : []), ...inCredits.map(([name, value]) => [name, credit(value)] as [string, number])]

  const title = t(r.inAlloys ? 'credits.titleAlloys' : 'credits.title')

  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="-my-1 rounded-md px-1.5 py-1 hover:bg-slate-800">
        {r.inAlloys ? (
          <span className="text-slate-500" title={t('credits.frozen')}>
            <span role="img" aria-label={t('credits.frozen')} className="opacity-60 grayscale">
              {CREDITS_ICON}
            </span>{' '}
            {Math.floor(credits)}
          </span>
        ) : (
          <Resource icon={CREDITS_ICON} name={t('topBar.credits')} value={credits} rate={r.net} />
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={title}
          className="absolute top-full left-0 z-30 mt-2 w-60 rounded-lg border border-slate-700/70 bg-slate-900/95 p-3 text-xs shadow-xl"
        >
          <h3 className="mb-2 font-semibold tracking-wider text-slate-400 uppercase">{title}</h3>
          {r.inAlloys && <p className="mb-2 text-slate-400">{t('credits.frozen')}</p>}
          <dl className="space-y-1">
            {rows.map(([name, value]) => (
              <div key={name} className="flex justify-between gap-3">
                <dt className="text-slate-300">{name}</dt>
                <dd className={`tabular-nums ${value < 0 ? 'text-red-300' : value > 0 ? 'text-emerald-300' : 'text-slate-500'}`}>{formatRate(value)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3 border-t border-slate-700/70 pt-1 font-semibold">
              <dt>{t('credits.net')}</dt>
              <dd className={`tabular-nums ${r.net < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{formatRate(r.net)}</dd>
            </div>
          </dl>
          {r.administration > 0 && <p className="mt-2 text-slate-400">{t('credits.administrationHint', { free: ADMINISTRATION.freeColonies })}</p>}
        </div>
      )}
    </span>
  )
}
