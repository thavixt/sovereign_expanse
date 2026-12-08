import { useTranslation } from 'react-i18next'
import { relationOf } from '../game/diplomacy/relations'
import type { EmpireId } from '../game/types'
import { useGameStore } from '../store/gameStore'

/** "War" or "Peace" next to another empire's name, with diplomacy on (nothing for the player's own, the pirates, or empires not met). */
export default function RelationBadge({ empireId }: { empireId: EmpireId }) {
  const { t } = useTranslation()
  const status = useGameStore((s) => {
    const game = s.game
    if (!game?.options.diplomacy || empireId === game.playerId) return null
    return relationOf(game, game.playerId, empireId)?.status ?? null
  })
  if (!status) return null
  return (
    <span className={`ml-1.5 rounded-full px-1.5 text-[0.7rem] font-semibold ${status === 'war' ? 'bg-red-500/20 text-red-200' : 'bg-emerald-500/20 text-emerald-200'}`}>
      {t(`diplomacy.${status}`)}
    </span>
  )
}
