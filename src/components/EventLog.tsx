import { useTranslation } from 'react-i18next'
import { BAD_EVENTS } from '../game/data/events'
import { dayOf } from '../game/step'
import type { LogEntry } from '../game/types'
import { formatMessage } from '../i18n/message'
import { AGENTS_STRUCK } from '../settings'
import { useGameStore } from '../store/gameStore'

/** How many of the player's latest log entries the open log shows. */
const SHOWN = 6

const WARNING_KEYS = new Set([
  'log.bankrupt',
  'log.battleLost',
  'log.colonyBesieged',
  'log.colonyBombarded',
  'log.colonyLost',
  'log.battleStarted',
  'log.enemyFleetArrived',
  'log.fleetIntercepted',
  'log.colonyUnrest',
  'log.colonySeceded',
  'log.piratesPlunder',
  'log.spiesCaught',
  'log.ourSpiesCaught',
  'log.agentsSuspected',
  'log.agentsSuspectedFrom',
  ...AGENTS_STRUCK.map((outcome) => `log.agentsStruck.${outcome}`),
  ...BAD_EVENTS.map((e) => `log.event.${e}`),
])

/**
 * The player's latest events. Collapsed, it is a small button with a badge for events not
 * seen yet, so it hardly covers the map on small screens. Clicking an event centres the
 * map on where it happened; battle results open their report.
 */
export default function EventLog() {
  const { t } = useTranslation()
  // Only what the log shows (and the names in it), so it doesn't re-render on every tick.
  const log = useGameStore((s) => s.game?.log)
  const playerId = useGameStore((s) => s.game?.playerId)
  const planets = useGameStore((s) => s.game?.planets)
  const systems = useGameStore((s) => s.game?.systems)
  const empires = useGameStore((s) => s.game?.empires)
  const open = useGameStore((s) => s.eventLogOpen)
  const seenId = useGameStore((s) => s.logSeenId)
  const { focusSystem, selectSystem, openReport, toggleEventLog } = useGameStore.getState()
  if (!log || !planets || !systems || !empires) return null
  const names = { planets, systems, empires }
  const all = log.filter((e) => e.empireId === playerId)

  if (!open) {
    const unread = all.filter((e) => e.id > seenId)
    const urgent = unread.some((e) => WARNING_KEYS.has(e.message.key))
    return (
      <button
        type="button"
        onClick={toggleEventLog}
        aria-expanded={false}
        title={t('log.show')}
        className="pointer-events-auto flex items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/85 py-1.5 pr-2.5 pl-3 text-sm text-slate-300 shadow-xl hover:text-white"
      >
        <span aria-hidden="true">📜</span>
        {t('log.title')}
        {unread.length > 0 && (
          <span
            className={`min-w-5 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums ${urgent ? 'bg-red-500 text-white' : 'bg-sky-500 text-slate-950'}`}
            aria-label={t('log.unread', { count: unread.length })}
          >
            {unread.length}
          </span>
        )}
      </button>
    )
  }

  const entries = all.slice(-SHOWN)
  const onEntry = (entry: LogEntry) => {
    if (entry.systemId) {
      focusSystem(entry.systemId)
      selectSystem(entry.systemId)
    }
    const report = entry.message.params?.report
    if (typeof report === 'number') openReport(report)
  }

  return (
    <section
      aria-label={t('log.title')}
      className="pointer-events-auto w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700/70 bg-slate-900/85 text-sm shadow-xl"
    >
      <header className="flex items-center justify-between border-b border-slate-700/60 py-1 pr-1 pl-3">
        <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">{t('log.title')}</h2>
        <button
          type="button"
          onClick={toggleEventLog}
          aria-expanded={true}
          title={t('log.hideHint')}
          className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          {t('log.hide')} <span aria-hidden="true">▾</span>
        </button>
      </header>
      {entries.length === 0 ? (
        <p className="px-3 py-2 text-xs text-slate-500">{t('log.empty')}</p>
      ) : (
        <ol className="max-h-[40dvh] space-y-0.5 overflow-y-auto p-1.5">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                disabled={!entry.systemId}
                onClick={() => onEntry(entry)}
                title={typeof entry.message.params?.report === 'number' ? t('log.viewReport') : undefined}
                className="flex w-full gap-2 rounded-md px-2 py-1 text-left text-slate-300 enabled:hover:bg-slate-800 enabled:hover:text-white"
              >
                <span className="shrink-0 text-xs leading-5 text-slate-500 tabular-nums">{t('log.day', { day: dayOf(entry.tick) })}</span>
                <span className={WARNING_KEYS.has(entry.message.key) ? 'text-red-300' : ''}>{formatMessage(t, entry.message, names)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
