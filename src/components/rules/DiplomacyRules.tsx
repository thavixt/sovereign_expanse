import { useTranslation } from 'react-i18next'
import { ATTITUDE, GIFTS, TRADE_ATTITUDE, TRADE_CREDITS, TRADE_PER_COLONY, CONTENT_WAR_DAYS, EXHAUSTED_WAR_DAYS, MIN_WAR_DAYS, PROPOSAL_DAYS, TRUCE_DAYS, WAR_ATTITUDE } from '../../game/data/diplomacy'
import RulesSection from './RulesSection'

export default function DiplomacyRules() {
  const { t } = useTranslation()
  return (
    <div className="space-y-6">
      <RulesSection title={t('rules.diplomacy.relationsTitle')}>
        <p>{t('rules.diplomacy.relations', { truce: TRUCE_DAYS })}</p>
      </RulesSection>
      <RulesSection title={t('rules.diplomacy.attitudeTitle')}>
        <p>
          {t('rules.diplomacy.attitude', {
            atWar: ATTITUDE.atWar,
            border: ATTITUDE.border,
            betrayal: ATTITUDE.betrayal,
            common: ATTITUDE.commonEnemy,
          })}
        </p>
      </RulesSection>
      <RulesSection title={t('rules.diplomacy.rivalsTitle')}>
        <p>
          {t('rules.diplomacy.rivals', {
            aggressive: WAR_ATTITUDE.aggressive,
            balanced: WAR_ATTITUDE.balanced,
            peaceful: WAR_ATTITUDE.peaceful,
            minWar: MIN_WAR_DAYS,
            content: CONTENT_WAR_DAYS,
            exhausted: EXHAUSTED_WAR_DAYS,
            offerDays: PROPOSAL_DAYS,
          })}
        </p>
      </RulesSection>
      <RulesSection title={t('rules.diplomacy.tradeTitle')}>
        <p>
          {t('rules.diplomacy.trade', {
            base: TRADE_CREDITS,
            perColony: TRADE_PER_COLONY,
            accept: TRADE_ATTITUDE.accept,
            offer: TRADE_ATTITUDE.offer,
            perPoint: GIFTS.creditsPerPoint,
            max: GIFTS.max,
            days: GIFTS.days,
          })}
        </p>
      </RulesSection>
    </div>
  )
}
