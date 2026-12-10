import { useTranslation } from 'react-i18next'
import { siteOwner, siteShare } from '../game/megaprojects/sites'
import { cssColor, empireName } from '../i18n/message'
import { useGameStore } from '../store/gameStore'
import { MEGAPROJECT_ICON } from './icons'

/** Every megaproject site and machine in the galaxy; clicking one centres the map on it. Nothing while there are none. */
export default function MegaprojectList() {
  const { t } = useTranslation()
  const megaprojects = useGameStore((s) => s.game?.megaprojects)
  const planets = useGameStore((s) => s.game?.planets)
  const empires = useGameStore((s) => s.game?.empires)
  const { focusSystem, selectSystem } = useGameStore.getState()
  if (!megaprojects || !planets || !empires || megaprojects.length === 0) return null

  return (
    <ul aria-label={t('megaprojects.title')} className="pointer-events-auto shrink-0 space-y-0.5 rounded-xl border border-slate-700/70 bg-slate-900/85 p-1 text-xs text-slate-200 shadow-xl">
      {megaprojects.map((m) => {
        const owner = siteOwner({ planets }, m)
        if (!owner) return null
        const { systemId } = planets[m.planetId]
        return (
          <li key={m.planetId}>
            <button
              type="button"
              onClick={() => {
                focusSystem(systemId)
                selectSystem(systemId)
              }}
              title={empireName(t, empires[owner])}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-slate-800"
            >
              <span aria-hidden="true" style={{ color: cssColor(empires[owner].color) }}>
                {MEGAPROJECT_ICON}
              </span>
              <span className="flex-1">{t(`megaproject.${m.project}`)}</span>
              <span className="text-slate-400 tabular-nums">
                {m.finishedAt !== null ? t('megaprojects.done') : t('megaprojects.percent', { value: Math.floor(siteShare(m) * 100) })}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
