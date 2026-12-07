import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ColonyRules from './ColonyRules'
import CombatRules from './CombatRules'
import DiplomacyRules from './DiplomacyRules'
import ControlsRules from './ControlsRules'
import EconomyRules from './EconomyRules'
import FleetRules from './FleetRules'
import OverviewRules from './OverviewRules'
import ResearchRules from './ResearchRules'

const TABS = {
  overview: OverviewRules,
  economy: EconomyRules,
  research: ResearchRules,
  colonies: ColonyRules,
  fleets: FleetRules,
  combat: CombatRules,
  diplomacy: DiplomacyRules,
  controls: ControlsRules,
} as const
type Tab = keyof typeof TABS
const TAB_IDS = Object.keys(TABS) as Tab[]

/** "How to play": the rules, resources, research and the flow of a game, in tabs. */
export default function RulesModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('overview')
  const Content = TABS[tab]

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 pad-safe-0 sm:pad-safe-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full flex-col overflow-hidden border-slate-700 bg-slate-900 text-slate-200 shadow-2xl sm:h-auto sm:max-h-[85dvh] sm:max-w-2xl sm:rounded-2xl sm:border"
      >
        <header className="flex items-center gap-3 border-b border-slate-700/70 px-5 py-4">
          <h2 id="rules-title" className="flex-1 text-xl font-semibold text-sky-300">
            {t('rules.title')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('rules.close')} className="text-slate-500 hover:text-white">
            ✕
          </button>
        </header>

        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-700/70 px-3 py-2" aria-label={t('rules.title')}>
          {TAB_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={(e) => {
                setTab(id)
                // On narrow screens the tab row scrolls: keep the chosen tab fully in view.
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }}
              aria-current={tab === id ? 'page' : undefined}
              className={`shrink-0 rounded-md px-3 py-1.5 text-sm transition ${tab === id ? 'bg-sky-500/20 text-sky-200' : 'text-slate-400 hover:text-white'}`}
            >
              {t(`rules.tabs.${id}`)}
            </button>
          ))}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <Content />
        </div>
      </div>
    </div>
  )
}
