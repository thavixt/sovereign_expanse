import { useTranslation } from 'react-i18next'
import { MIN_WAR_DAYS, TRUCE_DAYS } from '../../game/data/diplomacy'
import { BUILDING_OUTPUT } from '../../game/data/buildings'
import { BASE_DEFENSE, DAMAGE_SPREAD, DEFENSE_REGEN, REPAIR_RATE, TROOPS_PER_TRANSPORT } from '../../game/data/combat'
import { SHIPS } from '../../game/data/ships'
import { TECH_EFFECTS } from '../../game/data/techs'
import RulesSection from './RulesSection'

export default function CombatRules() {
  const { t } = useTranslation()
  return (
    <div className="space-y-5">
      <RulesSection title={t('rules.combat.battlesTitle')}>
        <p>{t('rules.combat.battles', { spread: Math.round(DAMAGE_SPREAD * 100) })}</p>
      </RulesSection>
      <RulesSection title={t('rules.combat.diplomacyTitle')}>
        <p>{t('rules.combat.diplomacy', { minWar: MIN_WAR_DAYS, truce: TRUCE_DAYS })}</p>
      </RulesSection>
      <RulesSection title={t('rules.combat.defenseTitle')}>
        <p>{t('rules.combat.defense', { base: BASE_DEFENSE, battery: BUILDING_OUTPUT.defenseBatteryDefense, regen: DEFENSE_REGEN })}</p>
      </RulesSection>
      <RulesSection title={t('rules.combat.siegeTitle')}>
        <p>{t('rules.combat.siege')}</p>
      </RulesSection>
      <RulesSection title={t('rules.combat.invadeTitle')}>
        <p>{t('rules.combat.invade', { troops: TROOPS_PER_TRANSPORT })}</p>
      </RulesSection>
      <RulesSection title={t('rules.combat.countersTitle')}>
        <p>
          {t('rules.combat.counters', {
            frigate: SHIPS.frigate.damageVs.heavy,
            destroyer: SHIPS.destroyer.damageVs.light,
            monitor: SHIPS.monitor.damageVs.planet,
            monitorShips: SHIPS.monitor.damageVs.light,
          })}
        </p>
      </RulesSection>
      <RulesSection title={t('rules.combat.repairTitle')}>
        <p>{t('rules.combat.repair', { rate: Math.round(REPAIR_RATE * 100), field: Math.round(TECH_EFFECTS.fieldRepairRate * 100) })}</p>
      </RulesSection>
      <RulesSection title={t('rules.combat.endTitle')}>
        <p>{t('rules.combat.end')}</p>
      </RulesSection>
    </div>
  )
}
