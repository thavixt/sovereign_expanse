// Diplomacy (see docs/DIPLOMACY.md and diplomacy.ts).

/** After a peace treaty, neither side can declare war for this many days. */
export const TRUCE_DAYS = 100
/** A computer rival accepts peace only after this many days at war… */
export const MIN_WAR_DAYS = 90
/** …and only when it is war-weary: weaker than this share of the enemy's strength it has seen, */
export const PEACE_STRENGTH_RATIO = 0.8
/** …or it has lost more colonies to them than it took, or nothing was fought for this many days. */
export const QUIET_WAR_DAYS = 120
/** A rival that has taken colonies in a war is content to end it after this many days… */
export const CONTENT_WAR_DAYS = 240
/** …and any war has exhausted both sides after this many. */
export const EXHAUSTED_WAR_DAYS = 400

/** A rival refuses peace while its attitude toward the proposer is this low or lower. */
export const PEACE_ATTITUDE_MIN = -60
/** After offering peace to an empire, a computer rival waits this long before offering again. */
export const PROPOSAL_COOLDOWN_DAYS = 60
/** Days an offer to the player waits for an answer. */
export const PROPOSAL_DAYS = 15

/** A computer rival's temperament (set at the start, from the seed): it shifts its attitudes and how readily it goes to war. */
export const TEMPERAMENTS = ['aggressive', 'balanced', 'peaceful'] as const

/** What makes up an AI's attitude toward another empire (points, −100 to 100 in all). */
export const ATTITUDE = {
  temperament: { aggressive: -15, balanced: 0, peaceful: 15 },
  /** One of its colonies within BORDER_LANES of one of theirs. */
  borderLanes: 2,
  border: -15,
  /** It has no free planet left to settle: it covets its neighbours' worlds. */
  landHunger: -15,
  atWar: -30,
  /** A war that ended recently, fading to nothing over GRUDGE_DAYS. */
  grudge: -20,
  grudgeDays: 300,
  /** They broke a peace treaty with it, fading over BETRAYAL_DAYS. */
  betrayal: -40,
  betrayalDays: 600,
  /** They broke peace treaties with others: per treaty, down to reputationMin, fading likewise. */
  reputation: -10,
  reputationMin: -30,
  /** Their warships stopped in its colony systems while at peace. */
  trespass: -10,
  /** Both at war with a third empire. */
  commonEnemy: 15,
  /** Their forces it has seen against its own: far stronger (it fears them) or far weaker (prey). */
  strongerRatio: 2,
  stronger: 10,
  weakerRatio: 0.5,
  weaker: -10,
} as const

/** Attitudes from these on get these words: hostile, wary, neutral, friendly, warm. */
export const ATTITUDE_WORDS = [
  { word: 'hostile', from: -100 },
  { word: 'wary', from: -49 },
  { word: 'neutral', from: -9 },
  { word: 'friendly', from: 10 },
  { word: 'warm', from: 40 },
] as const

/** A computer rival declares war on an empire it's at peace with only at or below this attitude. */
export const WAR_ATTITUDE = { aggressive: -10, balanced: -30, peaceful: -50 } as const
/** A rich rival is bolder: its threshold rises by up to this much as its credits approach AI_BOLD_CREDITS. */
export const WAR_WEALTH_BOLDNESS = 30
/** It starts a second war only if its strength is this many times what its plan needs. */
export const SECOND_WAR_STRENGTH = 1.5

/** A trade agreement pays each side this many credits a day… */
export const TRADE_CREDITS = 2
/** …plus this many per colony of its partner. */
export const TRADE_PER_COLONY = 0.5
/** A computer rival agrees to trade at this attitude or better, and offers it from `offer` on. */
export const TRADE_ATTITUDE = { accept: 10, offer: 25 } as const
/** Gifts and trade in attitudes: points per credits given (up to `max`, fading over `days`), an agreement, and one cancelled on it (fading over `cancelDays`). */
export const GIFTS = { creditsPerPoint: 20, max: 30, days: 200 } as const
export const TRADE_ATTITUDE_BONUS = 15
export const TRADE_CANCELLED = { points: -10, days: 200 } as const
/** Spies of theirs it caught: points each, down to `min`, fading over `days`. */
export const ESPIONAGE_ATTITUDE = { points: -15, min: -45, days: 200 } as const
/** Gifts the diplomacy panel offers. */
export const GIFT_AMOUNTS = [100, 500] as const
