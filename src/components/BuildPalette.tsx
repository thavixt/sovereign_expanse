import { useTranslation } from 'react-i18next'
import { ADJACENCY, BUILDING_OUTPUT, BUILDINGS } from '../game/data/buildings'
import { priceFor } from '../game/economy/money'
import { modifiersOf } from '../game/economy/modifiers'
import { BUILDING_TYPES, type BuildingType, type Empire } from '../game/types'
import { BUILDING_ICON } from './icons'
import Cost from './ui/Cost'
import DraggableTool from './DraggableTool'

/** What a click on a tile (or a drop on one) does: place a building, or demolish one. */
export type SurfaceTool = BuildingType | 'demolish' | null

/** Effect numbers for the empire, its techs included (e.g. Efficient Mining raises Mines). */
function effectParams(empire: Empire): Record<BuildingType, Record<string, number>> {
  const mods = modifiersOf(empire)
  return {
    habitatDome: { value: BUILDING_OUTPUT.habitatDomeHousing + mods.domeBonus },
    mine: { value: BUILDING_OUTPUT.mineAlloys + mods.mineBonus, ore: BUILDING_OUTPUT.mineAlloysOnOre + mods.mineBonus },
    tradeHub: { value: BUILDING_OUTPUT.tradeHubCredits + mods.tradeBonus },
    researchLab: { value: BUILDING_OUTPUT.researchLabResearch },
    shipyard: {},
    defenseBattery: { value: BUILDING_OUTPUT.defenseBatteryDefense * mods.defenseMultiplier },
  }
}

interface Props {
  empire: Empire
  tool: SurfaceTool
  onToolChange: (tool: SurfaceTool) => void
}

export default function BuildPalette({ empire, tool, onToolChange }: Props) {
  const { t } = useTranslation()
  const params = effectParams(empire)
  return (
    <div>
      <ul className="space-y-1">
        {BUILDING_TYPES.map((b) => {
          const def = BUILDINGS[b]
          const selected = tool === b
          const adjacency = ADJACENCY[b]
          return (
            <li key={b}>
              <DraggableTool
                tool={b}
                selected={selected}
                onClick={() => onToolChange(selected ? null : b)}
                className={`flex w-full cursor-grab items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition ${selected ? 'border-sky-400 bg-sky-500/15' : 'border-slate-700 hover:border-slate-500'}`}
              >
                <span className="text-xl">{BUILDING_ICON[b]}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">{t(`building.${b}`)}</span>
                    <Cost {...priceFor(empire, def)} days={def.days} have={empire} />
                  </span>
                  <span className="block text-xs text-slate-400">{t(`planet.effect.${b}`, params[b])}</span>
                  {adjacency && (
                    <span className="block text-xs text-amber-300/80">
                      ✦ {t('planet.adjacencyRule', { bonus: adjacency.bonus, next: t(`building.${adjacency.next}`) })}
                    </span>
                  )}
                </span>
              </DraggableTool>
            </li>
          )
        })}
      </ul>
      <DraggableTool
        tool="demolish"
        selected={tool === 'demolish'}
        onClick={() => onToolChange(tool === 'demolish' ? null : 'demolish')}
        className={`mt-2 w-full cursor-grab rounded-lg border px-2.5 py-1.5 text-sm transition ${tool === 'demolish' ? 'border-red-400 bg-red-500/15 text-red-200' : 'border-slate-700 text-slate-400 hover:border-red-400/60 hover:text-red-200'}`}
      >
        {t('planet.demolish')}
      </DraggableTool>
      <p className="mt-2 text-xs text-slate-500">{tool === 'demolish' ? t('planet.pickDemolish') : t('planet.pickBuilding')}</p>
    </div>
  )
}
