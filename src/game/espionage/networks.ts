// Spy networks: what they cost, reveal and how they grow. Pure lookups with few imports, so
// the economy and the fog of war can use them; the daily update is in espionage.ts.
import { HIGH_FUNDING_COST, INTEL_LEVELS, NETWORK_COST, NETWORK_DECAY, NETWORK_GROWTH, type SpyFunding } from '../data/espionage'
import { coloniesOf } from '../state'
import type { Empire, EmpireId, GameState, SpyNetwork } from '../types'

/** The empire's networks, with the empires they spy on. */
export const networksOf = (empire: Empire): [EmpireId, SpyNetwork][] => Object.entries(empire.networks) as [EmpireId, SpyNetwork][]

const fundingCost = (funding: SpyFunding, low: number): number => (funding === 'none' ? 0 : funding === 'high' ? low * HIGH_FUNDING_COST : low)

/** Credits a day for a network on `target` with this funding. */
export const networkCost = (state: GameState, target: EmpireId, funding: SpyFunding): number =>
  fundingCost(funding, NETWORK_COST.base + NETWORK_COST.perColony * coloniesOf(state, target).length)

/** Credits a day the empire spends on espionage. */
export const espionageCost = (state: GameState, empireId: EmpireId): number =>
  networksOf(state.empires[empireId]).reduce((sum, [target, n]) => sum + networkCost(state, target, n.funding), 0)

/** What a network reveals: nothing (0), finances (1), colonies (2) or fleets too (3). */
export const intelLevel = (network: SpyNetwork | undefined): number =>
  network ? INTEL_LEVELS.filter((from) => network.strength >= from).length : 0

/** Whether two states of an empire's networks reveal the same. */
export function sameIntel(a: Empire['networks'], b: Empire['networks']): boolean {
  if (a === b) return true
  const targets = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<EmpireId>
  return [...targets].every((id) => intelLevel(a[id]) === intelLevel(b[id]))
}

/** A network's strength a day later. */
export function nextStrength({ funding, strength }: SpyNetwork): number {
  const { perDay, max } = NETWORK_GROWTH[funding]
  return strength > max ? Math.max(max, strength - NETWORK_DECAY) : Math.min(max, strength + perDay)
}
