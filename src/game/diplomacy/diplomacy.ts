// Diplomacy (a new-game option; see docs/DIPLOMACY.md): empires meet (at peace), declare war
// and make peace. Who fights whom is decided in relations.ts (`atWar`); this module changes
// relations, and holds the rules a computer rival answers peace offers by.
import { fleetsStrength } from '../ai/strength'
import { attitudeOf } from './attitude'
import { CONTENT_WAR_DAYS, EXHAUSTED_WAR_DAYS, MIN_WAR_DAYS, PEACE_ATTITUDE_MIN, TRADE_ATTITUDE, PEACE_STRENGTH_RATIO, PROPOSAL_DAYS, QUIET_WAR_DAYS, TRUCE_DAYS } from '../data/diplomacy'
import { TICKS_PER_DAY } from '../data/time'
import { diplomacyOn, pairKey, relationOf } from './relations'
import { logEvent } from '../state'
import type { EmpireId, GameMessage, GameState, ProposalKind, Relation } from '../types'

const err = (key: string, params?: GameMessage['params']): GameMessage => ({ key: `error.${key}`, ...(params ? { params } : {}) })

/** A relation for two empires meeting now: at peace, no treaty, no history. */
const firstRelation = (tick: number): Relation => ({
  status: 'peace',
  since: tick,
  truceUntil: null,
  lastBattle: null,
  captured: {},
  treaty: false,
  declaredBy: null,
  warEndedAt: null,
  broken: [],
  lastProposal: null,
  trade: false,
  tradeCancelled: null,
  gifts: [],
  incidents: [],
})

const withRelation = (state: GameState, a: EmpireId, b: EmpireId, change: Partial<Relation>): GameState => {
  const key = pairKey(a, b)
  const relation = { ...(state.relations[key] ?? firstRelation(state.tick)), ...change }
  return { ...state, relations: { ...state.relations, [key]: relation } }
}

/** The empires `empireId` has met, in turn order. */
export const metEmpires = (state: GameState, empireId: EmpireId): EmpireId[] =>
  state.empireOrder.filter((id) => id !== empireId && relationOf(state, empireId, id))

/** Checks shared by the diplomatic commands: diplomacy on, a living empire it has met. */
export function diplomaticTarget(state: GameState, empireId: EmpireId, target: EmpireId): GameMessage | null {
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
  if (state.proposals.some((p) => p.from === empireId && p.to === target && p.kind === 'peace')) return err('proposalPending')
  // Not while a 2D battle between them waits to be fought.
  const waiting = state.pendingBattles.some((systemId) =>
    Object.values(state.fleets).some((f) => f.systemId === systemId && f.path.length === 0 && (f.owner === empireId || f.owner === target)),
  )
  const landing = state.pendingInvasions.some((p) => [empireId, target].includes(state.fleets[p.fleetId]?.owner))
  return waiting || landing ? err('fleetInBattle') : null
}

export function validateAnswerProposal(state: GameState, empireId: EmpireId, proposalId: number): GameMessage | null {
  const proposal = state.proposals.find((p) => p.id === proposalId)
  if (!proposal || proposal.to !== empireId) return err('proposalGone')
  return null
}

/** War between the two from now on. Declaring it on a signed peace breaks the treaty (remembered by everyone). Both are told. */
export function declareWar(state: GameState, empireId: EmpireId, target: EmpireId): GameState {
  const relation = relationOf(state, empireId, target)!
  const broken = relation.treaty ? [...relation.broken, { by: empireId, tick: state.tick }] : relation.broken
  // War ends any trade agreement.
  const s = withRelation(state, empireId, target, { status: 'war', since: state.tick, truceUntil: null, captured: {}, treaty: false, declaredBy: empireId, broken, trade: false })
  const params = { empire: empireId, target }
  return logEvent(logEvent(s, empireId, { key: 'log.warDeclared', params }), target, { key: 'log.warDeclared', params })
}

/** A signed peace between the two, with a truce. Battles between them stop at the next round (nobody fires), and sieges lift. */
export function makePeace(state: GameState, a: EmpireId, b: EmpireId): GameState {
  const s = withRelation(state, a, b, {
    status: 'peace',
    since: state.tick,
    truceUntil: state.tick + TRUCE_DAYS * TICKS_PER_DAY,
    treaty: true,
    declaredBy: null,
    warEndedAt: state.tick,
  })
  const cleared = { ...s, proposals: s.proposals.filter((p) => pairKey(p.from, p.to) !== pairKey(a, b)) }
  return logEvent(logEvent(cleared, a, { key: 'log.peaceSigned', params: { empire: b } }), b, { key: 'log.peaceSigned', params: { empire: a } })
}

/** Why a computer rival would make peace with `other` now (a reason key), or null if it wouldn't. */
export function warWeariness(state: GameState, empireId: EmpireId, other: EmpireId): string | null {
  const relation = relationOf(state, empireId, other)
  if (!relation || relation.status !== 'war') return null
  const length = state.tick - relation.since
  if (length < MIN_WAR_DAYS * TICKS_PER_DAY) return null
  if (length >= EXHAUSTED_WAR_DAYS * TICKS_PER_DAY) return 'exhausted'
  if ((relation.captured[other] ?? 0) > (relation.captured[empireId] ?? 0)) return 'losingColonies'
  if ((relation.captured[empireId] ?? 0) > 0 && length >= CONTENT_WAR_DAYS * TICKS_PER_DAY) return 'content'
  const quietSince = relation.lastBattle ?? relation.since
  if (state.tick - quietSince >= QUIET_WAR_DAYS * TICKS_PER_DAY) return 'quiet'
  // Its own fleets against the enemy forces it has seen.
  const own = fleetsStrength(state, Object.values(state.fleets).filter((f) => f.owner === empireId))
  const seen = Object.values(state.ai[empireId]?.threats ?? {})
    .filter((t) => t.owner === other)
    .reduce((sum, t) => sum + t.strength, 0)
  return own < PEACE_STRENGTH_RATIO * seen ? 'outmatched' : null
}

/** A computer rival takes an offer of peace when war-weary, unless it loathes the proposer. */
export const acceptsPeace = (state: GameState, ai: EmpireId, proposer: EmpireId): boolean =>
  warWeariness(state, ai, proposer) !== null && attitudeOf(state, ai, proposer).attitude > PEACE_ATTITUDE_MIN

/**
 * An offer of peace. A computer rival answers at once (accepted, or refused: logged for the
 * proposer); the player gets a proposal to answer (see GameState.proposals).
 */
export function proposePeace(state: GameState, empireId: EmpireId, target: EmpireId): GameState {
  const s = withRelation(state, empireId, target, { lastProposal: state.tick })
  if (s.empires[target].isPlayer) return offerToPlayer(s, empireId, target, 'peace')
  if (acceptsPeace(s, target, empireId)) return makePeace(s, empireId, target)
  return logEvent(s, empireId, { key: 'log.peaceRefused', params: { empire: target } })
}

/** An offer from a computer rival to the player, waiting in GameState.proposals. */
function offerToPlayer(state: GameState, from: EmpireId, to: EmpireId, kind: ProposalKind): GameState {
  const proposal = { id: state.nextId, from, to, kind, expiresAt: state.tick + PROPOSAL_DAYS * TICKS_PER_DAY }
  const next = { ...state, nextId: state.nextId + 1, proposals: [...state.proposals, proposal] }
  return logEvent(next, to, { key: kind === 'peace' ? 'log.peaceProposed' : 'log.tradeProposed', params: { empire: from, proposal: proposal.id } })
}

// ---------------------------------------------------------------- trade and gifts

export function validateProposeTrade(state: GameState, empireId: EmpireId, target: EmpireId): GameMessage | null {
  const problem = diplomaticTarget(state, empireId, target)
  if (problem) return problem
  const relation = relationOf(state, empireId, target)!
  if (relation.status !== 'peace') return err('notAtPeace')
  if (relation.trade) return err('alreadyTrading')
  if (state.proposals.some((p) => p.from === empireId && p.to === target && p.kind === 'trade')) return err('proposalPending')
  return null
}

export function validateCancelTrade(state: GameState, empireId: EmpireId, target: EmpireId): GameMessage | null {
  const problem = diplomaticTarget(state, empireId, target)
  if (problem) return problem
  return relationOf(state, empireId, target)!.trade ? null : err('noTrade')
}

export function validateGiveCredits(state: GameState, empireId: EmpireId, target: EmpireId, credits: number): GameMessage | null {
  const problem = diplomaticTarget(state, empireId, target)
  if (problem) return problem
  if (!Number.isInteger(credits) || credits <= 0) return err('invalidAmount')
  if (state.empires[empireId].credits < credits) return err('notEnoughCredits', { cost: credits })
  return null
}

/** A computer rival agrees to trade with an empire at peace it likes well enough. */
export const acceptsTrade = (state: GameState, ai: EmpireId, proposer: EmpireId): boolean =>
  relationOf(state, ai, proposer)?.status === 'peace' && attitudeOf(state, ai, proposer).attitude >= TRADE_ATTITUDE.accept

function signTrade(state: GameState, a: EmpireId, b: EmpireId): GameState {
  const s = withRelation(state, a, b, { trade: true })
  const cleared = { ...s, proposals: s.proposals.filter((p) => !(p.kind === 'trade' && pairKey(p.from, p.to) === pairKey(a, b))) }
  return logEvent(logEvent(cleared, a, { key: 'log.tradeSigned', params: { empire: b } }), b, { key: 'log.tradeSigned', params: { empire: a } })
}

/** An offer of a trade agreement: a computer rival answers at once, the player gets a proposal. */
export function proposeTrade(state: GameState, empireId: EmpireId, target: EmpireId): GameState {
  const s = withRelation(state, empireId, target, { lastProposal: state.tick })
  if (s.empires[target].isPlayer) return offerToPlayer(s, empireId, target, 'trade')
  if (acceptsTrade(s, target, empireId)) return signTrade(s, empireId, target)
  return logEvent(s, empireId, { key: 'log.tradeRefused', params: { empire: target } })
}

/** Ends the agreement; the other side holds it against the canceller for a while. */
export function cancelTrade(state: GameState, empireId: EmpireId, target: EmpireId): GameState {
  const s = withRelation(state, empireId, target, { trade: false, tradeCancelled: { by: empireId, tick: state.tick } })
  return logEvent(logEvent(s, empireId, { key: 'log.tradeEnded', params: { empire: target } }), target, { key: 'log.tradeEnded', params: { empire: empireId } })
}

/** Credits handed over; the receiver remembers the gift (see attitude.ts). */
export function giveCredits(state: GameState, empireId: EmpireId, target: EmpireId, credits: number): GameState {
  const giver = state.empires[empireId]
  const receiver = state.empires[target]
  let s: GameState = {
    ...state,
    empires: { ...state.empires, [empireId]: { ...giver, credits: giver.credits - credits }, [target]: { ...receiver, credits: receiver.credits + credits } },
  }
  const gifts = [...relationOf(s, empireId, target)!.gifts, { from: empireId, credits, tick: s.tick }]
  s = withRelation(s, empireId, target, { gifts })
  s = logEvent(s, empireId, { key: 'log.giftSent', params: { empire: target, amount: credits } })
  return logEvent(s, target, { key: 'log.giftReceived', params: { empire: empireId, amount: credits } })
}

/** The player's answer to an offer: peace or trade if accepted (and still possible), otherwise the offer is gone. */
export function answerProposal(state: GameState, proposalId: number, accept: boolean): GameState {
  const proposal = state.proposals.find((p) => p.id === proposalId)!
  const s = { ...state, proposals: state.proposals.filter((p) => p.id !== proposalId) }
  const relation = relationOf(s, proposal.from, proposal.to)
  if (proposal.kind === 'trade') {
    if (accept && relation?.status === 'peace' && !relation.trade) return signTrade(s, proposal.from, proposal.to)
    return logEvent(s, proposal.from, { key: 'log.tradeRefused', params: { empire: proposal.to } })
  }
  if (accept && relation?.status === 'war') return makePeace(s, proposal.from, proposal.to)
  return logEvent(s, proposal.from, { key: 'log.peaceRefused', params: { empire: proposal.to } })
}

/** Daily: offers past their time, or no longer meaningful (peace or war came another way, an empire is out), lapse. */
export function expireProposals(state: GameState): GameState {
  const live = state.proposals.filter(
    (p) =>
      p.expiresAt > state.tick &&
      (p.kind === 'peace'
        ? relationOf(state, p.from, p.to)?.status === 'war'
        : relationOf(state, p.from, p.to)?.status === 'peace' && !relationOf(state, p.from, p.to)?.trade) &&
      state.empires[p.from].eliminatedAt === null &&
      state.empires[p.to].eliminatedAt === null,
  )
  return live.length === state.proposals.length ? state : { ...state, proposals: live }
}

/**
 * First contact: empires that see one another's colony or fleet for the first time get a
 * relation (at peace) and are told. Called at every visibility update.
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
      s = withRelation(s, a, b, firstRelation(s.tick))
      s = logEvent(logEvent(s, a, { key: 'log.firstContact', params: { empire: b } }), b, { key: 'log.firstContact', params: { empire: a } })
    }
  }
  return s
}
