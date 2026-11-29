import { useTranslation } from 'react-i18next'
import { AI_AGGRESSION } from '../../game/data/ai'
import { HOMEWORLD_POPULATION, START_ALLOYS, START_CREDITS } from '../../game/data/empires'
import { DEFAULT_SETTINGS } from '../../settings'
import RulesSection from './RulesSection'

export default function OverviewRules() {
  const { t } = useTranslation()
  return (
    <div className="space-y-5">
      <RulesSection title={t('rules.overview.goalTitle')}>
        <p>{t('rules.overview.goal')}</p>
      </RulesSection>
      <RulesSection title={t('rules.overview.startTitle')}>
        <p>{t('rules.overview.start', { population: HOMEWORLD_POPULATION, credits: START_CREDITS, alloys: START_ALLOYS })}</p>
      </RulesSection>
      <RulesSection title={t('rules.overview.flowTitle')}>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>{t('rules.overview.flow1')}</li>
          <li>{t('rules.overview.flow2')}</li>
          <li>{t('rules.overview.flow3')}</li>
          <li>{t('rules.overview.flow4')}</li>
        </ol>
      </RulesSection>
      <RulesSection title={t('rules.overview.rivalsTitle')}>
        <p>
          {t('rules.overview.rivals', {
            easy: AI_AGGRESSION.easy.firstAttackDay,
            normal: AI_AGGRESSION.normal.firstAttackDay,
            hard: AI_AGGRESSION.hard.firstAttackDay,
          })}
        </p>
      </RulesSection>
      <RulesSection title={t('rules.overview.timeTitle')}>
        <p>{t('rules.overview.time')}</p>
      </RulesSection>
      <RulesSection title={t('rules.overview.saveTitle')}>
        <p>{t('rules.overview.save', { days: DEFAULT_SETTINGS.autosaveDays })}</p>
      </RulesSection>
    </div>
  )
}
