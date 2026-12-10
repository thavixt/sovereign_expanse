import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useGameStore } from '../store/gameStore'
import { AUTO_PAUSE_OPTIONS, AUTOSAVE_INTERVALS } from '../settings'
import SegmentedControl from './ui/SegmentedControl'
import Toggle from './ui/Toggle'

/** One option: its name and explanation, and its control on the right. */
function OptionRow({ id, title, hint, children }: { id: string; title: string; hint: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p id={id} className="text-sm font-medium text-slate-100">
          {title}
        </p>
        <p className="text-xs text-slate-400">{hint}</p>
      </div>
      {children}
    </li>
  )
}

/** The in-game Options dialog. Changes apply at once and are kept in the browser. */
export default function OptionsDialog() {
  const { t } = useTranslation()
  const settings = useGameStore((s) => s.settings)
  const inGame = useGameStore((s) => s.game !== null)
  const { setOptionsOpen, updateSettings, quitToMenu } = useGameStore.getState()
  const close = () => setOptionsOpen(false)

  // Esc closes it, on the start screen as in a game.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useGameStore.getState().setOptionsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 pad-safe-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-title"
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 text-slate-200 shadow-2xl"
      >
        <div>
          <header className="sticky z-10 top-0 bg-slate-950 p-4 flex flex-col gap-2  border-b border-slate-800">
            <div className='flex justify-between'>
              <h2 id="options-title" className="flex-1 text-xl font-semibold">
                {t('options.title')}
              </h2>
              <button type="button" onClick={close} aria-label={t('options.close')} className="text-slate-500 hover:text-white">
                ✕
              </button>
            </div>
            {inGame && (
              <div className="flex items-center gap-4">
                <p className="min-w-0 flex-1 text-xs text-slate-400">{t('topBar.menuHint')}</p>
                <button
                  type="button"
                  onClick={quitToMenu}
                  className="shrink-0 rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 transition hover:border-slate-400 hover:text-white"
                >
                  {t('topBar.menu')}
                </button>
              </div>
            )}
          </header>
          <ul className="divide-y divide-slate-800 p-5">
            <OptionRow id="opt-autosave" title={t('options.autosave')} hint={t('options.autosaveHint')}>
              <div className="w-40 shrink-0" role="group" aria-labelledby="opt-autosave">
                <SegmentedControl
                  value={settings.autosaveDays}
                  options={AUTOSAVE_INTERVALS.map((days) => ({ value: days, label: t('options.autosaveDays', { count: days }) }))}
                  onChange={(days) => updateSettings({ autosaveDays: days })}
                />
              </div>
            </OptionRow>
            <OptionRow id="opt-focus" title={t('options.saveOnFocusLoss')} hint={t('options.saveOnFocusLossHint')}>
              <Toggle checked={settings.saveOnFocusLoss} onChange={(v) => updateSettings({ saveOnFocusLoss: v })} label={t('options.saveOnFocusLoss')} />
            </OptionRow>
            <OptionRow id="opt-merge" title={t('options.autoMerge')} hint={t('options.autoMergeHint')}>
              <Toggle checked={settings.autoMergeFleets} onChange={(v) => updateSettings({ autoMergeFleets: v })} label={t('options.autoMerge')} />
            </OptionRow>
            <OptionRow id="opt-invade" title={t('options.autoInvade')} hint={t('options.autoInvadeHint')}>
              <Toggle checked={settings.autoInvade} onChange={(v) => updateSettings({ autoInvade: v })} label={t('options.autoInvade')} />
            </OptionRow>
            <OptionRow id="opt-sharp" title={t('options.sharpGraphics')} hint={t('options.sharpGraphicsHint')}>
              <Toggle checked={settings.sharpGraphics} onChange={(v) => updateSettings({ sharpGraphics: v })} label={t('options.sharpGraphics')} />
            </OptionRow>
            <OptionRow id="opt-battles" title={t('options.simulatedFleetBattles')} hint={t('options.simulatedFleetBattlesHint')}>
              <Toggle
                checked={settings.simulatedFleetBattles}
                onChange={(v) => updateSettings({ simulatedFleetBattles: v })}
                label={t('options.simulatedFleetBattles')}
              />
            </OptionRow>
            <OptionRow id="opt-ground" title={t('options.simulatedGroundBattles')} hint={t('options.simulatedGroundBattlesHint')}>
              <Toggle
                checked={settings.simulatedGroundBattles}
                onChange={(v) => updateSettings({ simulatedGroundBattles: v })}
                label={t('options.simulatedGroundBattles')}
              />
            </OptionRow>
            <li className="py-3">
              <p className="text-sm font-medium text-slate-100">{t('options.autoPause')}</p>
              <p className="text-xs text-slate-400">{t('options.autoPauseHint')}</p>
              <ul className="mt-2 space-y-2">
                {AUTO_PAUSE_OPTIONS.map((option) => (
                  <li key={option} className="flex items-center gap-4">
                    <span className="min-w-0 flex-1 text-sm text-slate-300">{t(`options.autoPauseEvent.${option}`)}</span>
                    <Toggle
                      checked={settings.autoPause[option]}
                      onChange={(v) => updateSettings({ autoPause: { ...settings.autoPause, [option]: v } })}
                      label={t(`options.autoPauseEvent.${option}`)}
                    />
                  </li>
                ))}
              </ul>
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
