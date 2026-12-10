import { useTranslation } from 'react-i18next'
import { COLONY_START_POPULATION } from '../../game/data/economy'
import { SENSOR_RANGE } from '../../game/data/empires'
import { damageBonuses, SHIPS } from '../../game/data/ships'
import { GUARD_RANGE, GUARD_REPAIR, GUARD_RETREAT_RATIO } from '../../game/data/guard'
import { SHIP_TYPES } from '../../game/types'
import { SHIP_ICON } from '../icons'
import Cost from '../ui/Cost'
import RulesSection from './RulesSection'

const RICH = { credits: Infinity, alloys: Infinity }

export default function FleetRules() {
  const { t } = useTranslation()
  const th = 'py-1 pr-3 font-medium'
  const td = 'py-1.5 pr-3 tabular-nums'
  return (
    <div className="space-y-5">
      <RulesSection title={t('rules.fleets.exploreTitle')}>
        <p>{t('rules.fleets.explore', { colony: SENSOR_RANGE, scout: SHIPS.scout.sensorRange })}</p>
      </RulesSection>
      <RulesSection title={t('rules.fleets.moveTitle')}>
        <p>{t('rules.fleets.move')}</p>
      </RulesSection>
      <RulesSection title={t('rules.fleets.guardTitle')}>
        <p>{t('rules.fleets.guard', { range: GUARD_RANGE, retreat: GUARD_RETREAT_RATIO, repair: GUARD_REPAIR.below * 100 })}</p>
      </RulesSection>
      <RulesSection title={t('rules.fleets.coloniseTitle')}>
        <p>{t('rules.fleets.colonise', { population: COLONY_START_POPULATION })}</p>
      </RulesSection>
      <div className="overflow-x-auto">
        <table className="w-full min-w-lg text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className={th}>{t('rules.fleets.tableShip')}</th>
              <th className={th}>{t('rules.fleets.tableCost')}</th>
              <th className={th}>{t('rules.fleets.tableHull')}</th>
              <th className={th}>{t('rules.fleets.tableAttack')}</th>
              <th className={th}>{t('rules.fleets.tableSpeed')}</th>
              <th className={th}>{t('rules.fleets.tableUpkeep')}</th>
              <th className={th}>{t('rules.fleets.tableClass')}</th>
            </tr>
          </thead>
          <tbody>
            {SHIP_TYPES.map((type) => {
              const ship = SHIPS[type]
              return (
                <tr key={type} className="border-t border-slate-800 align-top">
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    {SHIP_ICON[type]} {t(`ship.${type}`)}
                    {ship.requires && <span className="block text-xs text-slate-500">{t('rules.fleets.needs', { tech: t(`tech.${ship.requires}`) })}</span>}
                  </td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    <Cost credits={ship.credits} alloys={ship.alloys} days={ship.days} have={RICH} />
                  </td>
                  <td className={td}>{ship.hull}</td>
                  <td className={td}>{ship.attack}</td>
                  <td className={td}>{ship.speed}</td>
                  <td className={td}>{ship.upkeep}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    {t(`shipClass.${ship.size}`)}
                    {damageBonuses(type).map(({ target, value }) => (
                      <span key={target} className="block text-xs text-slate-400">
                        {t('shipClass.bonus', { value, target: t(`shipClass.target.${target}`) })}
                      </span>
                    ))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
