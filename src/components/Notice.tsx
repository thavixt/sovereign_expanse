import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMessage } from '../i18n/message'
import { useGameStore } from '../store/gameStore'

const SHOW_MS = 3500

/** Why the last order was rejected; disappears after a few seconds. */
export default function Notice() {
  const { t } = useTranslation()
  const notice = useGameStore((s) => s.notice)
  const planets = useGameStore((s) => s.game?.planets)
  const systems = useGameStore((s) => s.game?.systems)
  const empires = useGameStore((s) => s.game?.empires)
  const dismiss = useGameStore((s) => s.dismissNotice)

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(dismiss, SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [notice, dismiss])

  if (!notice || !planets || !systems || !empires) return null
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center px-4">
      <button
        type="button"
        onClick={dismiss}
        title={t('notice.dismiss')}
        className="pointer-events-auto rounded-lg border border-red-400/50 bg-slate-900/35 px-4 py-2 text-sm text-red-200 shadow-xl"
      >
        {formatMessage(t, notice.message, { planets, systems, empires })}
      </button>
    </div>
  )
}
