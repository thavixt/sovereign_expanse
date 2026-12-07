# Diplomacy: plan

Today every empire is at war with every other from the first day. This plan adds relations
between empires:
- **Status:** war or peace, with a truce after a peace treaty.
- **Attitudes:** the computer rivals' attitudes, with the reasons behind them.
- **Treaties:** trade agreements and gifts.
- **Screen:** a diplomacy screen.

It's built in three stages, one commit each, and roadmap item #2 in AGENTS.md. All numbers
are starting points for balancing and go in `src/game/data/diplomacy.ts`.

**Switch:** a new-game option, **Diplomacy** (`GameOptions.diplomacy`, on by default; absent
means off for old saves). Off, everyone is always at war, as now. Rule tests run with it off
(`OPTIONS` in `__tests__/helpers.ts`), so they keep testing the war rules. The diplomacy
tests turn it on.

**Pirates:** always at war with everyone. They have no relations and no diplomacy.

## Where hostility is decided today

Each of these must ask "are these two at war?" instead of "are these two different?":

| Where | What |
| --- | --- |
| `state.ts` | `hostileArmedFleetAt`, `enemyFleetAt` (sieges, morale, colonising) |
| `combat.ts` | Who is present in a battle, volleys, outcomes (`armedEmpires`), `isShipBattle`, lane battles (`engageOnLanes`), the Suicide Bomber |
| `movement.ts` | Interception (`blockedBy`), `log.enemyFleetArrived` |
| `commands.ts` | `colonise` (hostiles present), `invade` (via sieges), `firePlanetLaser`, `dropAtomicBomb` |
| `unrest.ts` | The empire a colony defects to: "the one with an armed fleet in its system" |
| `ai/` | Its memory of threats, threatened colonies, attack targets |
| `tactical/engine.ts` | `hostile(a, b)`, and who takes part in a 2D battle |

## Stage 1: War and peace (built)

Built as planned, except the panel's key: T, since D pans the map (WASD).

The rules for relations, with the AI kept close to today's behaviour.

**State:**
- **Relations:** `GameState.relations`, keyed by the pair (`pairKey(a, b)`, the two ids in
  order). Each entry is `Relation`:

  ```
  { status: 'war' | 'peace', since: tick, truceUntil: tick | null }
  ```

- **No entry means not yet met.**
- **Helpers** (`diplomacy.ts`):
  - `relationOf(state, a, b)`;
  - `atWar(state, a, b)`: true for two different empires when diplomacy is off, when
    either is the pirates, or when their relation is `war`.

  Empires that haven't met are not at war.

**Contact:**
- **When:** the first time an empire sees another's colony or fleet, at the visibility
  update.
- **What it does:** a relation is created and both get `log.firstContact`.
- **Status at first:** war in this stage, so play is unchanged. Stage 2 makes it peace.

**Commands:**

| Command | Effect | Refused when |
| --- | --- | --- |
| `declareWar { empireId, target }` | The relation becomes war; both get `log.warDeclared` | Not met (`error.notMet`), already at war, during a truce (`error.truce`) |
| `proposePeace { empireId, target }` | To an AI: it answers at once (see AI) | At peace already, or a 2D battle between them is waiting (`error.fleetInBattle`) |
| | To the player: it becomes a proposal (stage 2) | |

**Peace:**
- The relation becomes peace, with a truce: `truceUntil` = now + `TRUCE_DAYS` (100).
  Neither side can declare war until then.
- Battles between them end at once: the reports are filed as a draw for both, sieges
  lift, and any pending lane battle between only them ends.
- Fleets stay where they are.
- Both get `log.peaceSigned`.

**While at peace:**
- Fleets share systems without fighting: no interception, no lane battles, no sieges.
- Colonising isn't blocked by their fleets, and invading them is impossible.
- Superweapons need war (`error.notAtWar`).
- Their warships in your colony systems don't lower morale.

**Battles with three or more empires:**
- A volley targets only empires at war with the one firing.
- A battle starts or goes on while any two present empires at war can hurt each other.
- **Outcomes:** a side wins if it's still armed and no empire at war with it is. Sides
  that are still armed alongside an enemy that is also armed draw. Unarmed sides lose.
- **2D battles:**
  - Only units of empires at war with each other fight (`hostile` checks a relation table
    passed in from the state).
  - A battle is fought in 2D when the player is at war with someone present.

**AI in this stage:**
- **Peace proposals:** it accepts one when war-weary. That means at war at least
  `MIN_WAR_DAYS` (90), and either:
  - its strength (`ai/strength.ts`, from its memory) is below `PEACE_STRENGTH_RATIO` (0.8)
    × the other side's seen strength; or
  - it lost more colonies to that empire than it took in this war; or
  - nothing has been fought between them for `QUIET_WAR_DAYS` (120).
- **Otherwise:** it refuses (`log.peaceRefused`, with the reason). It never declares war
  or proposes peace itself yet.
- **What it targets:** only empires it's at war with.

**UI: the Diplomacy panel** (a top-bar button and the D key; `DiplomacyPanel`):
- **One card per empire you've met:**
  - colour and name;
  - a status badge: War, Peace, or Truce (N days left);
  - days since the status changed;
  - the colonies of theirs you know of.
- **Buttons on each card:** Declare war (two clicks, like other destructive buttons) and
  Propose peace.
- **Hidden:** when diplomacy is off.

**Fleet and system panels:** a foreign fleet shows "(war)" or "(peace)" after its owner.

**Auto-pause:** "A rival declares war on you" is a new option, `warDeclared`, on by default.

**Tests:**
- **Contact:** it creates a relation.
- **Commands:** `declareWar` and `proposePeace`, and their refusals.
- **At peace:**
  - no battle, interception or lane battle;
  - no siege, so no invasion;
  - colonising isn't blocked;
  - no superweapons.
- **Mixed battles:** in a three-empire battle with two at peace, only the warring pairs
  shoot.
- **Making peace:** it ends a battle and lifts a siege.
- **Truce:** it blocks declaring war.
- **2D:** the engine leaves peaceful units alone.
- **AI:** it accepts peace only when war-weary.
- **Diplomacy off:** everything behaves as today.
- **Persistence and simulations:** the save round trip, and the bot simulations with
  diplomacy on and off.

## Stage 2: Attitudes and AI diplomacy (built)

Built as planned, with these changes from tuning in AI games (before them, two of four
games had no war at all, and wars never ended because the winner never grew weary):

- **Land hunger:** a new attitude factor, −15, when it has no free planet left to settle.
- **Wealth:** a rich rival is bolder, with its war threshold up to +30 higher as its credits
  approach `AI_BOLD_CREDITS`.
- **Two more ways to tire of a war:** content (it took colonies, after 240 days) and
  exhausted (any war, after 400 days).
- **Treaties:** only a signed peace counts as a treaty, so only breaking one hurts
  reputation. Merely having met doesn't count.
- **Offers to the AI-controlled "player":** answered by the AI, which only happens in
  simulations.

The rivals start at peace, form opinions, declare wars and make peace on their own.

**Contact:** it now creates **peace**, with no truce.

**Attitude** (`attitudeOf(state, ai, other)` in `diplomacy.ts`):
- **What it is:** how an AI feels about another empire, −100 to 100. Like morale, it's
  worked out from the state each time, with a list of reasons (`AttitudeFactor[]`, shown
  in the panel). It starts from 0.
- **Factors:**

  | Factor | Points |
  | --- | --- |
  | Temperament (see below) | −15 / 0 / +15 |
  | Shared border: one of its colonies within `BORDER_LANES` (2) of one of theirs | −15 |
  | At war now | −30 |
  | War ended less than `GRUDGE_DAYS` (300) ago | −20, fading to 0 |
  | They broke a peace with it (declared war during peace) | −40, fading over `BETRAYAL_DAYS` (600) |
  | They broke a peace with anyone else: reputation | −10 each, up to −30, fading likewise |
  | Their warships stopped in its colony systems at peace (trespassing) | −10 |
  | A common enemy (both at war with a third empire) | +15 |
  | Trade agreement (stage 3) | +15 |
  | Gifts (stage 3) | + credits ÷ `GIFT_CREDITS_PER_POINT` (20), up to +30, fading over `GIFT_DAYS` (200) |
  | Strength: they're far stronger | +10 (it fears them) |
  | Strength: they're far weaker | −10 (it sees prey) |

- **The words shown:** hostile (−50 and below), wary (to −10), neutral, friendly (from 10)
  and warm (from 40).

**What it keeps:**
- `Relation` gains a history: `brokenBy: { empire, tick }[]` and `warEndedAt`.
- `Empire.reputation` events give the reputation factor.
- Gifts are kept as `{ from, credits, tick }` in the relation.

**Temperament:** each AI gets one at setup, from the seed: aggressive, balanced or
peaceful (`Empire.temperament`). Stage 1 of the species roadmap can later replace it with
traits.

**AI decisions** (on its turns, a new `planDiplomacy` before the military):
- **Declaring war:** it declares on the empire its military plan would attack. The
  cheapest known colony, chosen as today but among empires at peace too. It declares if
  all of these hold:
  - the day ≥ `firstAttackDay` for its difficulty (as today);
  - no truce;
  - its attitude toward them ≤ `WAR_ATTITUDE` (aggressive −10, balanced −30,
    peaceful −50);
  - its strength is ready for the attack (as today: `attackRatio` and boldness).

  Breaking a peace this way counts as broken (reputation).
- **Wars:** at most one war it started at a time, unless it's at more than 1.5× its
  strength target.
- **Peace:** it proposes peace when war-weary (stage 1's rule). It accepts or refuses the
  player's proposals by the same rule, plus attitude above −60.
- **Rival against rival:** proposals between AIs are answered at once by these rules.

**Proposals to the player** (`GameState.proposals`):
- **What:** `{ id, from, to, kind: 'peace' | 'trade', expiresAt }`, waiting
  `PROPOSAL_DAYS` (15).
- **How they show:** a pause and a dialog (like the random event dialog) with Accept /
  Decline, plus a list in the Diplomacy panel.
- **Commands:** `answerProposal { empireId, proposalId, accept }`.
- **Auto-pause:** "A rival proposes a treaty" (`proposal`), on by default.

**UI:** each Diplomacy card shows the AI's attitude to you (word and number), with its
reasons expandable like morale.

**How to play:** a Diplomacy tab.

**Tests:**
- **Attitude:** each factor.
- **Contact:** it now starts at peace.
- **AI declaring war:**
  - it declares war only past its threshold and day;
  - it never declares during a truce;
  - breaking a peace costs reputation with everyone.
- **AI peace:** it proposes peace when war-weary.
- **Proposals:** they expire, and accepting and declining work.
- **Balance check:** AI-vs-AI games still see wars (record how many, and colonies taken).

## Stage 3: Trade agreements and gifts (built)

Built as planned. In AI games rivals sign only 1–3 agreements in 1,500 days, since neighbours
rarely reach +25. The player can earn one with gifts.

**Trade agreement:**
- **Propose:** `proposeTrade { empireId, target }`, at peace only.
- **AI answer:** it accepts at attitude ≥ `TRADE_ATTITUDE` (10), and proposes to empires at
  ≥ 25.
- **What it gives:** each side `TRADE_CREDITS` (2) + `TRADE_PER_COLONY` (0.5) × the
  other's colonies credits a day. It's a line in the top bar's credits breakdown and in
  `EmpireReport`.
- **How it ends:**
  - automatically, when war breaks out between them;
  - `cancelTrade` ends it (attitude −10 for the cancelled-on side, fading).
- **Logs:** `log.tradeSigned` and `log.tradeEnded`.

**Gifts:**
- `giveCredits { empireId, target, credits }` (100 / 500 buttons) pays the credits to the
  target, which gains attitude (see stage 2).
- The AI doesn't give gifts.

**UI:**
- Trade buttons and the trade income on the Diplomacy cards.
- The credits breakdown gets a "Trade agreements" line.

**Tests:**
- trade income, and its end on war;
- the AI's acceptance;
- gifts raise attitude and fade.

## Later ideas (not in this plan)

- **Alliances:** shared sight, and allies join each other's defensive wars.
- **Demands:** tribute demands from strong rivals ("pay 300 credits or war").
- **Victory:** a diplomatic victory, for example when every remaining rival is allied or at
  warm attitude for N days.
- **Cooperation:** shared research agreements, and open or closed borders (trespassing as
  a rule rather than an attitude).
- **Galactic council:** votes on galaxy-wide rules.
