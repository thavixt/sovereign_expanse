// A computer rival's espionage, on its turns: it pays for counter-intelligence, keeps one spy
// network, on an empire it is at war with, or else the one it likes least, and runs missions
// against enemies and empires it dislikes as much. What the network shows reaches it like anything
// else it sees (memory.ts).
import { AI_AGGRESSION, AI_MIN_INCOME, AI_RUSH_RESERVE } from '../data/ai'
import { WAR_ATTITUDE } from '../data/diplomacy'
import { AI_ALARM_DAYS, AI_SPY_CREDITS, ALERT_DAYS, type SpyFunding, type SpyMission } from '../data/espionage'
import { TICKS_PER_DAY } from '../data/time'
import { attitudeOf } from '../diplomacy/attitude'
import { metEmpires } from '../diplomacy/diplomacy'
import { atWar, relationOf } from '../diplomacy/relations'
import { empireReport } from '../economy/economy'
import { funds, fundsChange } from '../economy/money'
import { missionCost } from '../espionage/missions'
import { counterIntelCost, networkCost, networksOf } from '../espionage/networks'
import type { EmpireId, GameState, PlanetId } from '../types'
import { act, type AiContext } from './context'

/** The empire to spy on (null: none): its present target as long as that still makes sense, as a new network takes long to grow. */
function chooseTarget(s: GameState, me: EmpireId, current: EmpireId | null): EmpireId | null {
  const candidates = metEmpires(s, me).filter((id) => s.empires[id].eliminatedAt === null && !relationOf(s, me, id)!.trade)
  const enemies = candidates.filter((id) => atWar(s, me, id))
  const pool = enemies.length > 0 ? enemies : candidates
  if (current && pool.includes(current)) return current
  let best: { id: EmpireId; attitude: number } | null = null
  for (const id of pool) {
    const { attitude } = attitudeOf(s, me, id)
    if (!best || attitude < best.attitude) best = { id, attitude }
  }
  return best?.id ?? null
}

/** Counter-intelligence: low when it can afford it, high for a while after being struck. */
function planCounterIntel(s: GameState, me: EmpireId): GameState {
  const { counterIntel, alertUntil } = s.empires[me]
  const credits = funds(s.empires[me])
  // The alert began with the strike.
  const struck = alertUntil !== null && s.tick < alertUntil + (AI_ALARM_DAYS - ALERT_DAYS) * TICKS_PER_DAY
  const income = fundsChange(s.empires[me], empireReport(s, me)) + counterIntelCost(s, me, counterIntel)
  const canPay = (funding: SpyFunding) => income - counterIntelCost(s, me, funding) >= AI_MIN_INCOME
  const enough = credits >= AI_SPY_CREDITS.low * (counterIntel === 'none' ? 1 : AI_SPY_CREDITS.keep)
  const funding: SpyFunding = !enough ? 'none' : struck && canPay('high') ? 'high' : canPay('low') ? 'low' : 'none'
  return funding === counterIntel ? s : act(s, { type: 'fundCounterIntel', empireId: me, funding })
}

/** One mission, against an enemy or an empire it dislikes enough for war: inciting unrest (in war), stealing research or sabotage, whichever it can. */
function planMission(ctx: AiContext, state: GameState): GameState {
  const me = ctx.empire.id
  if (state.tick / TICKS_PER_DAY < AI_AGGRESSION[state.options.difficulty].firstAttackDay) return state
  for (const [target, { funding }] of networksOf(state.empires[me])) {
    const enemy = atWar(state, me, target)
    if (relationOf(state, me, target)?.trade) continue
    if (!enemy && attitudeOf(state, me, target).attitude > WAR_ATTITUDE[ctx.empire.temperament]) continue
    // Colonies of theirs it sees, the most populous first.
    const seen = Object.entries(state.ai[me]?.colonies ?? {})
      .filter(([, c]) => c.owner === target && state.empires[me].knowledge[c.systemId] === 'visible')
      .sort(([a, x], [b, y]) => y.population - x.population || a.localeCompare(b))
      .map(([id]) => id as PlanetId)
    const on = (mission: SpyMission) => seen.map((id): [SpyMission, PlanetId] => [mission, id])
    // A network that grows past what sabotage needs is saved up for unrest in a war.
    const savingUp = enemy && funding === 'high'
    const tries: [SpyMission, PlanetId?][] = [...(enemy ? on('inciteUnrest') : []), ['stealResearch'], ...(savingUp ? [] : on('sabotage'))]
    for (const [mission, planetId] of tries) {
      if (funds(state.empires[me]) - missionCost(state, me, mission) < AI_RUSH_RESERVE) continue
      const s = act(state, { type: 'spyMission', empireId: me, target, mission, planetId })
      if (s !== state) return s
    }
  }
  return state
}

export function planEspionage(ctx: AiContext): GameState {
  let s = ctx.state
  if (!s.options.diplomacy) return s
  const me = ctx.empire.id
  s = planCounterIntel(s, me)
  const current = networksOf(s.empires[me]).find(([, n]) => n.funding !== 'none')
  const target = chooseTarget(s, me, current?.[0] ?? null)
  const credits = funds(s.empires[me])
  const income = fundsChange(s.empires[me], empireReport(s, me)) + (current ? networkCost(s, current[0], current[1].funding) : 0)
  // Once it spends that much it goes on with far less in hand: a network left alone withers.
  const funded = current && current[0] === target ? current[1].funding : 'none'
  const canFund = (funding: 'low' | 'high') => {
    const going = funded === 'high' || funded === funding
    return target !== null && credits >= AI_SPY_CREDITS[funding] * (going ? AI_SPY_CREDITS.keep : 1) && income - networkCost(s, target, funding) >= AI_MIN_INCOME
  }
  const funding: SpyFunding = canFund('high') ? 'high' : canFund('low') ? 'low' : 'none'
  if (current && current[0] !== target) s = act(s, { type: 'fundNetwork', empireId: me, target: current[0], funding: 'none' })
  if (target && funding !== funded) s = act(s, { type: 'fundNetwork', empireId: me, target, funding })
  return planMission(ctx, s)
}
