// How a computer rival feels about another empire (diplomacy): −100 to 100, worked out from
// the state each time with its reasons (like morale), never stored. Numbers in
// data/diplomacy.ts (ATTITUDE).
import { fleetsStrength } from '../ai/strength'
import { ATTITUDE, ATTITUDE_WORDS, ESPIONAGE_ATTITUDE, GIFTS, TRADE_ATTITUDE_BONUS, TRADE_CANCELLED } from '../data/diplomacy'
import { MEGAPROJECT_ATTITUDE } from '../data/megaprojects'
import { COLONISABLE } from '../data/planets'
import { TICKS_PER_DAY } from '../data/time'
import { systemsInRange } from '../galaxy/graph'
import { siteShare, unfinishedSites } from '../megaprojects/sites'
import { pairKey, relationOf } from './relations'
import { coloniesOf, fleetAttack, fleetsAt } from '../state'
import type { EmpireId, GameState, SystemId } from '../types'

export type AttitudeReason =
  | 'temperament'
  | 'border'
  | 'landHunger'
  | 'atWar'
  | 'grudge'
  | 'betrayal'
  | 'reputation'
  | 'trespass'
  | 'commonEnemy'
  | 'stronger'
  | 'weaker'
  | 'trade'
  | 'tradeCancelled'
  | 'gifts'
  | 'espionage'
  | 'megaproject'

export interface AttitudeFactor {
  reason: AttitudeReason
  points: number
}

/** What is left of something that fades over `days` days, `ticks` after it happened (1 → 0). */
const fade = (ticks: number, days: number) => Math.max(0, 1 - ticks / (days * TICKS_PER_DAY))

/** A free planet it could settle, among the systems it knows. */
function hasRoomToSettle(state: GameState, empireId: EmpireId): boolean {
  const knowledge = state.empires[empireId].knowledge
  return Object.values(state.planets).some((p) => knowledge[p.systemId] && COLONISABLE[p.type] && !p.colony && !p.ruin)
}

/** `ai`'s attitude toward `other`, with the reasons behind it. */
export function attitudeOf(state: GameState, ai: EmpireId, other: EmpireId): { attitude: number; factors: AttitudeFactor[] } {
  const factors: AttitudeFactor[] = []
  const add = (reason: AttitudeReason, points: number) => {
    const rounded = Math.round(points)
    if (rounded !== 0) factors.push({ reason, points: rounded })
  }
  const relation = relationOf(state, ai, other)
  const empire = state.empires[ai]

  add('temperament', ATTITUDE.temperament[empire.temperament])

  const own = coloniesOf(state, ai)
  const near = systemsInRange(state, own.map((p) => p.systemId), ATTITUDE.borderLanes)
  if (coloniesOf(state, other).some((p) => near.has(p.systemId))) add('border', ATTITUDE.border)
  if (!hasRoomToSettle(state, ai)) add('landHunger', ATTITUDE.landHunger)

  if (relation?.status === 'war') add('atWar', ATTITUDE.atWar)
  else if (relation?.warEndedAt != null) add('grudge', ATTITUDE.grudge * fade(state.tick - relation.warEndedAt, ATTITUDE.grudgeDays))

  // Broken treaties: with it (betrayal), and with anyone else (reputation).
  const betrayals = (relation?.broken ?? []).filter((b) => b.by === other)
  add('betrayal', betrayals.reduce((sum, b) => sum + ATTITUDE.betrayal * fade(state.tick - b.tick, ATTITUDE.betrayalDays), 0))
  let reputation = 0
  for (const [key, r] of Object.entries(state.relations)) {
    if (key === pairKey(ai, other)) continue
    for (const b of r.broken) if (b.by === other) reputation += ATTITUDE.reputation * fade(state.tick - b.tick, ATTITUDE.betrayalDays)
  }
  add('reputation', Math.max(ATTITUDE.reputationMin, reputation))

  // Their warships parked in its colony systems while at peace.
  if (relation?.status === 'peace') {
    const ownSystems = new Set<SystemId>(own.map((p) => p.systemId))
    const trespassing = [...ownSystems].some((id) => fleetsAt(state, id).some((f) => f.owner === other && fleetAttack(f) > 0))
    if (trespassing) add('trespass', ATTITUDE.trespass)
  }

  // A common enemy: a third empire both are at war with.
  const common = state.empireOrder.some(
    (third) =>
      third !== ai &&
      third !== other &&
      state.empires[third].eliminatedAt === null &&
      relationOf(state, ai, third)?.status === 'war' &&
      relationOf(state, other, third)?.status === 'war',
  )
  if (common) add('commonEnemy', ATTITUDE.commonEnemy)

  // Trade and gifts.
  if (relation?.trade) add('trade', TRADE_ATTITUDE_BONUS)
  if (relation?.tradeCancelled?.by === other) add('tradeCancelled', TRADE_CANCELLED.points * fade(state.tick - relation.tradeCancelled.tick, TRADE_CANCELLED.days))
  const given = (relation?.gifts ?? []).filter((g) => g.from === other).reduce((sum, g) => sum + (g.credits / GIFTS.creditsPerPoint) * fade(state.tick - g.tick, GIFTS.days), 0)
  add('gifts', Math.min(GIFTS.max, given))

  // Spies of theirs it caught.
  const spying = (relation?.incidents ?? [])
    .filter((i) => i.by === other)
    .reduce((sum, i) => sum + ESPIONAGE_ATTITUDE.points * fade(state.tick - i.tick, ESPIONAGE_ATTITUDE.days), 0)
  add('espionage', Math.max(ESPIONAGE_ATTITUDE.min, spying))

  // Megaprojects: everyone fears who builds or holds one.
  const [site] = unfinishedSites(state, other)
  const { machines } = state.empires[other]
  add(
    'megaproject',
    (site ? MEGAPROJECT_ATTITUDE.site + MEGAPROJECT_ATTITUDE.siteDone * siteShare(site) : 0) +
      Math.max(MEGAPROJECT_ATTITUDE.machinesMin, MEGAPROJECT_ATTITUDE.machine * machines.length),
  )

  // Their forces it has seen against its own fleets.
  const mine = fleetsStrength(state, Object.values(state.fleets).filter((f) => f.owner === ai))
  const theirs = Object.values(state.ai[ai]?.threats ?? {})
    .filter((t) => t.owner === other)
    .reduce((sum, t) => sum + t.strength, 0)
  if (theirs > 0 && theirs >= ATTITUDE.strongerRatio * mine) add('stronger', ATTITUDE.stronger)
  else if (theirs > 0 && mine > 0 && theirs <= ATTITUDE.weakerRatio * mine) add('weaker', ATTITUDE.weaker)

  const attitude = Math.max(-100, Math.min(100, factors.reduce((sum, f) => sum + f.points, 0)))
  return { attitude, factors }
}

/** The word for an attitude: hostile, wary, neutral, friendly or warm. */
export function attitudeWord(attitude: number): (typeof ATTITUDE_WORDS)[number]['word'] {
  let word: (typeof ATTITUDE_WORDS)[number]['word'] = ATTITUDE_WORDS[0].word
  for (const w of ATTITUDE_WORDS) if (attitude >= w.from) word = w.word
  return word
}
