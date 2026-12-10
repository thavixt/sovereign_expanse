import { useTranslation } from 'react-i18next'
import { siteAt, siteShare } from '../game/megaprojects/sites'
import type { GameState, PlanetId } from '../game/types'
import { MEGAPROJECT_ICON } from './icons'

/** "◈ Lightspeed Travel: 40%" for a planet with a megaproject, otherwise nothing. */
export default function MegaprojectLabel({ game, planetId }: { game: GameState; planetId: PlanetId }) {
  const { t } = useTranslation()
  const site = siteAt(game, planetId)
  if (!site) return null
  return (
    <span className="block text-xs font-semibold text-amber-300">
      <span aria-hidden="true">{MEGAPROJECT_ICON}</span> {t(`megaproject.${site.project}`)}:{' '}
      {site.finishedAt !== null ? t('megaprojects.done') : t('megaprojects.percent', { value: Math.floor(siteShare(site) * 100) })}
    </span>
  )
}
