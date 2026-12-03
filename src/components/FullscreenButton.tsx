import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { canFullscreen, isFullscreen, isInstalledApp, onFullscreenChange, toggleFullscreen } from '../fullscreen'

/** Enters or leaves fullscreen. Hidden in the installed app and where fullscreen is unavailable. */
export default function FullscreenButton({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const fullscreen = useSyncExternalStore(onFullscreenChange, isFullscreen)
  if (isInstalledApp() || !canFullscreen()) return null

  const label = fullscreen ? t('start.exitFullscreen') : t('start.fullscreen')
  return (
    <button
      type="button"
      onClick={() => void toggleFullscreen()}
      aria-label={label}
      title={label}
      className={`rounded-lg border border-slate-600 bg-slate-900/70 p-2 text-slate-300 hover:border-slate-400 hover:text-white ${className}`}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {fullscreen ? (
          <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
        ) : (
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        )}
      </svg>
    </button>
  )
}
