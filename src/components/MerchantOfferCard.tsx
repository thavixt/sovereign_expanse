import { useTranslation } from 'react-i18next'
import { cantPay, paysInAlloys } from '../game/economy/money'
import { offerCost, offerDaysLeft } from '../game/events/merchants'
import type { TradeOffer } from '../game/types'
import { useGameStore } from '../store/gameStore'
import { ALLOYS_ICON, CREDITS_ICON, SHIP_ICON } from './icons'

interface Props {
  offer: TradeOffer
  /** Called after the deal is taken or declined (e.g. to close a dialog). */
  onAnswered?: () => void
}

/** A merchant's deal: what it gives, what it costs, how long it stays, and Accept / Decline. */
export default function MerchantOfferCard({ offer, onAnswered }: Props) {
  const { t } = useTranslation()
  const tick = useGameStore((s) => s.game?.tick ?? 0)
  const empire = useGameStore((s) => s.game?.empires[offer.empireId])
  const { issue } = useGameStore.getState()
  if (!empire) return null
  const inAlloys = paysInAlloys(empire)
  const cost = offerCost(offer, empire)
  // With frozen credits, only ships can be had.
  const affordable = cantPay(empire, cost) === null && (!inAlloys || offer.kind === 'ship')
  const answer = (type: 'acceptOffer' | 'declineOffer') => {
    if (issue({ type, empireId: offer.empireId, offerId: offer.id })) onAnswered?.()
  }
  const icon = offer.ship ? SHIP_ICON[offer.ship] : offer.kind === 'buyAlloys' ? ALLOYS_ICON : CREDITS_ICON

  return (
    <div className="rounded-lg border border-amber-600/50 bg-amber-500/10 p-3 text-sm">
      <p className="flex items-center gap-2">
        <span className="text-lg" aria-hidden="true">
          {icon}
        </span>
        <span className="flex-1">
          {inAlloys && offer.ship
            ? t('merchant.offer.shipForAlloys', { ship: t(`ship.${offer.ship}`), alloys: cost.alloys })
            : t(`merchant.offer.${offer.kind}`, {
                ship: offer.ship ? t(`ship.${offer.ship}`) : '',
                credits: offer.credits,
                alloys: offer.alloys,
              })}
        </span>
      </p>
      <p className="mt-1 text-xs text-slate-400">
        {t('merchant.daysLeft', { count: offerDaysLeft(tick, offer) })}
        {!affordable && <span className="ml-2 text-red-300">{t('merchant.cannotAfford')}</span>}
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={!affordable}
          onClick={() => answer('acceptOffer')}
          className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-45"
        >
          {t('merchant.accept')}
        </button>
        <button
          type="button"
          onClick={() => answer('declineOffer')}
          className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-200 transition hover:border-slate-400 hover:text-white"
        >
          {t('merchant.decline')}
        </button>
      </div>
    </div>
  )
}
