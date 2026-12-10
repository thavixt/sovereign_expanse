// A computer rival's diplomacy, on its turns before its military plans: it offers peace in
// wars it is weary of, trade to empires it likes, and declares war on an empire it dislikes enough once its fleets are
// ready to attack one of its colonies. Through commands only, like everything the AI does.
import { AI_AGGRESSION, AI_BOLD_CREDITS } from '../data/ai'
import { PROPOSAL_COOLDOWN_DAYS, SECOND_WAR_STRENGTH, TRADE_ATTITUDE, WAR_ATTITUDE, WAR_WEALTH_BOLDNESS } from '../data/diplomacy'
import { TICKS_PER_DAY } from '../data/time'
import { attitudeOf } from '../diplomacy/attitude'
import { acceptsPeace, acceptsTrade, metEmpires, warWeariness } from '../diplomacy/diplomacy'
import { funds } from '../economy/money'
import { relationOf } from '../diplomacy/relations'
import type { EmpireId, GameState, SystemId } from '../types'
import { act, type AiContext } from './context'
import { attackRatio } from './fleets'
import { colonyStrength, fleetsStrength, isWarship } from './strength'

/** Its estimate of the strength defending the weakest colony it knows of `other`'s (Infinity: none known). */
function weakestColonyStrength(ctx: AiContext, other: EmpireId): number {
  const memory = ctx.state.ai[ctx.empire.id]
  if (!memory) return Infinity
  let weakest = Infinity
  for (const seen of Object.values(memory.colonies)) {
    if (seen.owner !== other) continue
    const near = new Set<SystemId>([seen.systemId, ...ctx.state.systems[seen.systemId].neighbours])
    const fleets = Object.entries(memory.threats)
      .filter(([id, t]) => near.has(id as SystemId) && t.owner === other)
      .reduce((sum, [, t]) => sum + t.strength, 0)
    weakest = Math.min(weakest, colonyStrength(seen.defense) + fleets)
  }
  return weakest
}

export function planDiplomacy(ctx: AiContext): GameState {
  let s = ctx.state
  if (!s.options.diplomacy) return s
  const me = ctx.empire.id
  const cooldown = PROPOSAL_COOLDOWN_DAYS * TICKS_PER_DAY

  // Offers made to it (only an AI-controlled player's empire gets any, in simulations).
  for (const proposal of s.proposals.filter((p) => p.to === me)) {
    const accept = proposal.kind === 'peace' ? acceptsPeace(s, me, proposal.from) : acceptsTrade(s, me, proposal.from)
    s = act(s, { type: 'answerProposal', empireId: me, proposalId: proposal.id, accept })
  }

  // Peace in wars it is weary of (not too often to the same empire).
  for (const other of metEmpires(s, me)) {
    const relation = relationOf(s, me, other)!
    if (relation.status !== 'war' || s.empires[other].eliminatedAt !== null) continue
    if (relation.lastProposal !== null && s.tick - relation.lastProposal < cooldown) continue
    if (warWeariness(s, me, other)) s = act(s, { type: 'proposePeace', empireId: me, target: other })
  }

  // Trade with empires at peace it likes.
  for (const other of metEmpires(s, me)) {
    const relation = relationOf(s, me, other)!
    if (relation.status !== 'peace' || relation.trade || s.empires[other].eliminatedAt !== null) continue
    if (relation.lastProposal !== null && s.tick - relation.lastProposal < cooldown) continue
    if (attitudeOf(s, me, other).attitude >= TRADE_ATTITUDE.offer) s = act(s, { type: 'proposeTrade', empireId: me, target: other })
  }

  // War: on the empire it dislikes most among those it would dare attack.
  const aggression = AI_AGGRESSION[s.options.difficulty]
  if (s.tick / TICKS_PER_DAY < aggression.firstAttackDay) return s
  const military = ctx.fleets.military.filter((f) => s.fleets[f.id]).map((f) => s.fleets[f.id])
  const warships = military.reduce((n, f) => n + f.ships.filter((sh) => isWarship(sh.type)).length, 0)
  if (warships < aggression.minAttackShips) return s
  const strength = fleetsStrength(s, military)
  const wars = metEmpires(s, me).filter((id) => relationOf(s, me, id)!.declaredBy === me && relationOf(s, me, id)!.status === 'war').length
  // A rich rival is bolder, as with attacks (credits pile up while it sits at peace).
  const wealth = Math.min(1, Math.max(0, funds(s.empires[me])) / AI_BOLD_CREDITS)
  const threshold = WAR_ATTITUDE[ctx.empire.temperament] + WAR_WEALTH_BOLDNESS * wealth
  let best: { id: EmpireId; attitude: number } | null = null
  for (const other of metEmpires(s, me)) {
    const relation = relationOf(s, me, other)!
    if (relation.status !== 'peace' || s.empires[other].eliminatedAt !== null) continue
    if (relation.truceUntil !== null && s.tick < relation.truceUntil) continue
    const { attitude } = attitudeOf(s, me, other)
    if (attitude > threshold) continue
    const needed = attackRatio(ctx) * weakestColonyStrength(ctx, other) * (wars > 0 ? SECOND_WAR_STRENGTH : 1)
    if (strength < needed) continue
    if (!best || attitude < best.attitude) best = { id: other, attitude }
  }
  return best ? act(s, { type: 'declareWar', empireId: me, target: best.id }) : s
}
