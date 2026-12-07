# Random events, part 2: plan

More things that happen to an empire on their own: unrest and secession, travelling
merchants, a few new one-off events, and pirate raiders. Built in four stages, one commit
each. All numbers are starting points for balancing and go in `src/game/data/`.

Everything here is switched off with the existing **Random events** toggle on the start
screen (`GameOptions.randomEvents`), and rule tests run without it, as now.

## Where things stand

- `events.ts` runs once a day after the economy. With `EVENT_CHANCE` (2%), each empire
  still in the game gets one event, picked by `EVENT_WEIGHTS` among those that can happen
  to it. Every effect is immediate, so events keep no state.
- Each event logs `log.event.<name>`. For the player, it pauses the game and opens
  `RandomEventDialog`, with a button to what it touched (if the auto-pause option is on).
- Morale (0–100) is worked out every day from the colony's conditions and kept nowhere. It
  only scales building output.

This plan adds the first events with **lasting state**: an unrest counter per colony,
merchant offers waiting for an answer, and pirate fleets with orders. Each such stage
bumps `SAVE_VERSION` and extends the checks in `save.ts`.

## Stage 1: Unrest and secession (built)

Morale becomes a risk, not just a multiplier. A colony that stays miserable for a long
time breaks away and joins another empire. The player sees it coming and can act.

**Rules** (`unrest.ts`, numbers in `data/unrest.ts`):

- **Unrest:** `Colony.unrest` counts days of unrest. Every daily update, after the economy:
  - below `UNREST_MORALE` (15) morale, it goes up by 1;
  - otherwise it goes down by `UNREST_RECOVERY` (2), to a minimum of 0.

  So a short spell of good morale doesn't wipe it out at once.
- **Typical cases:**
  - A built-out colony is crowded (−15) and, with Habitat Domes, has idle workers (−10):
    25 morale before sprawl. With sprawl −11 or worse (a large empire), it is in unrest.
  - A staffed Defense Battery (+5) or room to grow (+5 instead of −15) lifts it out.
  - (Tuned from 20 after AI games: at 20 every mid-sized empire was in unrest and up to 23
    colonies seceded per game; at 15 it is 0–3.)
  - Those remedies are visible and cheap.
- **Warning:** the day a colony's unrest reaches `UNREST_WARNING_DAYS` (30), its owner gets
  `log.colonyUnrest`, a warning.
- **Secession:** from `SECESSION_DAYS` (60) of unrest on, each day there's a
  `SECESSION_CHANCE` (5%) chance it breaks away. It can't while:
  - it's the empire's homeworld (`homeSystemId`);
  - one of its owner's armed fleets is stopped in its system (a garrison holds it).
- **Who it joins:**
  1. the empire with an armed fleet in its system, if there is one (a besieger, say);
  2. otherwise the nearest other empire still in the game, by lanes from any of its
     colonies, with ties broken by empire order.

  With no other empire left, nothing happens.
- **What changes hands:** the colony keeps its population and buildings, like a capture
  but peaceful. Its queues, continuous production and rally point are cleared, and its
  unrest and defense start at 0. Logs: `log.colonySeceded` for the old owner (a warning)
  and `log.colonyDefected` for the new one.
- **Elimination:** losing a last colony this way eliminates the empire as usual. The
  homeworld can't secede, but a captured homeworld no longer protects its old owner.

**AI:** a colony of its own with unrest gets a Defense Battery first (if it has none),
otherwise a Habitat Dome. This is a new top priority in its construction choice.

**UI:**

| Where | What |
| --- | --- |
| Planet view | An "Unrest: N days" line under morale, amber from 1 day and red from `SECESSION_DAYS`, with a hint on what helps |
| Event log | `log.colonyUnrest` and `log.colonySeceded` shown as warnings |
| Auto-pause | `log.colonySeceded` counts as "A colony is lost" |
| How to play | A paragraph in the colonies rules |

**Tests:**
- **Counting:** unrest rises and falls.
- **Warning:** it's logged once.
- **Secession:** it happens after the threshold with a forced RNG, never for a capital or a
  garrisoned colony, and goes to the besieger, otherwise the nearest empire.
- **Off switch:** nothing happens with random events off.
- **Eliminations and saves:** an empire losing its last colony this way is eliminated, and
  the state survives a save round trip.

## Stage 2: Travelling merchants (built)

A merchant docks at one of the empire's colonies with a deal. It stays for a while and
leaves if no one takes it up. This is the first event that asks the player something.

**Rules** (in `events.ts` and `merchants.ts`, numbers in `data/events.ts`):

- **The event:** `merchant` (weight 3). It creates a `TradeOffer` in `GameState.offers`:

  ```
  { id, empireId, planetId, kind, …, expiresAt }
  ```

  It logs `log.event.merchant` with `{ planet, offer }`.
- **Kinds** (picked at random among those that make sense):

  | Kind | Deal | Price |
  | --- | --- | --- |
  | `ship` | A warship | `MERCHANT_SHIP_MARKUP` (1.5) × its credits + alloys, in credits |
  | `buyAlloys` | `MERCHANT_ALLOYS` (100) alloys | 150 credits |
  | `sellAlloys` | 100 of the empire's alloys | 120 credits |

  - **Which ship:** preferably one the empire can't build yet, otherwise any warship.
  - **`sellAlloys`:** only offered when the empire has 200+ alloys.
- **Answering:** with `acceptOffer` / `declineOffer` (`{ empireId, offerId }`). Accepting
  checks the price can be paid (`error.cannotAfford`) and that the offer is still there
  (`error.offerGone`).
  - A bought ship appears at the offer's colony as a fleet of its own.
  - If the colony was lost in the meantime, the offer is gone.
- **Expiry:** offers last `OFFER_DAYS` (20) days. Expired offers are dropped at the daily
  update, logging `log.merchantLeft`.
- **Limit:** at most one open offer per empire. A second merchant doesn't come while one
  is waiting.

**AI:** every day it accepts:
- a ship offer if it would still keep `AI_RUSH_RESERVE` credits;
- buying alloys when it has fewer than `AI_ALLOY_RESERVE`;
- selling alloys when it has more than 4 × that.

Otherwise it lets the offer expire.

**UI:**
- **Dialog:** for a merchant, `RandomEventDialog` shows the deal and three buttons: Buy
  (price), Decline, and Later (closes the dialog and leaves the offer open).
- **Planet view:** a "Merchant in orbit" box at the colony while the offer lasts, with the
  same buttons and the days left.
- **How to play:** a sentence in the events text.

**Tests:**
- **Each kind:** what it costs and gives.
- **Refusals:** not enough credits, an offer already gone.
- **Lifetime:** expiry, and one offer at a time.
- **Lost colony:** the offer goes with it.
- **AI:** it buys when rich.
- **Saves:** the save round trip.

## Stage 3: New one-off events (built)

Immediate effects, like today's events, for more variety:

| Event | Effect | Good or bad | Dialog button |
| --- | --- | --- | --- |
| `solarFlare` | A system where the empire has a fleet: every ship there, of any owner, loses `SOLAR_FLARE_DAMAGE` (30%) of its max hull, to at least 1 hull (no one is destroyed) | bad | Show the system |
| `mutiny` | A ship (not the last of a fleet's warships) in a fleet at least `MUTINY_MIN_LANES` (3) lanes from all of the empire's colonies deserts and is gone (`shipsLost`) | bad | Show the fleet |
| `ancientRuins` | A colony with a rough tile: the tile becomes plain (buildable), plus `RUINS_CREDITS` (60) credits | good | Show the planet |
| `refugees` | `REFUGEES_POPULATION` (2) population at a colony, even past its cap. Past the cap, it shrinks back by itself, and morale suffers while crowded | mixed (shown as good) | Show the planet |

**Tests:** each effect, and when it can't happen (no fleet, no rough tile, a fleet near
home).

## Stage 4: Pirate raiders (built)

Built as planned, with two numbers tuned after AI games: the event's weight is 6 (at 3, an
empire saw a raid only every ~580 days) and raids stay `PIRATE_STAY_DAYS` (40) days.

A pirate fleet appears at the edge of an empire's space, raids its weakest colony nearby,
and leaves after a while. Destroying pirates pays a bounty. Raids grow with the game's
age, so late-game warships have something to do.

**The pirate faction:**
- **One pseudo-empire,** `PIRATE_ID`, in `state.empires`, with `kind: 'pirates'` (other
  empires have `kind: 'empire'`). Combat, interception, sieges and battle reports work
  unchanged, since every empire is at war with every other.
- **Left out of:**
  - `empireOrder`, so no AI turn, top bar or end-screen row;
  - victory, so it's never eliminated and never counted as a rival;
  - the economy, so no upkeep, tax or research;
  - random events, auto-merge and visibility (it needs no sight).
- **Display:** a fixed colour (`PIRATE_COLOR`) and the name `t('pirates.name')`, through
  `empireName`.
- **Colonies:** it has none, and can't invade.

**The raid** (`pirateRaid` event, weight 3, from day `PIRATE_START_DAY` (120)):
- **Where it appears:** a system with no colony and no fleet, 2–3 lanes from one of the
  empire's colonies. If there's none, the event can't happen.
- **Its strength:** `PIRATE_BASE_POINTS` (3) + day ÷ `PIRATE_DAYS_PER_POINT` (100), up to
  `PIRATE_MAX_POINTS` (20), spent on ships:

  | Ship | Points | Available from day |
  | --- | --- | --- |
  | Frigate | 1 | start |
  | Destroyer | 1.5 | 300 |
  | Cruiser | 3 | 500 |

- **Log:** `log.event.pirateRaid` with `{ system, fleet }`. The target's owner is warned
  even without sight of it (a sighting report). Its dialog button shows the system.

**Pirate orders** (`pirates.ts`, run every day after the AI; state in
`GameState.pirates: Record<FleetId, { target: PlanetId; leavesAt: number }>`):
- **Target:** the colony of the raided empire with the lowest defense within
  `PIRATE_RANGE` (4) lanes of where it appeared, chosen again if that colony is lost or
  ruined.
- **Movement:** it sails there, which may cross other empires' fleets (interception
  applies), and fights there by the usual rules. Once the defense is down, the colony is
  besieged.
- **Plunder:** each day a raid besieges a colony, the colony's owner loses
  `PLUNDER_PER_POP` (2) × population credits (down to 0). It's logged once per raid.
- **Leaving:** after `PIRATE_STAY_DAYS` (60), or once its target is gone and no other is
  in range, the fleet vanishes at the next daily update (`log.piratesLeft` for the empires
  that can see it). It doesn't leave while in a battle.
- **Bounty:** each pirate ship destroyed pays `PIRATE_BOUNTY` (40) credits to every other
  empire that took part in that battle on the opposing side. This is paid where battle
  losses are applied (`log.pirateBounty`).

**AI:**
- **Defense:** nothing new. It sees pirate fleets as threats in its memory and defends
  its colonies as it does against rivals.
- **Targets:** it never targets the pirate faction, which has no colonies.

**UI:**
- **Map:** pirate fleets are drawn in the pirate colour.
- **Fleet panel:** it shows their name.
- **Battle reports and 2D battles:** they handle them like any empire.
- **How to play:** a paragraph.

**Tests:**
- **Faction:**
  - it exists only with random events on;
  - it's never eliminated, never gets an AI turn and pays no upkeep.
- **Raids:**
  - they spawn only in a free system near the target, with the right strength for the
    day;
  - pirates sail to and besiege the weakest colony and plunder it;
  - they leave on time.
- **Bounty:** it's paid.
- **AI simulations:** bot games with pirates still run, and the state survives a save
  round trip.

## Later ideas (not in this plan)

- **Independence:** a seceding colony with no empire to join becomes independent, owned by
  a neutral faction like the pirates.
- **A pirate haven:** a hidden base that keeps sending raiders until destroyed.
- **Space monsters:** one huge roaming ship, built on the pirate machinery.
- **Choice events:** an epidemic with "quarantine (pay) or let it run".
- **Bigger events:** anomalies for Scouts to investigate, timed booms and busts, closed
  hyperlanes, a supernova countdown.

## Scaling to the late game (built)

After the four stages, events were rescaled so they matter in a long game:

- **Income-based amounts:** windfalls, alloy caches, ruins, settlers, refugees and the
  merchant's alloy deals are now days of the empire's income or alloy output, or a share of
  a colony's cap, each with a minimum. The derelict ship is the best warship the empire can
  build.
- **Embezzlement:** capped at 10 days of income, so a full treasury isn't gutted.
- **Pirate raids:**
  - no longer capped at 20 points;
  - they grow with the victim's own fleets (30% of its strength, up to 80 points);
  - they bring Battleships from day 900;
  - they favour heavier ships.

In 1,500-day AI games, late windfalls are worth 1,000–1,600 credits and late raids are 14–16
heavier ships.
