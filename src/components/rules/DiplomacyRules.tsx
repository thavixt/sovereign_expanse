import { useTranslation } from 'react-i18next'
import { ATTITUDE, GIFTS, TRADE_ATTITUDE, TRADE_CREDITS, TRADE_PER_COLONY, CONTENT_WAR_DAYS, EXHAUSTED_WAR_DAYS, MIN_WAR_DAYS, PROPOSAL_DAYS, TRUCE_DAYS, WAR_ATTITUDE } from '../../game/data/diplomacy'
import { ALERT_DAYS, INTEL_LEVELS, MISSIONS, NETWORK_COST, NETWORK_GROWTH } from '../../game/data/espionage'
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
      <RulesSection title={t('rules.diplomacy.espionageTitle')}>
        <p>
          {t('rules.diplomacy.espionage', {
            base: NETWORK_COST.base,
            perColony: NETWORK_COST.perColony,
            lowMax: NETWORK_GROWTH.low.max,
            finances: INTEL_LEVELS[0],
            colonies: INTEL_LEVELS[1],
            fleets: INTEL_LEVELS[2],
          })}
        </p>
        <p className="mt-2">
          {t('rules.diplomacy.missions', {
            steal: MISSIONS.stealResearch.needs,
            sabotage: MISSIONS.sabotage.needs,
            incite: MISSIONS.inciteUnrest.needs,
            alert: ALERT_DAYS,
          })}
        </p>
      </RulesSection>
    </div>
  )
}
