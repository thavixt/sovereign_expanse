// Espionage (see docs/ESPIONAGE.md): funding spy networks, and their daily growth. What a
// network reveals is ordinary sight (visibility.ts); its cost is in the daily economy.
import type { SpyFunding } from '../data/espionage'
import { logEvent } from '../state'
import type { Empire, EmpireId, GameState, SpyNetwork } from '../types'
import { intelLevel, networksOf, nextStrength } from './networks'

const withEmpire = (state: GameState, empireId: EmpireId, change: Partial<Empire>): GameState => ({
  ...state,
  empires: { ...state.empires, [empireId]: { ...state.empires[empireId], ...change } },
})

/** Sets what the empire spends on its network on `target`, starting one if there is none. */
export function fundNetwork(state: GameState, empireId: EmpireId, target: EmpireId, funding: SpyFunding): GameState {
  const { networks } = state.empires[empireId]
  const network = networks[target] ?? { funding: 'none', strength: 0, reached: 0 }
  if (network.funding === funding) return state
  return withEmpire(state, empireId, { networks: { ...networks, [target]: { ...network, funding } } })
}

/** An empire out of credits stops paying its spies (and is told), rather than switching off its buildings for them. */
export function stopFunding(state: GameState, empireId: EmpireId): GameState {
  const networks = networksOf(state.empires[empireId])
  if (networks.every(([, n]) => n.funding === 'none')) return state
  const unpaid = Object.fromEntries(networks.map(([id, n]) => [id, { ...n, funding: 'none' as const }]))
  return logEvent(withEmpire(state, empireId, { networks: unpaid }), empireId, { key: 'log.spiesUnpaid' })
}

/** Daily: networks grow or wither; those of eliminated empires, or on them, are gone. */
export function dailyEspionage(state: GameState): GameState {
  let s = state
  for (const id of state.empireOrder) {
    const empire = state.empires[id]
    if (networksOf(empire).length === 0) continue
    const networks: Empire['networks'] = {}
    for (const [target, network] of networksOf(empire)) {
      if (empire.eliminatedAt !== null || state.empires[target].eliminatedAt !== null) continue
      const next: SpyNetwork = { ...network, strength: nextStrength(network) }
      if (next.funding === 'none' && next.strength <= 0) continue
      const level = intelLevel(next)
      if (level > next.reached) {
        next.reached = level
        s = logEvent(s, id, { key: `log.intelGained.${level}`, params: { empire: target } })
      }
      networks[target] = next
    }
    s = withEmpire(s, id, { networks })
  }
  return s
}
