// Relations between empires (see docs/DIPLOMACY.md): who is at war with whom. Pure lookups
// with no other simulation imports, so every module can ask. With diplomacy off (a new-game
// option), every empire is at war with every other, as before diplomacy existed.
import type { EmpireId, GameState, Relation } from './types'

/** The key of a pair of empires in `GameState.relations` (the two ids in order). */
export const pairKey = (a: EmpireId, b: EmpireId): string => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** The relation between two empires, or undefined if they haven't met. */
export const relationOf = (state: Pick<GameState, 'relations'>, a: EmpireId, b: EmpireId): Relation | undefined => state.relations[pairKey(a, b)]

export const diplomacyOn = (state: Pick<GameState, 'options'>): boolean => state.options.diplomacy === true

/**
 * Whether two empires fight: always with diplomacy off or with the pirates; otherwise if
 * they are at war, or (in this stage) haven't met yet.
 */
export function atWar(state: Pick<GameState, 'options' | 'relations' | 'empires'>, a: EmpireId, b: EmpireId): boolean {
  if (a === b) return false
  if (!diplomacyOn(state) || state.empires[a]?.pirate || state.empires[b]?.pirate) return true
  return (relationOf(state, a, b)?.status ?? 'war') === 'war'
}

/** Records a battle between empires at war (for war-weariness): `lastBattle` of every pair among them that has met. */
export function noteBattle(state: GameState, empires: readonly EmpireId[]): GameState {
  let relations = state.relations
  for (const a of empires) {
    for (const b of empires) {
      const key = pairKey(a, b)
      const relation = relations[key]
      if (a >= b || !relation || relation.status !== 'war' || relation.lastBattle === state.tick) continue
      relations = { ...relations, [key]: { ...relation, lastBattle: state.tick } }
    }
  }
  return relations === state.relations ? state : { ...state, relations }
}

/** Records a colony taken by `taker` from `loser` during their war. */
export function noteCapture(state: GameState, taker: EmpireId, loser: EmpireId): GameState {
  const key = pairKey(taker, loser)
  const relation = state.relations[key]
  if (!relation) return state
  const captured = { ...relation.captured, [taker]: (relation.captured[taker] ?? 0) + 1 }
  return { ...state, relations: { ...state.relations, [key]: { ...relation, captured } } }
}
