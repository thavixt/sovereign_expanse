import { useTranslation } from 'react-i18next'
import { BUILDING_OUTPUT, BUILDING_UPKEEP } from '../../game/data/buildings'
import { ADMINISTRATION, RUSH_COST_FACTOR, TAX_PER_POP } from '../../game/data/economy'
import { EVENT_CHANCE, EVENT_GRACE_DAYS } from '../../game/data/events'
import { PIRATE_BOUNTY, PIRATE_START_DAY } from '../../game/data/pirates'
import { administrationCost } from '../../game/economy/economy'
import { formatRate } from '../../i18n/message'
import { ALLOYS_ICON, CREDITS_ICON, RESEARCH_ICON } from '../icons'
import RulesSection from './RulesSection'

export default function EconomyRules() {
  const { t } = useTranslation()
  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-slate-300">{t('rules.economy.intro')}</p>
      <RulesSection title={`${CREDITS_ICON} ${t('rules.economy.creditsTitle')}`}>
        <p>{t('rules.economy.credits', { tax: TAX_PER_POP, hub: BUILDING_OUTPUT.tradeHubCredits, upkeep: BUILDING_UPKEEP })}</p>
      </RulesSection>
      <RulesSection title={`${ALLOYS_ICON} ${t('rules.economy.alloysTitle')}`}>
        <p>{t('rules.economy.alloys', { mine: BUILDING_OUTPUT.mineAlloys, ore: BUILDING_OUTPUT.mineAlloysOnOre })}</p>
      </RulesSection>
      <RulesSection title={`${RESEARCH_ICON} ${t('rules.economy.researchTitle')}`}>
        <p>{t('rules.economy.research', { lab: BUILDING_OUTPUT.researchLabResearch })}</p>
      </RulesSection>
      <RulesSection title={t('rules.economy.bankruptTitle')}>
        <p>{t('rules.economy.bankrupt')}</p>
      </RulesSection>
      <RulesSection title={t('rules.economy.administrationTitle')}>
        <p>{t('rules.economy.administration', { free: ADMINISTRATION.freeColonies, example: formatRate(administrationCost(ADMINISTRATION.freeColonies + 5)).replace('+', '') })}</p>
      </RulesSection>
      <RulesSection title={t('rules.economy.rushTitle')}>
        <p>{t('rules.economy.rush', { factor: RUSH_COST_FACTOR })}</p>
      </RulesSection>
      <RulesSection title={t('rules.economy.eventsTitle')}>
        <p>{t('rules.economy.events', { days: Math.round(1 / EVENT_CHANCE), grace: EVENT_GRACE_DAYS, pirateDay: PIRATE_START_DAY, bounty: PIRATE_BOUNTY })}</p>
      </RulesSection>
    </div>
  )
}
