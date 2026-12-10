// A computer rival's espionage, on its turns: it keeps one spy network, on an empire it is at
// war with, or else the one it likes least. What the network shows reaches it like anything
// else it sees (memory.ts).
import { AI_MIN_INCOME } from '../data/ai'
import { AI_SPY_CREDITS, type SpyFunding } from '../data/espionage'
import { attitudeOf } from '../diplomacy/attitude'
import { metEmpires } from '../diplomacy/diplomacy'
import { atWar, relationOf } from '../diplomacy/relations'
import { empireReport } from '../economy/economy'
import { networkCost, networksOf } from '../espionage/networks'
import type { EmpireId, GameState } from '../types'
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

export function planEspionage(ctx: AiContext): GameState {
  let s = ctx.state
  if (!s.options.diplomacy) return s
  const me = ctx.empire.id
  const current = networksOf(s.empires[me]).find(([, n]) => n.funding !== 'none')
  const target = chooseTarget(s, me, current?.[0] ?? null)
  const { credits } = s.empires[me]
  const income = empireReport(s, me).credits + (current ? networkCost(s, current[0], current[1].funding) : 0)
  // Once it spends that much it goes on with far less in hand: a network left alone withers.
  const funded = current && current[0] === target ? current[1].funding : 'none'
  const canFund = (funding: 'low' | 'high') => {
    const going = funded === 'high' || funded === funding
    return target !== null && credits >= AI_SPY_CREDITS[funding] * (going ? AI_SPY_CREDITS.keep : 1) && income - networkCost(s, target, funding) >= AI_MIN_INCOME
  }
  const funding: SpyFunding = canFund('high') ? 'high' : canFund('low') ? 'low' : 'none'
  if (current && current[0] !== target) s = act(s, { type: 'fundNetwork', empireId: me, target: current[0], funding: 'none' })
  if (target && funding !== funded) s = act(s, { type: 'fundNetwork', empireId: me, target, funding })
  return s
}
