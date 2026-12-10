// Espionage (see docs/ESPIONAGE.md): funding spy networks and counter-intelligence, and their
// daily update. What a network reveals is ordinary sight (visibility.ts); its cost is in the
// daily economy. Missions are in missions.ts.
import { ESPIONAGE_ATTITUDE } from '../data/diplomacy'
import { CAUGHT_STRENGTH, COUNTER_INTEL, MISSION_MIN_STRENGTH, SUSPICION_DAYS, type SpyFunding } from '../data/espionage'
import { TICKS_PER_DAY } from '../data/time'
import { pairKey } from '../diplomacy/relations'
import { Rng } from '../rng'
import { logEvent } from '../state'
import type { Empire, EmpireId, GameState, SpyNetwork } from '../types'
import { intelLevel, networksOf, nextStrength } from './networks'

export const withEmpire = (state: GameState, empireId: EmpireId, change: Partial<Empire>): GameState => ({
  ...state,
  empires: { ...state.empires, [empireId]: { ...state.empires[empireId], ...change } },
})

/** Sets what the empire spends on its network on `target`, starting one if there is none. */
export function fundNetwork(state: GameState, empireId: EmpireId, target: EmpireId, funding: SpyFunding): GameState {
  const { networks } = state.empires[empireId]
  const network = networks[target] ?? { funding: 'none', strength: 0, reached: 0, warnedAt: null }
  if (network.funding === funding) return state
  return withEmpire(state, empireId, { networks: { ...networks, [target]: { ...network, funding } } })
}

/** Sets what the empire spends on counter-intelligence. */
export const fundCounterIntel = (state: GameState, empireId: EmpireId, funding: SpyFunding): GameState =>
  withEmpire(state, empireId, { counterIntel: funding })

/** An empire out of credits stops paying its spies (and is told), rather than switching off its buildings for them. */
export function stopFunding(state: GameState, empireId: EmpireId): GameState {
  const empire = state.empires[empireId]
  const networks = networksOf(empire)
  if (empire.counterIntel === 'none' && networks.every(([, n]) => n.funding === 'none')) return state
  const unpaid = Object.fromEntries(networks.map(([id, n]) => [id, { ...n, funding: 'none' as const }]))
  return logEvent(withEmpire(state, empireId, { networks: unpaid, counterIntel: 'none' }), empireId, { key: 'log.spiesUnpaid' })
}

/** `victim` catches the agents of `spy`: part of the network is gone, and the victim remembers it (see attitude.ts). */
export function caughtSpying(state: GameState, spy: EmpireId, victim: EmpireId): GameState {
  const { networks } = state.empires[spy]
  const network = networks[victim]!
  let s = withEmpire(state, spy, { networks: { ...networks, [victim]: { ...network, strength: Math.max(0, network.strength - CAUGHT_STRENGTH) } } })
  const key = pairKey(spy, victim)
  const relation = s.relations[key]
  const recent = relation.incidents.filter((i) => s.tick - i.tick < ESPIONAGE_ATTITUDE.days * TICKS_PER_DAY)
  s = { ...s, relations: { ...s.relations, [key]: { ...relation, incidents: [...recent, { by: spy, tick: s.tick }] } } }
  s = logEvent(s, spy, { key: 'log.ourSpiesCaught', params: { empire: victim } })
  return logEvent(s, victim, { key: 'log.spiesCaught', params: { empire: spy } })
}

/**
 * Daily: networks grow (slower against counter-intelligence) or wither; those of eliminated
 * empires, or on them, are gone. Targets suspect a network that has grown strong enough for
 * missions, and their counter-intelligence may uncover one.
 */
export function dailyEspionage(state: GameState): GameState {
  let s = state
  const rng = new Rng(state.rng)
  for (const id of state.empireOrder) {
    for (const [target, network] of networksOf(state.empires[id])) {
      const empire = s.empires[id]
      const victim = s.empires[target]
      const counter = COUNTER_INTEL[victim.counterIntel]
      const next: SpyNetwork = { ...network, strength: nextStrength(network, counter.growth) }
      if (empire.eliminatedAt !== null || victim.eliminatedAt !== null || (next.funding === 'none' && next.strength <= 0)) {
        const networks = { ...empire.networks }
        delete networks[target]
        s = withEmpire(s, id, { networks })
        continue
      }
      const level = intelLevel(next)
      if (level > next.reached) {
        next.reached = level
        s = logEvent(s, id, { key: `log.intelGained.${level}`, params: { empire: target } })
      }
      const crossed = network.strength < MISSION_MIN_STRENGTH && next.strength >= MISSION_MIN_STRENGTH
      if (crossed && (next.warnedAt === null || s.tick - next.warnedAt >= SUSPICION_DAYS * TICKS_PER_DAY)) {
        next.warnedAt = s.tick
        const named = victim.counterIntel === 'high'
        s = logEvent(s, target, named ? { key: 'log.agentsSuspectedFrom', params: { empire: id } } : { key: 'log.agentsSuspected' })
      }
      s = withEmpire(s, id, { networks: { ...s.empires[id].networks, [target]: next } })
      if (counter.uncover > 0 && rng.chance(counter.uncover)) s = caughtSpying(s, id, target)
    }
  }
  return s.rng === rng.state ? s : { ...s, rng: rng.state }
}
