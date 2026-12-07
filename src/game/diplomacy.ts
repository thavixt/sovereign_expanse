// Diplomacy (a new-game option; see docs/DIPLOMACY.md): empires meet, declare war and make
// peace. Who fights whom is decided in relations.ts (`atWar`); this module changes relations.
import { fleetsStrength } from './ai/strength'
import { MIN_WAR_DAYS, PEACE_STRENGTH_RATIO, QUIET_WAR_DAYS, TRUCE_DAYS } from './data/diplomacy'
import { TICKS_PER_DAY } from './data/time'
import { diplomacyOn, pairKey, relationOf } from './relations'
import { logEvent } from './state'
import type { EmpireId, GameMessage, GameState, Relation, RelationStatus } from './types'

const err = (key: string, params?: GameMessage['params']): GameMessage => ({ key: `error.${key}`, ...(params ? { params } : {}) })

/** The relation with a new status from now on (a war starts with nothing captured yet). */
function withStatus(state: GameState, a: EmpireId, b: EmpireId, status: RelationStatus, truceUntil: number | null): GameState {
  const key = pairKey(a, b)
  const old = state.relations[key]
  const relation: Relation = { status, since: state.tick, truceUntil, lastBattle: old?.lastBattle ?? null, captured: status === 'war' ? {} : (old?.captured ?? {}) }
  return { ...state, relations: { ...state.relations, [key]: relation } }
}

/** The empires `empireId` has met, in turn order. */
export const metEmpires = (state: GameState, empireId: EmpireId): EmpireId[] =>
  state.empireOrder.filter((id) => id !== empireId && relationOf(state, empireId, id))

/** Checks shared by the diplomatic commands: diplomacy on, a living empire it has met. */
function diplomaticTarget(state: GameState, empireId: EmpireId, target: EmpireId): GameMessage | null {
  if (!diplomacyOn(state)) return err('noDiplomacy')
  const other = state.empires[target]
  if (!other || target === empireId || other.pirate) return err('notFound')
  if (other.eliminatedAt !== null) return err('eliminated')
  if (!relationOf(state, empireId, target)) return err('notMet')
  return null
}

export function validateDeclareWar(state: GameState, empireId: EmpireId, target: EmpireId): GameMessage | null {
  const problem = diplomaticTarget(state, empireId, target)
  if (problem) return problem
  const relation = relationOf(state, empireId, target)!
  if (relation.status === 'war') return err('alreadyAtWar')
  if (relation.truceUntil !== null && state.tick < relation.truceUntil) {
    return err('truce', { count: Math.ceil((relation.truceUntil - state.tick) / TICKS_PER_DAY) })
  }
  return null
}

export function validateProposePeace(state: GameState, empireId: EmpireId, target: EmpireId): GameMessage | null {
  const problem = diplomaticTarget(state, empireId, target)
  if (problem) return problem
  if (relationOf(state, empireId, target)!.status !== 'war') return err('notAtWar')
  // Offers to the player come in stage 2 (proposals); for now only computer rivals answer.
  if (state.empires[target].isPlayer) return err('notFound')
  // Not while a 2D battle between them waits to be fought.
  const waiting = state.pendingBattles.some((systemId) =>
    Object.values(state.fleets).some((f) => f.systemId === systemId && f.path.length === 0 && (f.owner === empireId || f.owner === target)),
  )
  const landing = state.pendingInvasions.some((p) => [empireId, target].includes(state.fleets[p.fleetId]?.owner))
  return waiting || landing ? err('fleetInBattle') : null
}

/** War between the two from now on. Both are told. */
export function declareWar(state: GameState, empireId: EmpireId, target: EmpireId): GameState {
  const s = withStatus(state, empireId, target, 'war', null)
  const params = { empire: empireId, target }
  return logEvent(logEvent(s, empireId, { key: 'log.warDeclared', params }), target, { key: 'log.warDeclared', params })
}

/** Peace between the two, with a truce. Battles between them stop at the next round (nobody fires), and sieges lift. */
export function makePeace(state: GameState, a: EmpireId, b: EmpireId): GameState {
  const s = withStatus(state, a, b, 'peace', state.tick + TRUCE_DAYS * TICKS_PER_DAY)
  return logEvent(logEvent(s, a, { key: 'log.peaceSigned', params: { empire: b } }), b, { key: 'log.peaceSigned', params: { empire: a } })
}

/** Why a computer rival would make peace with `other` now (a reason key), or null if it wouldn't. */
export function warWeariness(state: GameState, empireId: EmpireId, other: EmpireId): string | null {
  const relation = relationOf(state, empireId, other)
  if (!relation || relation.status !== 'war') return null
  if (state.tick - relation.since < MIN_WAR_DAYS * TICKS_PER_DAY) return null
  if ((relation.captured[other] ?? 0) > (relation.captured[empireId] ?? 0)) return 'losingColonies'
  const quietSince = relation.lastBattle ?? relation.since
  if (state.tick - quietSince >= QUIET_WAR_DAYS * TICKS_PER_DAY) return 'quiet'
  // Its own fleets against the enemy forces it has seen.
  const own = fleetsStrength(state, Object.values(state.fleets).filter((f) => f.owner === empireId))
  const seen = Object.values(state.ai[empireId]?.threats ?? {})
    .filter((t) => t.owner === other)
    .reduce((sum, t) => sum + t.strength, 0)
  return own < PEACE_STRENGTH_RATIO * seen ? 'outmatched' : null
}

/** A peace offer to a computer rival: it accepts when war-weary, otherwise refuses (logged for the proposer). */
export function proposePeace(state: GameState, empireId: EmpireId, target: EmpireId): GameState {
  if (warWeariness(state, target, empireId)) return makePeace(state, empireId, target)
  return logEvent(state, empireId, { key: 'log.peaceRefused', params: { empire: target } })
}

/**
 * First contact: empires that see one another's colony or fleet for the first time get a
 * relation (at war, as everyone was before diplomacy) and are told. Called after sight changes.
 */
export function updateContacts(state: GameState): GameState {
  if (!diplomacyOn(state)) return state
  let s = state
  const living = state.empireOrder.filter((id) => state.empires[id].eliminatedAt === null)
  // Usually everyone has met long ago: nothing to look at.
  if (living.every((a) => living.every((b) => a === b || relationOf(state, a, b)))) return state
  // Who each empire has in sight: owners of colonies and fleets in systems it sees now.
  const present = new Map<string, Set<EmpireId>>()
  const add = (systemId: string, owner: EmpireId) => {
    if (!present.has(systemId)) present.set(systemId, new Set())
    present.get(systemId)!.add(owner)
  }
  for (const planet of Object.values(state.planets)) if (planet.colony) add(planet.systemId, planet.colony.owner)
  for (const fleet of Object.values(state.fleets)) add(fleet.systemId, fleet.owner)
  for (const a of living) {
    for (const b of living) {
      if (a >= b || relationOf(s, a, b)) continue
      const sees = (x: EmpireId, y: EmpireId) =>
        Object.entries(s.empires[x].knowledge).some(([systemId, k]) => k === 'visible' && present.get(systemId)?.has(y))
      if (!sees(a, b) && !sees(b, a)) continue
      s = withStatus(s, a, b, 'war', null)
      s = logEvent(logEvent(s, a, { key: 'log.firstContact', params: { empire: b } }), b, { key: 'log.firstContact', params: { empire: a } })
    }
  }
  return s
}
