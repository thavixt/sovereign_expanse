import { useTranslation } from 'react-i18next'
import { MEGAPROJECT_IDS, MEGAPROJECTS } from '../../game/data/megaprojects'
import { ATOMIC_BOMBS, SHIP_LIMITS } from '../../game/data/ships'
import { BRANCH_REQUIRES, SHIPBUILDING_COSTS, SUPERWEAPON_COSTS, TECH_BRANCHES, TECH_TREE, TECHS, TIER_COSTS } from '../../game/data/techs'
import { MEGAPROJECT_EFFECT_PARAMS, TECH_EFFECT_PARAMS } from '../research/techText'

export default function ResearchRules() {
  const { t } = useTranslation()
  return (
    <div className="space-y-5 text-sm leading-relaxed text-slate-300">
      <p>{t('rules.research.intro')}</p>
      <p>{t('rules.research.costs', { costs: TIER_COSTS.join(' / ') })}</p>
      <p>{t('rules.research.shipbuilding', { requires: t(`tech.${BRANCH_REQUIRES.shipbuilding}`), costs: SHIPBUILDING_COSTS.join(' / ') })}</p>
      <p>
        {t('rules.research.superweapons', {
          requires: t(`tech.${BRANCH_REQUIRES.superweapons}`),
          costs: SUPERWEAPON_COSTS.join(' / '),
          bombers: SHIP_LIMITS.suicideBomber,
          crackers: SHIP_LIMITS.planetCracker,
          bombs: ATOMIC_BOMBS,
        })}
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TECH_BRANCHES.map((branch) => (
          <section key={branch}>
            <h3 className="mb-2 text-sm font-semibold text-violet-300">{t(`researchBranch.${branch}`)}</h3>
            <ol className="space-y-2">
              {TECH_TREE[branch].map((tech) => (
                <li key={tech} className="rounded-md bg-slate-800/60 px-2.5 py-1.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-slate-100">{t(`tech.${tech}`)}</span>
                    <span className="shrink-0 text-xs text-slate-500 tabular-nums">{TECHS[tech].cost}</span>
                  </span>
                  <span className="block text-xs text-slate-400">{t(`techEffect.${tech}`, TECH_EFFECT_PARAMS[tech])}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <section>
        <h3 className="mb-2 text-sm font-semibold text-amber-300">{t('megaprojects.title')}</h3>
        <p>{t('rules.research.megaprojects')}</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {MEGAPROJECT_IDS.map((project) => (
            <li key={project} className="rounded-md bg-slate-800/60 px-2.5 py-1.5">
              <span className="block font-medium text-slate-100">{t(`megaproject.${project}`)}</span>
              <span className="block text-xs text-slate-400">{t(`megaprojectEffect.${project}`, MEGAPROJECT_EFFECT_PARAMS[project])}</span>
              <span className="block text-xs text-slate-500">{t('rules.fleets.needs', { tech: t(`tech.${MEGAPROJECTS[project].requires}`) })}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
