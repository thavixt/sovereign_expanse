import { useTranslation } from 'react-i18next'
import { ADJACENCY, BUILDING_OUTPUT, BUILDINGS } from '../../game/data/buildings'
import { BASE_MORALE } from '../../game/data/morale'
import { SECESSION_DAYS, UNREST_MORALE, UNREST_WARNING_DAYS } from '../../game/data/unrest'
import { moraleOutput } from '../../game/economy/economy'
import { GROWTH_RATE, MIN_GROWTH } from '../../game/data/economy'
import { COLONISABLE, HABITABILITY } from '../../game/data/planets'
import { BUILDING_TYPES, PLANET_TYPES, TERRAINS } from '../../game/types'
import { BUILDING_ICON, TERRAIN_CLASS } from '../icons'
import Cost from '../ui/Cost'
import RulesSection from './RulesSection'

/** Shown with every cost, so nothing is marked as unaffordable. */
const RICH = { credits: Infinity, alloys: Infinity }

const EFFECT_PARAMS = {
  habitatDome: { value: BUILDING_OUTPUT.habitatDomeHousing },
  mine: { value: BUILDING_OUTPUT.mineAlloys, ore: BUILDING_OUTPUT.mineAlloysOnOre },
  tradeHub: { value: BUILDING_OUTPUT.tradeHubCredits },
  researchLab: { value: BUILDING_OUTPUT.researchLabResearch },
  shipyard: {},
  defenseBattery: { value: BUILDING_OUTPUT.defenseBatteryDefense },
} as const

export default function ColonyRules() {
  const { t } = useTranslation()
  const habitability = PLANET_TYPES.filter((type) => COLONISABLE[type])
    .map((type) => `${t(`planetType.${type}`)} ${Math.round(HABITABILITY[type] * 100)}%`)
    .join(', ')

  return (
    <div className="space-y-5">
      <RulesSection title={t('rules.colonies.populationTitle')}>
        <p>
          {t('rules.colonies.population', { rate: GROWTH_RATE * 100, min: MIN_GROWTH, dome: BUILDING_OUTPUT.habitatDomeHousing })}
        </p>
      </RulesSection>
      <RulesSection title={t('rules.colonies.habitabilityTitle')}>
        <p>{t('rules.colonies.habitability', { list: habitability })}</p>
      </RulesSection>
      <RulesSection title={t('rules.colonies.terrainTitle')}>
        <p>{t('rules.colonies.terrain')}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
          {TERRAINS.map((terrain) => (
            <span key={terrain} className="flex items-center gap-1.5">
              <span className={`size-3 rounded-sm border ${TERRAIN_CLASS[terrain]}`} />
              {t(`terrain.${terrain}`)}
            </span>
          ))}
        </p>
      </RulesSection>
      <RulesSection title={t('rules.colonies.buildTitle')}>
        <p>{t('rules.colonies.build')}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-md text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1 font-medium">{t('rules.colonies.tableBuilding')}</th>
                <th className="py-1 font-medium">{t('rules.colonies.tableCost')}</th>
                <th className="py-1 font-medium">{t('rules.colonies.tableEffect')}</th>
              </tr>
            </thead>
            <tbody>
              {BUILDING_TYPES.map((b) => (
                <tr key={b} className="border-t border-slate-800 align-top">
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    {BUILDING_ICON[b]} {t(`building.${b}`)}
                  </td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    <Cost credits={BUILDINGS[b].credits} alloys={BUILDINGS[b].alloys} days={BUILDINGS[b].days} have={RICH} />
                  </td>
                  <td className="py-1.5 text-slate-400">{t(`planet.effect.${b}`, EFFECT_PARAMS[b])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </RulesSection>
      <RulesSection title={t('rules.colonies.adjacencyTitle')}>
        <p>{t('rules.colonies.adjacency')}</p>
        <ul className="mt-1 list-disc pl-5">
          {BUILDING_TYPES.flatMap((b) => {
            const rule = ADJACENCY[b]
            return rule ? [<li key={b}>{t('rules.colonies.adjacencyItem', { building: t(`building.${b}`), bonus: rule.bonus, next: t(`building.${rule.next}`) })}</li>] : []
          })}
        </ul>
      </RulesSection>
      <RulesSection title={t('rules.colonies.moraleTitle')}>
        <p>
          {t('rules.colonies.morale', {
            base: BASE_MORALE,
            low: Math.round(moraleOutput(0) * 100),
            high: Math.round(moraleOutput(100) * 100),
          })}
        </p>
        <p className="mt-2">{t('rules.colonies.unrest', { morale: UNREST_MORALE, warning: UNREST_WARNING_DAYS, days: SECESSION_DAYS })}</p>
      </RulesSection>
    </div>
  )
}
