import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SYSTEM_COUNT } from '../game/data/galaxy'
import { DEFAULT_RIVALS_BY_SIZE, EMPIRE_COLORS, EMPIRE_NAME_MAX, MAX_RIVALS, MAX_RIVALS_BY_SIZE, MIN_RIVALS } from '../game/data/empires'
import { DIFFICULTIES, GALAXY_SIZES } from '../game/types'
import { cssColor } from '../i18n/message'
import { loadSavedGame, loadStartOptions, saveStartOptions, type StartOptions } from '../persistence'
import { useGameStore } from '../store/gameStore'
import ContinueCard from './ContinueCard'
import FullscreenButton from './FullscreenButton'
import OptionsDialog from './OptionsDialog'
import RulesModal from './rules/RulesModal'
import StarfieldBackground from './StarfieldBackground'
import SegmentedControl from './ui/SegmentedControl'
import Toggle from './ui/Toggle'

// The UI may use Math.random(); the simulation only sees the resulting seed string.
const randomSeed = () => Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0')

const RIVAL_COUNTS = Array.from({ length: MAX_RIVALS - MIN_RIVALS + 1 }, (_, i) => MIN_RIVALS + i)

export default function StartScreen() {
  const { t } = useTranslation()
  const newGame = useGameStore((s) => s.newGame)
  const optionsOpen = useGameStore((s) => s.optionsOpen)
  const setOptionsOpen = useGameStore((s) => s.setOptionsOpen)
  // Everything but the seed is remembered between visits.
  const [options, setOptions] = useState(loadStartOptions)
  const { empireName, empireColor, galaxySize, rivals, difficulty, randomEvents, diplomacy, megaprojects } = options
  const change = (changes: Partial<StartOptions>) => {
    const next = { ...options, ...changes }
    setOptions(next)
    saveStartOptions(next)
  }
  const [seed, setSeed] = useState(randomSeed)
  // Read once when the start screen opens (quitting to the menu saves first).
  const [saved] = useState(loadSavedGame)
  const [rulesOpen, setRulesOpen] = useState(false)
  const closeRules = () => setRulesOpen(false)

  const start = (e: React.FormEvent) => {
    e.preventDefault()
    newGame({ ...options, seed: seed.trim() || randomSeed() })
  }

  const label = 'mb-1.5 block text-xs font-semibold tracking-wider text-slate-400 uppercase'

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-slate-950 pad-safe-8 md:pad-safe-4 text-slate-100">
      <StarfieldBackground />
      {/* The blue glow from the top, over the stars. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgb(12_74_110/0.75)_0%,transparent_60%)]" />
      <p
        className="fixed inset-x-0 left-0 top-0 pad-safe-2 text-xs text-slate-500 tabular-nums"
        title={t('start.builtAt', { date: new Date(__BUILD_TIME__).toLocaleString() })}
      >
        {t('start.version', { version: __APP_VERSION__ })}
      </p>
      <div className="fixed right-0 top-0 z-10 pad-safe-2">
        <FullscreenButton />
      </div>
      <form onSubmit={start} className="relative w-full max-w-md space-y-5 rounded-2xl md:max-w-4xl md:space-y-4 border border-slate-700/70 bg-slate-900/85 p-7 md:p-5 shadow-2xl">
        {/* Beside each other in the wide layout, to save height. */}
        <header className="text-center md:flex md:items-center md:justify-between md:gap-4 md:text-left">
          <div>
            <h1 className="text-3xl font-bold tracking-wide text-sky-300">{t('app.title')}</h1>
            <p className="mt-1 text-sm text-slate-400">{t('app.tagline')}</p>
          </div>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="mt-3 shrink-0 rounded-full md:mt-0 border border-sky-500/40 px-3 py-1 text-sm text-sky-300 hover:border-sky-400 hover:bg-sky-500/10"
          >
            📖 {t('rules.open')}
          </button>
        </header>

        {saved && (
          <>
            <ContinueCard saved={saved} />
            <h2 className="border-t border-slate-700/70 pt-4 md:border-0 md:pt-0 text-sm font-semibold text-slate-300">{t('start.newGame')}</h2>
          </>
        )}

        {/* Two columns where there is room, so the form fits the screen's height. */}
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          <div className="space-y-5 md:space-y-4">
            <div>
              <label htmlFor="empire-name" className={label}>
                {t('start.empireName')}
              </label>
              <input
                id="empire-name"
                value={empireName}
                maxLength={EMPIRE_NAME_MAX}
                onChange={(e) => change({ empireName: e.target.value })}
                placeholder={t('start.empireNamePlaceholder')}
                className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <span className={label}>{t('start.color')}</span>
              <div className="flex flex-wrap gap-2.5">
                {EMPIRE_COLORS.map((color, i) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={t('start.colorOption', { index: i + 1 })}
                    aria-pressed={color === empireColor}
                    onClick={() => change({ empireColor: color })}
                    className={`size-6 rounded-full ring-offset-2 ring-offset-slate-900 transition ${color === empireColor ? 'ring-2 ring-white' : 'opacity-70 hover:opacity-100'}`}
                    style={{ backgroundColor: cssColor(color) }}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className={label}>{t('start.galaxySize')}</span>
              <SegmentedControl
                value={galaxySize}
                options={GALAXY_SIZES.map((size) => ({
                  value: size,
                  label: t(`galaxySize.${size}`),
                  hint: t('galaxySize.systems', { count: SYSTEM_COUNT[size] }),
                }))}
                // Each size comes with its usual number of rivals (still changeable).
                onChange={(size) => change({ galaxySize: size, rivals: DEFAULT_RIVALS_BY_SIZE[size] })}
              />
            </div>

            <div>
              <span className={label}>{t('start.rivals')}</span>
              <SegmentedControl
                value={rivals}
                options={RIVAL_COUNTS.map((n) => {
                  const tooMany = n > MAX_RIVALS_BY_SIZE[galaxySize]
                  return { value: n, label: String(n), disabled: tooMany, title: tooMany ? t('start.tooManyRivals') : undefined }
                })}
                onChange={(n) => change({ rivals: n })}
              />
            </div>
          </div>

          <div className="space-y-5 md:space-y-4">
            <div>
              <span className={label}>{t('start.difficulty')}</span>
              <SegmentedControl
                value={difficulty}
                options={DIFFICULTIES.map((d) => ({ value: d, label: t(`difficulty.${d}`) }))}
                onChange={(d) => change({ difficulty: d })}
              />
            </div>

            <div>
              <label htmlFor="seed" className={label}>
                {t('start.seed')}
              </label>
              <div className="flex gap-2">
                <input
                  id="seed"
                  value={seed}
                  maxLength={40}
                  onChange={(e) => setSeed(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 font-mono text-slate-100 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSeed(randomSeed())}
                  className="rounded-lg border border-slate-600 px-3 text-sm text-slate-300 hover:border-slate-400 hover:text-white"
                >
                  {t('start.randomSeed')}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-sm text-slate-200">{t('start.randomEvents')}</span>
                <span className="block text-xs text-slate-400">{t('start.randomEventsHint')}</span>
              </span>
              <Toggle checked={randomEvents} onChange={(on) => change({ randomEvents: on })} label={t('start.randomEvents')} />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-sm text-slate-200">{t('start.diplomacy')}</span>
                <span className="block text-xs text-slate-400">{t('start.diplomacyHint')}</span>
              </span>
              <Toggle checked={diplomacy} onChange={(on) => change({ diplomacy: on })} label={t('start.diplomacy')} />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-sm text-slate-200">{t('start.megaprojects')}</span>
                <span className="block text-xs text-slate-400">{t('start.megaprojectsHint')}</span>
              </span>
              <Toggle checked={megaprojects} onChange={(on) => change({ megaprojects: on })} label={t('start.megaprojects')} />
            </div>
          </div>
        </div>

        <div className="flex justify-between mt-8">
          <button
            type="button"
            onClick={() => setOptionsOpen(true)}
            className="rounded-lg border border-slate-600 p-4 text-sm text-slate-300 hover:border-slate-400 hover:text-white"
          >
            <span aria-hidden="true">⚙</span> {t('start.options')}
          </button>
          <button
            type="submit"
            className="rounded-lg bg-sky-500 p-4 font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            {t('start.begin')}
          </button>
        </div>
      </form>
      {rulesOpen && <RulesModal onClose={closeRules} />}
      {optionsOpen && <OptionsDialog />}
    </div>
  )
}
