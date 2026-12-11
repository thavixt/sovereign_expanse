# AGENTS.md — Sovereign Expanse

Guidance for AI agents (and humans) working on this repo.

## What this is

**Sovereign Expanse** is a real-time-with-pause space 4X game for the browser (PWA). It is
inspired by the genre of classic real-time space strategy games such as _Imperium
Galactica II_: a galaxy map, colonies with buildable surfaces, research, and fleets.

All names, factions, story, rules, numbers, visuals and audio are **original to this
project**. Do not copy races, characters, ship or building names, artwork, UI layouts or
text from any published game.

> **Status:** the first version (v1) is complete and playable from start to finish, and
> some roadmap items are built too (2D fleet and ground battles, superweapons, touch
> controls). [Game design](#game-design) describes the game as it is;
> [Rules and decisions in detail](#rules-and-decisions-in-detail) has the exact rules and
> where they live in the code. Keep this file in step with the code.

## Implementation status

**Built:**

- **Simulation:** galaxy generation (stars, hyperlanes, planets, surfaces, homeworlds), fog
  of war, the game loop with speed controls, fleets and movement (A\*, move / stop / split /
  merge / colonise / patrol), the daily economy (staffing, production, tax, upkeep, population
  growth, bankruptcy, administration, morale, adjacency bonuses), construction and shipyard
  queues (batches, continuous production, rally points, rush buying), random events,
  combat (in systems and on hyperlanes, interception at systems, sieges, repairs, battle
  reports), invasion, research (tech tree, effects, queue), superweapons, victory and
  defeat, and computer rivals (AI).
- **Playing it:** saving and continuing, options (auto-merge, autosave, auto-pause,
  sharp graphics, simulated or 2D battles), auto-pause, 2D fleet battles and 2D ground
  battles you command yourself, touch controls, and the screen kept on on tablets.
- **Espionage** (part of diplomacy): spy networks that reveal other empires' finances, colonies and
  fleets, missions (stealing research, sabotage, inciting unrest) and counter-intelligence.
- **Megaprojects:** game-changing projects, each worked on at a planet every empire sees and can
  capture: the Aegis, the Deep-Space Array, Lightspeed Travel, Orbital Lances and Cryptocurrency.
- **Screens:** start screen (with Continue, How to play, version), galaxy map, top bar,
  system panel, fleet panel, fleet list, planet view, research panel, diplomacy panel, event log, battle report, atomic
  bomb targeting, random event dialog, notices for rejected orders, options and the end
  screen.

**Next:** see the [Roadmap](#roadmap). A known gap: rush buying, administration and the
AI's larger fleets put a long game's credits to use, but the biggest empires still out-earn
what they can spend.

## Rules and decisions in detail

### Economy and colonies

- **Start:** each empire also gets 200 credits, 100 alloys (`START_CREDITS`,
  `START_ALLOYS`) and one Scout (`START_SHIPS`), all in `src/game/data/empires.ts`.
- **Paying:** buildings and ships are paid in full when queued. Cancelling refunds in
  full. Demolishing refunds nothing.
- **Population** is fractional (shown with one decimal). Each whole unit staffs one
  building. Over the cap (e.g. after demolishing a dome), population shrinks by the
  growth amount until it fits again.
- **Staffing order:** the oldest buildings get workers first (`Tile.builtAt`, then tile
  index), so the newest go unstaffed. A new colony's Shipyard often has no worker at
  first: ships can be queued, but they don't progress (the shipyard panel says so).
- **Bankruptcy:** while credits are negative at the daily update, buildings other than
  Trade Hubs are switched off in a seeded random order until the day's credit balance is
  no longer negative. Switched-off buildings neither produce nor cost upkeep, and
  construction and shipbuilding pause. A log entry marks going broke and recovering.
- **Batches:** the ×5 button next to a ship in the shipyard panel (or Ctrl/Cmd-click on the
  ship) queues 5 of it, as many
  as the empire can pay for (ordinary `buildShip` orders; it stops at the first refusal).
- **Continuous production** (the ♾ button next to a ship in the shipyard panel, or
  Shift-click on the ship; `setRepeatShip`):
  `Colony.repeatShip` makes the daily update queue another of that ship whenever the
  colony's ship queue is empty, paid as usual. When the empire can't pay, it waits and
  tries the next day. ♾ or Shift-click again (or "Stop" in the ship queue) turns it off.
- **Rally point** ("Send new ships to" under the shipyard, `RallyPointPicker`;
  `setRallyPoint`): `Colony.rallyPoint` is a planet in any charted system other than the
  colony's own (the picker offers the empire's other colonies). Each ship finished there
  forms its own fleet as usual and sets off for that planet's system at once
  (`advanceQueues` in `economy.ts`), so it isn't merged at the Shipyard; "Merge fleets that
  meet" merges it on arrival. A rally point to a colony lost since stays until changed. A
  captured colony starts without one (unless retaken: see below). The AI doesn't use it.
- **Retaken colonies** (`colonyOrders.ts`): when an empire loses a colony (captured or
  seceded), its ship queue (the ship types), continuous production and rally point are kept
  for it in `GameState.rememberedOrders` (by planet, then former owner; `rememberOrders` in
  `state.ts`). At the next daily update after that empire takes the colony back,
  `restoreOrders` gives them again as ordinary commands: the rally point, then each queued
  ship, paid as usual and stopping at the first one refused (credits, tech, limits), then
  continuous production. The memory is used up either way, and `log.ordersRestored` says
  how many ships were queued again. Every empire, the AI included, is treated alike.
- **Rush buying** (the ⚡ button next to the head of the construction or ship queue;
  `rush`): pays `rushCost` (`economy.ts`): `RUSH_COST_FACTOR` (2) × the item's credits +
  alloys × (days left − 1) ÷ its days, in credits. The head is set to 1 day left, so it
  is finished at the next daily update (if it would progress at all: a staffed Shipyard,
  not besieged, not bankrupt). Nothing to rush with 1 day left (`error.nothingToRush`).
  Cancelling a rushed item refunds its price, not the rush. On touch the button needs two
  taps, like cancelling.
- **Administration** (`administrationCost`, `ADMINISTRATION` in `data/economy.ts`): every
  colony beyond the first 5 costs credits a day, 0.3 × (colonies − 5)², so big empires pay
  for their size. It is part of `EmpireReport.credits` (`administration`), and the top bar's
  credits open a breakdown of the day's credits (`CreditsBreakdown`).
- **Adjacency bonuses** (`ADJACENCY` in `data/buildings.ts`, `hasAdjacencyBonus` /
  `neighbourTiles` in `economy.ts`): a working building with at least one finished building
  of the right type sharing a side gets its bonus once: Mine +0.5 alloys next to a Mine, Trade
  Hub +1 credit next to a Habitat Dome, Research Lab +1 next to a Research Lab, Defense
  Battery +10 defense next to a Defense Battery. The surface marks such tiles ✦, the tile
  line names the neighbour, and the build palette lists the rule. The AI places buildings
  where they get the bonus when it can.
- **Morale** (`moraleOf` in `economy.ts`, numbers in `data/morale.ts`): each colony has a
  morale of 0–100 worked out from its conditions every time (no state): base 50, capital
  +10, room to grow (population ≤ 80% of the cap) +5 or crowded (at the cap) −15, 2+ idle
  workers −10, a staffed Defense Battery +5, foreign agitators −15 (see Espionage), an armed enemy fleet in orbit −10 or besieged
  −25, and −2 per colony beyond the 5 free ones (down to −20). Building output (not
  defense, not tax) is multiplied by `moraleOutput`: 1 + (morale − 50) × 0.005, so ×0.75
  to ×1.25. `ColonyReport.morale` / `moraleFactors`; the planet view lists the reasons.
- **Random events** (`events.ts`, numbers in `data/events.ts`): after the economy each
  day, from day 30 on, each empire still in the game has a 2% chance of one event, picked
  by weight among those that can happen to it right now. Amounts follow the empire's size,
  so events still matter late in a game: days of its daily income (tax, building credits,
  trade) or alloy output (`dailyIncome` in `economy.ts`), or a share of a colony's cap, each
  with a minimum. Trade windfall (`WINDFALL`: 3 days of income, at least 40), alloy cache
  (5 days of alloy output, at least 30), research breakthrough (25% of the current project),
  settlers (10% of the colony's cap, at least 1, where there is room), ore discovery (a plain
  tile becomes ore), derelict ship (the best of Frigate, Destroyer, Cruiser and Battleship the
  empire can build, at a colony), ancient ruins (a rough tile becomes plain, plus 2 days of
  income, at least 60), refugees (15% of the cap, at least 2, at any colony, even past its
  cap, which then shrinks back), a merchant (see below), and the bad ones (`BAD_EVENTS`,
  shown as warnings): epidemic (−20% population of a colony of 3+), meteor strike (destroys
  a building, never a Shipyard), embezzlement (−15% of 500+ credits, but at most 10 days of
  income, at least 75: `EMBEZZLEMENT_CAP`), solar flare (in a system where the empire has a
  fleet stopped, every ship, whoever owns it, loses `SOLAR_FLARE_DAMAGE` (30%) of its full
  hull, keeping at least 1), mutiny (a ship deserts from a fleet of 2+ ships that is
  `MUTINY_MIN_LANES` (3) or more lanes from all the empire's colonies and not in a battle;
  it counts as lost), pirate raid (see below). Each logs `log.event.<name>` (the derelict ship's
  entry also names its new `fleet`). Every effect is
  immediate, so events keep no state (except the merchant's offer and pirate orders). The AI gets them too. They can be switched off for a
  new game (`GameOptions.randomEvents`, a toggle on the start screen; absent means on).
  Rule tests run without them (`OPTIONS` in `__tests__/helpers.ts`).
- **Event dialog** (`RandomEventDialog`): with the auto-pause option for random events on
  (default), one that strikes the player pauses the game and opens a small dialog
  (`randomEventId` in the store, set by `newRandomEvent` in `advance`): its title, the log
  text, and a button to what it touched: the planet (opens the planet view), the found ship
  (selects its fleet), the fleet a ship deserted (mutiny), the system (solar flare) or the research panel (breakthrough). Credit and alloy events have
  none. Continue (or Space) closes it and resumes; ✕, Esc or a click outside closes it
  and stays paused.
- **Merchants** (`merchants.ts`, numbers in `data/events.ts`): the `merchant` event docks
  a trader at one of the empire's colonies with one `TradeOffer` in `GameState.offers` (at
  most one per empire, so no second merchant while one waits): a warship for
  `MERCHANT_SHIP_MARKUP` (1.5) × its credits + alloys in credits, preferably one the empire
  can't build yet; alloys at 1.5 credits each; or (with twice the amount in stock) credits
  for its alloys at 1.2 each. The alloys are 10 days of its alloy output, at least 100,
  rounded to tens (`MERCHANT_ALLOYS`, `MERCHANT_ALLOY_PRICE`). `acceptOffer` pays and delivers (a ship forms its own fleet at the colony;
  `log.merchantDeal.<kind>`), `declineOffer` sends it away (both `error.offerGone` once it
  left). It leaves after `OFFER_DAYS` (20; `expireOffers`, daily before the events,
  `log.merchantLeft`), or silently once the colony changes hands. The event dialog shows
  the deal with Accept / Decline / Later (`MerchantOfferCard`), and so does the planet
  view ("Merchant in orbit") while it waits. The AI (`planOffers`, every day) takes a ship
  while keeping `AI_RUSH_RESERVE`, buys alloys below `AI_MERCHANT_ALLOYS.low` and sells
  them above `.high`.
- **Pirates** (`pirates.ts`, numbers in `data/pirates.ts`): the `pirateRaid` event (weight 6,
  from `PIRATE_START_DAY` (120)) puts a pirate fleet in a system with no colony and no fleet
  2–3 lanes from the nearest of the victim's colonies (`raidSystems`), worth
  `PIRATE_POINTS` (`raidPoints`: 3 + day ÷ 100, or 30% of the victim's own fleets in
  Frigates of equal strength if that is more, up to 80) of Frigates (1), Destroyers (1.5,
  from day 300), Cruisers (3, from day 500) and Battleships (9, from day 900), picked at
  random weighted by points so big raids bring heavier ships (`raidShips`). The victim gets `log.event.pirateRaid` even
  without sight of it (the dialog shows the system).
  - **The faction:** one pseudo-empire, `PIRATE_ID`, created with the first raid
    (`Empire.pirate`; `empireName` gives it its own name). It is in `state.empires` (fleets
    need an owner) but never in `empireOrder`, so it has no economy, AI, sight or events,
    is never eliminated, doesn't count as a rival and never owns colonies. `logEvent`
    ignores it. Combat sorts it after the empires (`turnRank`); the battle views take
    colours from every empire.
  - **Orders** (`GameState.pirates`, by fleet: victim, target, `leavesAt`, plundered;
    `dailyPirates`, daily after the AI): a docked raid sails at the victim's colony with the
    lowest defense within `PIRATE_RANGE` (4) lanes (chosen again if that colony changes
    hands), fighting by the usual rules on the way. While it besieges its target, the
    victim loses `PLUNDER_PER_POP` (2) × population credits a day (`log.piratesPlunder`
    once, a warning). After `PIRATE_STAY_DAYS` (40), or with no target left, it vanishes
    once out of battle (`log.piratesLeft` if the victim sees it).
  - **Bounty:** when a battle ends (`endBattle` → `payBounty`), every pirate ship it cost
    them pays `PIRATE_BOUNTY` (40) credits to each other side (`log.pirateBounty`).
  - **Tuning:** in 1,500-day AI games, 10–27 raids, about half plundering a colony before
    being destroyed or leaving. Scaled to the victim's navy, late raids are 14–16 heavier
    ships (before day 500, while only Frigates and Destroyers exist, up to ~35 small ones). The AI treats pirate
    fleets like any threat it has seen.
- **Unrest and secession** (`unrest.ts`, numbers in `data/unrest.ts`; part of random
  events, so off with them): `Colony.unrest` counts days of unrest. Each day after the
  events, it rises by 1 while the colony's morale is below `UNREST_MORALE` (15) and falls
  by `UNREST_RECOVERY` (2) otherwise. Reaching `UNREST_WARNING_DAYS` (30) logs
  `log.colonyUnrest` (a warning). From `SECESSION_DAYS` (60) on, it breaks away with a
  `SECESSION_CHANCE` (5%) a day, unless it is its owner's homeworld or an armed fleet of
  its owner is stopped there (`canSecede`). It joins the empire with an armed fleet in its
  system, or else the nearest one by lanes (`secessionTarget`), keeping its population and
  buildings; queues, orders, defense and unrest are reset (`secede`; `log.colonySeceded`,
  a warning that counts as "A colony is lost" for auto-pause, and `log.colonyDefected`).
  The planet view shows the player's unrest under morale. In AI games it is rare (0–3
  secessions in 1,500 days; at 20, built-out colonies of mid-sized empires were all in
  unrest, with up to 23 secessions), since the AI answers unrest with a Defense Battery, then a
  Habitat Dome. The plan for more events is in `docs/EVENTS.md`.

### Fleets and sight

- **Sensors:** colonies see 1 lane, Scouts 2, other ships 1 (`SHIPS[…].sensorRange`). A
  fleet in the middle of a lane sees from both of its ends. Sight is recomputed only when
  something it depends on changes (`visibilityInputsChanged` in `visibility.ts`): colonies,
  techs, or a fleet's owner, ships, system or lane.
- **Movement:** speed is in lanes per day, so routes minimise lane count. A redirected
  fleet first finishes its current lane, unless the order sends it back where it came
  from, in which case it turns around. "Stop" halts at the next system.
- **New ships** join the last of their empire's fleets stopped above the planet (the
  last in the system panel's list), or form a new fleet if there is none (ships sent to a
  rally point don't). For the
  player this is done by the store with `mergeFleets` orders (`newShipMerges` in
  `game/fleets/autoMerge.ts`); the AI keeps its new ships separate, since it sorts its fleets by
  role.
- **Fleet panel:** ships are grouped by type ("Frigate ×2", with the total hull of the
  group). Splitting uses a − n + counter per type (holding − or + repeats, faster and
  faster: `HoldButton`) and takes the most damaged ships of each
  type first, so damaged ships can be sent home for repairs. Fleets of one type are named
  the same way ("Troop Transport ×3").
- **Disbanding** (`disbandShips`): ships are gone with no refund, and not counted as losses; not
  during a battle. The fleet panel's Disband button (two clicks) takes the ships chosen with the
  split counters, or the whole fleet. A bankrupt AI disbands the ships with the least attack for
  their upkeep until it can pay off its debt in `AI_DEBT_DAYS` (60; `planDisband`).
- **Several fleets at once** (`store/selection.ts`): `fleetGroup` in the store holds two or more of the
  player's fleets (else it is empty and `selectedFleetId` is the only one). Shift-click on the map,
  the fleet list or the system panel adds or removes one (`toggleFleet`), Shift-drag on the map
  boxes them (`addFleets`), and the fleet list has checkboxes, for touch. Sending fleets (right-click,
  long press, F, "Send … here") sends all selected (`sendFleets`, `issueAll`: valid orders are
  applied, and a notice shows only if none was). `FleetGroupPanel` replaces the fleet panel.
  `refreshSelection` follows merges and drops lost fleets.
- **Patrols** (`patrol.ts`; `setPatrol`): `Fleet.patrol` (optional; absent or null means none,
  so saves from before it still load) holds two systems and the one it heads for. Every tick
  before movement, a stopped patrolling fleet sets off for that end, or turns back to the
  other once there (`patrolFleets`), unless a battle is fought in its system or an armed
  enemy fleet is there: it stays to fight, and can't slip away from an interception. A
  move or stop order ends it, and so does `setPatrol` with `null` (the fleet goes on to
  where it was heading). Patrolling fleets take no part in automatic merges (new ships and
  arrivals). The fleet panel's "Patrol…" starts picking on the map (`patrolPick` in the
  store, `PatrolPickBanner`; Esc cancels): a click picks the first system, a second the
  other; the map rings the ends in amber (`drawPatrol`). The AI doesn't patrol.
- **Defending an area** (`guard.ts`, numbers in `data/guard.ts`; `setGuard`): `Fleet.guard` (optional,
  like `patrol`) holds its post and whether it retakes lost colonies. Daily after the AI
  (`dailyGuards`), the fleet goes where the first of these says (`goalOf`): an armed enemy where it
  is stopped: stay and fight, or fall back to its nearest safe colony from one over 2× as strong;
  hull below 50%: the nearest safe Shipyard, until 95%; an enemy fleet in sight within
  `GUARD_RANGE` (3) lanes of its post that it is at least as strong as (those at its own colonies
  first, never at enemy colonies); with `retake`, a lost colony there that it can take (troops
  enough, or the Orbital Lances), which it then invades or bombards (`takeColony`); its post (or
  a safe colony while an enemy too strong holds it). It knows only what its empire sees and is
  moved directly (a move order would end it). Move, stop, patrol and bombard orders end it. Such
  fleets take no part in automatic merges. The AI doesn't use it. `GameState.lostColonies`
  (optional; `noteLostColony`, on capture and secession) keeps, by planet and loser, who took it,
  until the loser has it back. The fleet and group panels' Defend area button sets it, with
  retaking on; the map rings the selected fleet's post in amber.
- **Enemy arrivals:** when a fleet stops in a system, every other empire with a colony there
  gets `log.enemyFleetArrived` (`moveFleets`; fleets passing through don't count).
- **Interception** (`moveFleets`): a fleet that reaches a system it would pass through is
  stopped there when an armed enemy fleet is in it, stopped before this tick or reaching
  it in the same tick. Its route is dropped (the player orders it on again), and it fights
  at the next daily update like any docked fleet. Both sides get a log entry
  (`log.fleetIntercepted`, a warning, and `log.fleetBlockaded`). Two armed fleets crossing
  a system together both stop; an unarmed fleet stops nobody, so a Scout can't blockade.

### Commands

- `validateCommand(state, cmd)` returns a `GameMessage` or null, and
  `applyCommand(state, cmd)` returns the state unchanged for invalid commands. The store's
  `issue(cmd)` applies commands immediately rather than queueing them. That is still at a
  tick boundary, because the loop only steps between frames. Rejections show as a notice.

### Combat

- **Timing:** battles are fought once per game day, at the daily update, before the
  economy (`dailyCombat` in `combat.ts`). Only docked fleets fight in systems; fleets
  passing through a system with an armed enemy fleet are stopped there first (see
  Interception).
- **Battles on hyperlanes** (`engageOnLanes` after every tick's movement, fought in
  `dailyCombat`): two fleets of different empires on the same lane meet when their order
  along it flips during a tick (head-on or overtaking) or they come within 0.02 of a lane,
  provided one of them is armed. Both stop at the meeting point and a `LaneBattle` starts
  (`GameState.laneBattles`, with the lane, the point and the fleets); later fleets
  reaching it join in. Engaged fleets don't move. It is fought a round a day like an
  in-system battle (same `battleRound`), but with ships only. When over, the report is
  filed under the nearer system and the survivors carry on along their routes. Always
  simulated (even with 2D battles on). The map shows a pulsing ring at the spot.
- **Who shoots whom:** ships fire at enemy ships and at enemy colonies that still have
  defense (enemy: at war, see Diplomacy). Colonies fire at enemy ships only, with `PLANET_ATTACK_PER_DEFENSE` (0.2) ×
  their current defense, so two colonies in one system never fight each other. Unarmed
  fleets alone never start a battle. Each volley is split over its targets in proportion
  to their hull or defense, and all volleys of a day land at the same time.
- **Counters** (`SHIPS[…].size` and `damageVs` in `data/ships.ts`, `damageAgainst`): every
  ship is `light` or `heavy`, and its attack is multiplied by `damageVs` against light
  ships, heavy ships or planetary defense: Frigate ×1.5 vs heavy, Destroyer ×2 vs light,
  Siege Monitor ×3 vs defense but ×0.5 vs ships. In `battleRound` a side's volley has one
  random roll and one gun per ship type (`fleetGuns`); the hull-weighted share of each
  target is the sum of every gun's attack × its multiplier for that target. Colonies' guns
  are plain. The 2D engine multiplies each shot the same way. The shipyard and the How to play
  ship table show each ship's class and bonuses (`damageBonuses`).
- **Defense:** a colony starts at `BASE_DEFENSE` (10). Its maximum is 10 + 20 per staffed
  Defense Battery. It regains 5 per day while no enemy fleet (armed or not) is docked in
  its system.
- **Sieges:** a colony is besieged while its defense is 0 and an enemy fleet is in the
  system (`isBesieged` in `state.ts`). A besieged colony produces nothing (tax and upkeep
  still apply), and it doesn't grow or build. The battle itself ends once nobody can
  hurt anybody, but the siege lasts as long as the enemy fleet stays.
- **Battle reports:** `GameState.battles` holds battles in progress, one per system.
  When one ends it becomes a `BattleReport` in `battleReports` (the last 30 are kept),
  with the ships each side brought (including late arrivals), its losses, the defense it
  lost and its outcome. The victor is the one side still armed in the system; with none
  or several, it's a draw for those still armed. Every side gets a log entry with
  `params.report`, and clicking it in the event log opens the report.
- **Invasion** (`invade` command): every Troop Transport in the fleet lands 5 troops.
  Troops win only with _more_ than population × 1. A captured colony keeps its buildings
  and half its population, loses its queues (kept for its old owner in case they retake it),
  and starts at 0 defense.
  - **Survivors:** a won invasion costs one troop per defender, so 1 − defenders ÷ troops of
    the troops survive (rounded down). Every 5 survivors crew a transport again (the
    healthiest first), which stays in the fleet; the rest of the transports are used up.
  - **Failure:** all transports are lost, and the defenders lose one population per troop
    (to a minimum of 1).

### 2D battles

The player fights some battles themselves in 2D, depending on two options (both off by
default, so 2D is the default):

- **Simulated fleet battles** off: the player commands ship battles in 2D.
  - **Which battles:** ones where the player's ships meet enemy ships in a system and
    someone is armed (`isShipBattle`). Rival-vs-rival battles, fleets against planets alone,
    battles on hyperlanes and battles with a Suicide Bomber stay simulated.
  - **In the simulation:** `step(state, aiControls, tacticalEmpire)`; the store passes
    the player as `tacticalEmpire`. `dailyCombat` doesn't fight such a system that day.
    It logs `battleStarted` and adds the system to `GameState.pendingBattles`. While any
    battle waits, `step` returns the state unchanged, so time stands still. Fleets
    stopped there can't be given orders (`error.fleetInBattle`), for the AI and the
    player alike, so the battle keeps both sides.
  - **The fight:** a real-time engine outside the deterministic simulation
    (`src/tactical/engine.ts`, drawn by `draw.ts`, shown by `TacticalBattleView`).
    Ships start in lines, armed ones in front. Each fires every second for 0.6 × its
    daily attack (times its bonus against the target, see Counters), with a range (`RANGE`)
    of 230 (frigate) to 300 (battleship) battlefield units,
    and moves at speed × 400 units/s. Unarmed ships keep away from armed enemies, and
    ships without orders engage the nearest enemy.
  - **Ship looks** (`shipShapes.ts`): each type has its own silhouette (`drawShip`) and size
    (`SHIP_SIZE`, from 8 for a Scout to 28 for a Battleship), solid if armed, outlined if not.
    `npm run dev:ships` writes `ship-gallery.html` (git-ignored), a standalone page drawing every
    ship with the same code (`scripts/ship-gallery.mjs`, page code in `scripts/ship-gallery/`).
  - **Controls:** click or drag selects, right-click moves or attacks (touch: see Touch
    screens); Space pauses; 1× / 2×; Auto-resolve fights it out with every ship on its own.
  - **Result:** sent back as `resolveBattle` with each ship's final hull.
    `resolveShipBattle` applies the losses and records the battle like any other
    (report, log). Hulls can only go down. Withdraw resolves the battle as it stands,
    then the store orders the player's survivors to their nearest other colony.
- **Simulated ground battles** off: the player fights invasions on the planet's surface in
  2D, as the invader or the defender.
  - **In the simulation:** the `invade` command has `tactical: true` (the fleet panel sets
    it for the player; the AI sets it when invading the empire `step` was given as
    `groundEmpire`, passed through `runAi` in the AI context). The invasion waits in
    `GameState.pendingInvasions` (fleet and planet) and logs `troopsLanding` /
    `invadersLanding`. While one waits, time stands still (`isWaiting` in `step.ts`), and
    the landing fleet takes no orders (`error.fleetInBattle`).
  - **The fight** (`src/tactical/ground.ts`, drawn by `groundDraw.ts`, shown by
    `GroundBattleView`): the battlefield is the planet's surface grid, with its buildings.
    One tank lands per transport (5 troops) on the edge away from the buildings; militia
    (up to 40 units, sharing the population's troops) garrison the buildings. A unit's hit
    points and damage scale with its troops. Defenders deal `DEFENDER_FIREPOWER` (8) ×
    damage, tuned so results stay close to the simulated rule. They hold their posts until
    an invader comes near any of them, then the whole garrison turns out. Rough ground
    halves speed. Same controls as ship battles; the invader can also Retreat.
  - **Result:** sent back as `resolveInvasion` with the troops and defenders left (which
    can only go down), settled by `settleInvasion` like a simulated invasion: a win
    captures the colony, survivors reboard, and on a loss or retreat the colony loses the
    population that fell. A retreat logs `invasionRetreated`.

### Diplomacy

The three stages of `docs/DIPLOMACY.md`: war and peace, attitudes and AI diplomacy, trade
and gifts. A new-game option, `GameOptions.diplomacy` (on by default on the start
screen; absent means off, as in older saves and in rule tests, `OPTIONS` in
`__tests__/helpers.ts`). Numbers in `data/diplomacy.ts`.

- **Who fights** (`atWar` in `relations.ts`, a pure lookup every module uses): with
  diplomacy off, every empire against every other, as before. With it on, two empires fight
  only while at war (empires that haven't met are at peace); the pirates are always at war
  with everyone. Everything hostile goes through it: `hostileArmedFleetAt` /
  `enemyFleetAt` (sieges, morale, colonising, defense regeneration), who takes part in a
  battle (`involved` in `combat.ts`: an empire at peace with everyone present stays out of
  it, its report and its log), volleys, the Suicide Bomber, lane battles, interception and
  `log.enemyFleetArrived`, `invade` / `firePlanetLaser` / `dropAtomicBomb`
  (`error.notAtWar`), the empire a seceding colony joins, the AI's view of its memory
  (`contextFor` filters colonies and threats to empires at war), and the 2D engine
  (`TacticalBattle.wars`: only those pairs fight; bystanders are left out). Battle outcomes
  look at everyone still there (`everyoneIn`).
- **Relations** (`GameState.relations`, by `pairKey`): `status` war or peace, `since`,
  `truceUntil`, `lastBattle` (`noteBattle`, every battle round between empires at war),
  `captured` (colonies each took from the other this war, `noteCapture`), `treaty` (the
  peace was signed), `declaredBy`, `warEndedAt`, `broken` (treaties broken, by whom and
  when), `lastProposal`, `trade` (an agreement in force), `tradeCancelled` (by whom, when)
  and `gifts`. No entry means not met. First contact (`updateContacts`, at
  every visibility update): the first time one of two empires sees the other's colony or
  fleet, they get a relation at peace (no treaty) and `log.firstContact`.
- **Commands** (`diplomacy.ts`):
  - `declareWar` (met, at peace, no truce; `log.warDeclared` to both). On a signed peace
    it breaks the treaty (`broken`), which every rival remembers.
  - `proposePeace` (met, at war, no offer already waiting, no 2D battle between them
    waiting). To a computer rival: answered at once (`acceptsPeace`); to the player: a
    `Proposal` in `GameState.proposals` (`log.peaceProposed`), lapsing after
    `PROPOSAL_DAYS` (15; `expireProposals`, daily) or once no longer at war.
    `answerProposal` accepts or refuses it (refused: `log.peaceRefused` for the proposer).
  - `proposeTrade` (met, at peace, no agreement yet): a rival answers at once
    (`acceptsTrade`: at peace, attitude ≥ `TRADE_ATTITUDE.accept` (10)); the player gets a
    `trade` proposal. Signed (`log.tradeSigned`), each side earns `TRADE_CREDITS` (2) +
    `TRADE_PER_COLONY` (0.5) × the partner's colonies a day (`tradeIncome`, the `trade`
    line of `EmpireReport` and the credits breakdown). War ends it (`declareWar`);
    `cancelTrade` ends it too (`log.tradeEnded`), souring the other side.
  - `giveCredits` (met; 100 or 500 in the panel, `GIFT_AMOUNTS`): the credits change hands
    (`log.giftSent` / `log.giftReceived`) and the receiver remembers it.
  - Peace (`makePeace`; `log.peaceSigned`): a treaty with a truce of `TRUCE_DAYS` (100);
    battles between them end at the next round (nobody fires) and sieges lift at once.
- **War-weariness** (`warWeariness`, after `MIN_WAR_DAYS` (90) at war): exhausted after
  `EXHAUSTED_WAR_DAYS` (400), losing (lost more colonies to them than it took), content
  (took colonies, after `CONTENT_WAR_DAYS` (240)), quiet (nothing fought for
  `QUIET_WAR_DAYS` (120)), or outmatched (its fleets below `PEACE_STRENGTH_RATIO` (0.8) ×
  their forces it remembers). A rival accepts peace when war-weary and its attitude is above
  `PEACE_ATTITUDE_MIN` (−60).
- **Attitude** (`attitudeOf` in `attitude.ts`, worked out each time like morale, with
  reasons; −100 to 100; `ATTITUDE`): temperament (aggressive −15, balanced 0, peaceful +15;
  `Empire.temperament`, drawn at setup from its own RNG stream so galaxies are unchanged), a
  shared border (colonies within 2 lanes, −15), land hunger (no free planet it knows of left
  to settle, −15), at war (−30), a recent war (−20 fading over 300 days), betrayal (−40 per
  treaty they broke with it, fading over 600 days), reputation (−10 per treaty broken with
  others, down to −30, fading likewise), trespassing warships at peace (−10), a common enemy
  (+15), their seen forces against its own (+10 far stronger, −10 far weaker), a trade
  agreement (+15, `TRADE_ATTITUDE_BONUS`), an agreement they cancelled (−10 fading over 200
  days, `TRADE_CANCELLED`) and their gifts (a point per 20 credits, up to +30, fading over
  200 days, `GIFTS`). Words:
  hostile, wary, neutral, friendly, warm (`attitudeWord`).
- **AI** (`planDiplomacy` in `ai/diplomacy.ts`, on its turns before the military): answers
  offers made to it (only an AI-controlled player gets any, in simulations), offers peace in
  wars it is weary of and trade to empires at peace at attitude ≥ `TRADE_ATTITUDE.offer`
  (25) (neither within `PROPOSAL_COOLDOWN_DAYS` (60) of its last offer to them),
  and from its `firstAttackDay` declares war on the empire it dislikes most among those at
  or below `WAR_ATTITUDE` (aggressive −10, balanced −30, peaceful −50; up to +30 higher as
  its credits approach `AI_BOLD_CREDITS`), if its military strength is at least its
  `attackRatio` × the weakest colony of theirs it knows (× `SECOND_WAR_STRENGTH` (1.5) if
  it already has a war of its own). Tuning: in 1,500-day AI games, 4–24 declarations of war,
  3–15 peace treaties and 8–18 colonies captured (similar to games without diplomacy), but
  only 1–3 trade agreements: neighbours rarely like each other that much. The player can win
  a rival over with gifts.
- **UI:** the Diplomacy panel (`DiplomacyPanel`, a top-bar button and the T key, since D
  pans the map): each empire met, its status (War / Peace / Truce N days), for how long, its
  colonies known, temperament, its attitude toward the player with the reasons, any offer it
  made (Accept / Refuse), its trade agreement and what it earns, and Offer peace or Declare
  war (two clicks), Offer trade or End trade, and gifts. A rival's offer (peace or
  trade) pauses the game and opens `ProposalDialog` (Make peace / Refuse / Later; `proposalId` in the
  store). `RelationBadge` marks other empires' fleets and colonies War or Peace in the
  system and fleet panels. Auto-pause: "A rival declares war on you" (`warDeclared`) and "A
  rival offers peace or trade" (`proposal`). How to play has a Diplomacy tab (`DiplomacyRules`).

### Espionage

Both stages of `docs/ESPIONAGE.md`. Part of diplomacy: none with it off. Rules in
`espionage/`, numbers in `data/espionage.ts`.

- **Networks** (`Empire.networks`, by the empire spied on: `funding`, `strength` 0–100, `reached`, `warnedAt`):
  `fundNetwork` sets the funding (none, low or high) of a network on any living empire met. Low
  costs `NETWORK_COST` (2 + 0.5 × the target's colonies) credits a day and grows 0.25 a day up to
  50; high costs three times that and grows 0.5 a day up to 100. Over its maximum (or unpaid), a
  network loses 0.5 a day; unpaid at 0 it is gone (`dailyEspionage`, after unrest and before the
  day's sight; it also drops networks of, or on, eliminated empires). The cost is the
  `espionage` line of `EmpireReport` and the credits breakdown.
- **Bankruptcy:** an empire with negative credits at the daily update stops all its funding
  first (`stopFunding`, `log.spiesUnpaid`), so no building is switched off to pay spies.
- **Intel** (`intelLevel`, `INTEL_LEVELS`; each level logs `log.intelGained.<level>` once): from 15
  strength the target's credits, alloys, techs and research (in the Diplomacy panel); from 40,
  sight of the systems of its colonies; from 70, of its fleets too (both ends of the lane in
  flight). Sight is added in `visibleSystems`, so the map, first contact and the AI's memory need
  nothing more; `visibilityInputsChanged` compares intel levels.
- **AI** (`planEspionage` in `ai/espionage.ts`, before its diplomacy): one network, on an empire it
  is at war with, else the one it likes least; never a trade partner. It keeps its target while
  that still fits. Low from 400 credits, high from 1,600 (`AI_SPY_CREDITS`), and on until a
  quarter of that, as long as its income stays above `AI_MIN_INCOME`.
- **Missions** (`missions.ts`, `MISSIONS`; the `spyMission` command, carried out at once): each needs
  some network strength, and uses up strength and credits (days of the empire's own
  `dailyIncome`, with a minimum) whether or not it works:
  - Steal research (needs 40, uses 30; 3 days, at least 100): 40% of the cost of a tech the target
    has and the empire could research now (its project if it can, never a superweapon), stopping
    a point short.
  - Sabotage (50, 30; 2 days, at least 80): at a colony in sight, destroys a building (never a
    Shipyard) or starts the ship being built over.
  - Incite unrest (60, 40; 4 days, at least 120): `Colony.agitatedUntil`, the `agitators` morale
    factor (−15) for 40 days; cleared when the colony changes hands.
  - **Chances** (`missionOdds`): success 60% + 0.5% per point of strength above the need − the
    target's defense (10%–90%); caught 20% + defense, 20% more if it failed.
  - Both sides get a log entry (`log.mission.*`, `log.agentsStruck.*`); the victim isn't told who.
- **Caught** (`caughtSpying`): the network loses 20 strength, the victim learns who
  (`log.spiesCaught`), and `Relation.incidents` gives the `espionage` attitude factor (−15 each,
  down to −45, fading over 200 days). It is no act of war and breaks no treaty.
- **Counter-intelligence** (`Empire.counterIntel`, `fundCounterIntel`; `COUNTER_INTEL`): low costs
  1 + 0.5 × own colonies, high three times that. Against every foreign network: growth ×0.75 /
  ×0.5, defense 10% / 20%, and 0.25% / 0.5% a day to uncover it (it counts as caught).
- **Fairness:** a network reaching 40 strength warns its target (`log.agentsSuspected`, or
  `log.agentsSuspectedFrom` naming the empire with high counter-intelligence; once per 100 days
  per network). After any mission its victim is on alert for 30 days (`Empire.alertUntil`,
  `error.onAlert`): nobody can strike it. Auto-pause: "Foreign agents strike, or are caught"
  (`agentsStruck`).
- **AI missions:** from its `firstAttackDay`, against empires at war with it or at or below its
  `WAR_ATTITUDE`, keeping `AI_RUSH_RESERVE`: inciting unrest in a war, else stealing research,
  else sabotage (not with a high-funded network in a war, which saves up for unrest).
  Counter-intelligence low from 400 credits, high for 100 days after being struck.
- **Tuning:** in 1,500-day AI games, about 13 missions a game, half of them failing, 1–2 spies
  caught per 100 days, and 9% of all earnings spent on espionage. Wars, captures and
  secessions are as without missions.
- **UI:** `IntelSection` (with `SpyMissions`) in each empire's card of the Diplomacy panel, and
  counter-intelligence at its top. The odds shown take the target's counter-intelligence into
  account, so they give it away.

### Research

- **Where:** `research.ts`, `modifiers.ts`, the tree and numbers in `data/techs.ts`.
- **One project at a time** (`Empire.researching`, set with the `setResearch` command;
  `null` stops). Its labs' daily points are added at the daily update, after production.
  Points made with no project are lost, and so is any surplus beyond a finished tech's cost.
- **Points already put into a tech** are kept in `Empire.researchProgress` when switching
  to another, so nothing is wasted by changing your mind.
- **Queue** (`Empire.researchQueue`, `queueResearch` / `unqueueResearch`): techs to research
  after the current one. When a tech is done, the first queued tech that can be researched
  becomes the project. Queueing a tech adds its prerequisites that are neither researched nor
  planned first (`researchPath`), and starts the first at once if there is no project.
  Removing a tech also removes the queued techs that need it. Choosing a tech with
  `setResearch` takes it out of the queue; stopping (`null`) keeps the queue. The AI doesn't
  use the queue.
- **Effects:** every tech bonus is read through `modifiersOf(empire)` (or the helpers next
  to it), so a new bonus needs one entry in `TECH_EFFECTS`, one in `Modifiers` and its text
  in `techEffect.*`. Unlocks are the exception: a ship names the tech it needs
  (`SHIPS[…].requires`), and the build command checks it.
- **Special cases:** Long-Range Sensors adds one lane to every sensor range (colonies and
  ships see 2, Scouts 3). Planetary Shields multiplies the whole defense (base and
  batteries). Hardened Hulls and Composite Armor also strengthen ships already built, by
  scaling their current hull; their multipliers stack, as do Targeting Computers' and Plasma
  Weapons'. Field Repairs repairs 5% a day for fleets stopped outside a Shipyard's system,
  but not in a system with a battle in progress (`repairShips`). Fleet Logistics lowers
  ship upkeep (`shipUpkeep`).
- **Shipbuilding branch** (`SHIPBUILDING_COSTS`, opens after Hardened Hulls,
  `BRANCH_REQUIRES`): Destroyer Design, Cruiser Design, Siege Monitors, Fleet Logistics,
  Battleship Design. Military has six tiers (`TIER_COSTS` has six entries; economy and
  expansion use the first four). Costs per branch are in `BRANCH_COSTS`.
- **Displays** that show game numbers use the viewing empire's modifiers: the build
  palette's effects, habitability in the planet view, the fleet panel's hull. The How to
  play rules show the base numbers, plus a Research tab listing the tree.

### Megaprojects

All of `docs/MEGAPROJECTS.md`. A new-game option, `GameOptions.megaprojects` (on by default on
the start screen; absent means off, as in rule tests). Rules in `megaprojects/`, numbers in
`data/megaprojects.ts`.

- **Projects** (`MEGAPROJECTS`: tech needed, research, credits / alloys): Aegis (Planetary Shields;
  1,500; 5,000 / 5,000: all its colonies ×3 defense), Deep-Space Array (Long-Range Sensors; 2,000;
  10,000 / 10,000: sees every system), Lightspeed Travel (Xenoterraforming; 3,000;
  20,000 / 20,000: fleets ×3 speed on the map, not in 2D battles: `battleSpeed`), Orbital Lances
  (Plasma Weapons; 3,000; 20,000 / 20,000: bombardment, below), Cryptocurrency (Automated Labs;
  3,000; 20,000 / 20,000: below).
- **Cryptocurrency** (`economy/money.ts`, which everything that charges, pays or checks credits
  goes through): its holder (`paysInAlloys`) pays only the alloys of what it builds, and alloys
  (`ALLOYS_PER_CREDIT`, 0.5 per credit) for all else: upkeep, administration, spies, rushing,
  missions. Tax, Trade Hubs, trade and windfalls earn alloys at that rate. Its credits are frozen
  (kept, usable again if the machine is lost; `error.treasuryFrozen`); it goes bankrupt below 0
  alloys; merchants only sell it ships. Orders placed then note their price (`paid` on a queued
  order), so cancelling gives back what was paid. Code must use `priceFor` / `creditPrice` /
  `cantPay` / `charge` / `earn` / `funds`, never `empire.credits` directly.
- **Bombardment** (`combat/bombard.ts`, `LANCES`; the `bombard` command, with a null planet to stop):
  a docked armed fleet of the lances' holder at a besieged colony it is at war with
  (`bombardBlocker`). `Fleet.bombarding` (optional, as `patrol`) keeps the order. Daily, after the
  battles (`dailyBombardment`), the colony loses 0.01 population per point of the fleets' attack,
  at most 2; below 1 it surrenders to whoever hits hardest (`captureColony`: 1 population,
  buildings kept; `log.colonySurrendered`, and `log.colonyLost` for the loser). It waits while an
  armed enemy of the bombarder is in the system (`firingOn`), and ends with another order or
  when no longer possible. Colonies of the Aegis's holder can't be bombarded. The AI attacks
  and bombards without troops (`canBombardTarget`).
- **Starting** (`startMegaproject`): paid at once, at a colony with a Research Lab, not besieged and
  without another project. One unfinished site per empire; several empires may race for the same
  project. Not one already finished, or whose machine was destroyed (`lostMegaprojects`).
- **Public:** every empire sees the planet's system (`visibleSystems`) and is told when it is
  started, at 50% and 90%, finished, taken or destroyed (`log.megaproject.*`).
- **Work** (`researchMegaproject`, in the daily economy): the empire's research goes into its site, at
  most 1% of the cost a day (so 100 days or more), the rest into its tech. `focusMegaproject`
  turns the labs to techs and back. Paused while besieged or without a Research Lab.
- **Finishing:** the site becomes a machine (`finishedAt`). Other sites of the project are
  abandoned, with half their price back.
- **Ownership:** a `Megaproject` has no owner: it belongs to whoever owns the colony on its planet
  (`siteOwner`). `syncMegaprojects` (after every command, and daily) announces ones that changed
  hands, drops those on ruined planets (a machine for good) and refreshes each empire's
  `Empire.machines`, which `modifiersOf` reads for their effects. An empire holding several
  unfinished sites works on the one nearest to done.
- **Sabotage** missions can hit an unfinished site (−10% of its cost).
- **AI:** `planMegaproject` starts one at its capital (later ones at its nearest colonies) from day 300, when it can pay, makes 10+
  research a day and isn't besieged, in the order of its temperament. Rivals resent whoever has one
  (the `megaproject` attitude factor: −20 for a site, up to −40 near the end, −15 per machine),
  count such colonies as half as costly when picking a target (`AI_PRIZE_COST`), and put Defense
  Batteries on their own.
- **UI:** a section in the research panel (`MegaprojectSection`), a beacon on the map (pulsing while
  unfinished, its ring filling up), the list under the top bar (`MegaprojectList`), and a line in
  the system panel and planet view. Auto-pause: started, nearly done or finished
  (`megaproject`).
- **Tuning:** in 1,500-day AI games, about 4 projects are finished, the first around day 500, with
  about one colony a game surrendering to the lances. An empire that loses
  Cryptocurrency with a huge fleet may have to disband ships to pay its upkeep in credits.

### Superweapons

A fifth research branch; rules in `superweapons.ts`, limits in `data/ships.ts`.

- **The branch** opens after Targeting Computers: Suicide Bombers (300), Planetary Laser
  (500, unlocks the Planet Cracker), Atomic Bomb (800) (`SUPERWEAPON_COSTS`,
  `BRANCH_REQUIRES`). The AI doesn't research or use it.
- **Limits:** at most 3 Suicide Bombers and 3 Planet Crackers per game
  (`SHIP_LIMITS`). They count when queued (`Empire.superweaponsBuilt`, also by
  continuous production), and cancelling gives one back. The shipyard shows how many are
  left.
- **Suicide Bomber:** when its empire's ships fight enemy ships (in a system or on a
  lane), it detonates at the start of the round (`detonateBomber` in `combat.ts`): every
  enemy ship there is destroyed, and so is the bomber. One goes off per round. It needs a
  battle, so it never goes off against unarmed fleets alone. Battles with a bomber are
  always simulated, never 2D.
- **Planet Cracker** (`firePlanetLaser` command, a "Destroy" button in the fleet panel,
  clicked twice): docked in the planet's system, it shatters any planet but your own
  colonies. The planet becomes `ruin: 'shattered'` (no surface, no colony) and the ship
  is used up.
- **Atomic bombs:** finishing the tech gives `ATOMIC_BOMBS` (3) in `Empire.atomicBombs`.
  `dropAtomicBomb` hits any enemy colony in a system the empire has charted: the colony
  and its buildings are gone, and the planet is `ruin: 'irradiated'`. The targeting
  dialog (`AtomicBombDialog`, a map of the charted systems plus a list) opens when the
  research finishes, and later from the research panel.
- **Ruins** can never be colonised (`error.planetRuined`; the AI skips them). Losing a
  last colony to either weapon eliminates the empire as usual.

### Victory and defeat

`victory.ts`, checked after every tick and every command.

- An empire with no colonies left gets `eliminatedAt` (its tick). Everyone gets a
  `log.empireEliminated` entry, its remaining fleets disband (so they can't besiege or
  block anyone), and it can't give orders any more.
- The game ends with `outcome: { result, tick }`: defeat when the player is eliminated
  (this wins over rivals falling at the same moment), victory when every rival is.
- From then on `step` returns the state unchanged and every command is rejected
  (`error.gameOver`).
- The store pauses, drops the save and opens the end screen. The end screen shows days
  played, systems owned, colonies, population, ships built and lost, and every empire's
  status (`empireSummary`). "View the galaxy" closes it over the frozen map, and the top
  bar's "Results" reopens it.

### Computer rivals (AI)

`src/game/ai/`, every number in `data/ai.ts`.

- **Timing:** `step` calls `runAi` at the end of each daily update. Every AI empire
  `observe`s every day; every `AI_TURN_DAYS` (5) days, each on its own day of the cycle,
  it runs `aiTurn`. That makes eleven decisions in order, each seeing the result of the one
  before: disbanding (when bankrupt), research, megaprojects, construction, shipyards, rushing, scouts, colony ships, espionage, diplomacy, military. On
  the days between, it only picks a new research project if it has none and rushes if
  rich. It acts only through `applyCommand`.
- **No cheating:** what it knows of other empires is its memory (`GameState.ai`):
  enemy colonies as last seen (owner, population, defense) and armed enemy forces seen
  per system (forgotten after 30 days). Both are updated only from systems it can see.
  It decides whether a planet is free only while it sees it (or by its memory).
  Pathfinding uses the full lane map.
- **Economy:**
  - It always has a research project (`AI_RESEARCH_ORDER`), chosen again the day one is
    finished.
  - It builds one building per colony at a time, in this priority: Defense Batteries when
    an enemy is near; for a colony in unrest, a Defense Battery if it has none, else a
    Habitat Dome if crowded; a Trade Hub when income is thin; a Research Lab per colony; Trade
    Hub or Mine by whichever of credits and alloys is short (`AI_ALLOYS_PER_CREDIT`); more
    Shipyards at big colonies once it has 3+ colonies (2 in all, `AI_SHIPYARDS_RICH` (4)
    with `AI_RUSH_CREDITS` in hand); Habitat Domes when full. It puts a building where it
    gets its adjacency bonus when it can.
  - It keeps reserves (`AI_CREDIT_RESERVE`, `AI_ALLOY_RESERVE`).
  - Its production is multiplied by difficulty (`AI_PRODUCTION`: 0.75 / 1 / 1.25).
  - **Rushing** (`planRush`): with `AI_RUSH_CREDITS` (800) or more, it rushes the heads of
    its ship queues, then its construction queues, as long as `AI_RUSH_RESERVE` (400) is
    left. This runs every day, not just on its turns.
- **Shipyards:** each keeps 2 ships queued (`AI_SHIP_QUEUE_RICH` (4) when rich). The
  priority: warships if threatened, Scouts (2, while space is uncharted), Troop Transports
  for the target (only once it has `minAttackShips` warships to escort them), one Colony
  Ship at a time, then warships up to `warships + warshipsPerColony × colonies`, plus one
  per `AI_CREDITS_PER_EXTRA_WARSHIP` (750) credits in hand, as long as it can pay their
  upkeep. Which warship: of the types it can build and afford, the one furthest below its
  share in `AI_WARSHIP_MIX` (frigate 2, destroyer 2, cruiser 3, monitor 1, battleship 2),
  so its fleets are mixed; it researches every Military and Shipbuilding tech
  (`AI_RESEARCH_ORDER`).
- **Fleets:**
  - Scouts chart the nearest uncharted system. With nothing left to chart, they watch
    known enemy colonies from a neighbouring system, out of reach of planetary guns.
  - Colony ships settle the best known free planet (habitability × room, less for
    distance), one ship per target.
  - Military fleets merge when stopped together, then each decides in this order:
    1. Retreat if outmatched (`AI_RETREAT_RATIO`).
    2. Invade if at the target with its defenses down and troops enough.
    3. Break a siege of one of its own colonies that can't hold out alone
       (`AI_SIEGE_BREAK_RATIO`).
    4. Hold a siege at the target until troops arrive.
    5. Defend a threatened colony.
    6. Attack, from any of its colony systems (the capital, or one it is guarding).
    7. Reinforce a siege in progress from the capital, unarmed Troop Transports included.
    8. Otherwise wait at the capital.
- **Attacking:**
  - Its target is the cheapest known enemy colony: defense strength, defenders and
    distance, chosen from `firstAttackDay` on. It keeps it only while a fleet is on its way
    there or besieging it; otherwise it chooses again every turn.
  - It sails with `minAttackShips` warships, troops enough to outnumber the population
    it last saw, and `attackRatio(ctx)` × the estimated defense (the colony plus that
    empire's forces seen nearby).
  - **Boldness:** the ratio falls from the difficulty's `attackRatio` to
    `AI_MIN_ATTACK_RATIO` (0.9) as its credits approach `AI_BOLD_CREDITS` (3,000).
    Credits pile up while a war stands still, so equal rivals end up attacking.
  - Strength is √(total attack × total hull) (`ai/strength.ts`).
- **Difficulty** (`AI_AGGRESSION`): easy 2× / normal 1.5× / hard 1.2× strength needed,
  a fleet size cap, and the first attack day (150 / 90 / 50), on top of the production
  multiplier.
- **Tuning results:** against a passive player it attacks at around day 190–230 and wins
  within a day. Over 16 AI-vs-AI games of 1,500 days (sizes tiny to medium, 1–3 rivals,
  all difficulties), rivals capture about 10 colonies a game, every game sees fighting,
  and 4 of 16 end with a winner. With rushing, more Shipyards and the extra warships, a
  check of 8 such games (before morale and adjacency) left most treasuries between a few
  hundred and ~50,000 credits at day 1,500 (100,000–300,000 before), with more lopsided
  wars; the biggest winners still pile up ~100,000+. Income late in a game (300+ credits a
  day) outgrows what the AI can build.
- **Tests:** rule tests use the AI-free `step` / `stepMany` from `__tests__/helpers.ts`, so
  rivals don't interfere. `ai.test.ts` covers the AI itself and the bot simulations (AI vs
  AI for 500 days, every state checked with a save round trip).

### Options

⚙ in the top bar, and next to Launch on the start screen (`OptionsDialog`). Player
settings live in `src/settings.ts`, kept in localStorage (`sovereign-expanse.settings`,
via `persistence.ts`), not in the saved game. Unknown or invalid stored values fall back to
the defaults. Defaults are the same on every device.

- **Save every** 10 / 25 / 100 game days (default 25): the autosave interval
  (`settings.autosaveDays`, used by `isAutosaveDue` in the store's `advance`).
- **Save when switching away** (default on): saving on window blur and on the page being
  hidden (`settings.saveOnFocusLoss`, read by `saveWhenLeaving` at the moment it fires).
  Closing or reloading the page (`pagehide`) always saves, whatever the option says.
- **Merge fleets that meet** (default on): when one of the player's fleets arrives at a
  system where another of theirs is stopped, the store merges them with ordinary
  `mergeFleets` commands (`arrivalMerges` in `game/fleets/autoMerge.ts`). Only arrivals count,
  so a fleet split on purpose stays split. The selection follows the merged fleet.
- **Invade when troops suffice** (`settings.autoInvade`, default off): after every
  `advance`, each of the player's stopped fleets at a besieged enemy colony whose troops
  outnumber its defenders (population × 1) invades it with an ordinary `invade` command
  (`autoInvasions` in `game/fleets/autoInvade.ts`), in 2D unless Simulated ground battles is on.
  One fleet per colony, the first in creation order with troops enough. It never invades
  at even or worse odds; those stay a click in the fleet panel.
- **Sharp graphics** (default on): the map and 2D battles draw at the screen's full pixel
  density. Off, at 1 canvas pixel per CSS pixel (`renderResolution` in
  `render/resolution.ts`; the map applies a change at once): far less for the GPU on
  high-density screens such as tablets.
- **Simulated fleet battles** and **Simulated ground battles** (both default off): see
  2D battles.
- **Pause the game when** (all on by default): one toggle per event in `settings.autoPause`
  (`AUTO_PAUSE_OPTIONS`, and the log entries behind each in `AUTO_PAUSE_EVENTS`): an enemy
  fleet reaches a colony (`log.enemyFleetArrived`), a battle starts (`log.battleStarted`,
  `log.laneBattleStarted`), a colony is besieged or bombarded, a colony is lost, research is complete,
  a rival declares war (`log.warDeclared`), foreign agents strike or are caught (`log.agentsStruck.*`,
  `log.spiesCaught`), a rival offers peace or trade (`log.peaceProposed`,
  `log.tradeProposed`, which also open its dialog), a random event happens (`log.event.*`, which also opens its dialog: see Random events).
  The store's `shouldAutoPause` pauses when the player gets one of them.

### Interface

- **Event log:** collapsible, and collapsed on screens narrower than 768 px at the start
  (`eventLogOpen` in the store). Collapsed, it is a small "Events" button with a badge for
  unread entries (red if one is a warning). Opening or closing the log marks everything as
  seen (`logSeenId`), and a continued game starts with its old entries seen. Open, it shows
  the last 6 entries under a header with a "Hide" button.
- **Screen layout:** the side panels (fleet, system) sit in the top-right corner and the
  event log in the bottom-left, so neither pushes the other aside. On narrow screens the
  panels stop above the collapsed log button, and the top bar wraps onto more rows.
  Panels have solid, semi-transparent backgrounds (no `backdrop-blur`: re-blurring the map
  every frame is too costly on tablets). Screens keep clear of camera cutouts and rounded
  corners with the `pad-safe-*` utility (`index.css`; `viewport-fit=cover` in
  `index.html`).
- **Touch screens** (`pointerType` other than mouse):
  - **Map:** taps hit stars and fleets within 1.5× the mouse distance (`TOUCH_HIT_SCALE`). A
    long press (`LONG_PRESS_MS`, 450 ms, without moving) on a system orders the selected
    fleet there, like a right-click. Tapping a system keeps the player's selected fleet
    selected (`selectSystem(id, keepFleet)`), and the system panel then offers "Send …
    here" (it also appears with a mouse, when a fleet is selected over an open system
    panel).
  - **2D battles:** with units selected, a tap on empty ground moves them and a tap on an
    enemy attacks it. Tapping one of your own adds it to the selection or takes it out (touch
    has no Shift); dragging draws a selection box as with a mouse.
  - **Shipyard:** every ship has ×5 and ♾ buttons (batch, continuous production), so nothing
    needs Ctrl or Shift.
  - **Queues** (`CompactQueue`): a waiting item shows its cancel mark on hover; on touch the
    first tap shows it and a second tap cancels.
  - **Surface grid:** a line under it describes the tile last tapped (or hovered with a
    mouse), since tooltips don't exist on touch screens.
  - **Screen stays on** (`keepScreenOn` in `wakeLock.ts`, used by `GameScreen`): on touch
    devices (`pointer: coarse`) a game holds a Screen Wake Lock while the page is visible,
    requesting it again after the page was hidden (the browser drops it then), paused or
    not. Released on leaving the game screen. Desktops and browsers without the API are
    left alone.
- **Version:** the start screen shows `__APP_VERSION__`, set in `vite.config.ts` from git:
  "<commit date> · <short hash>" (e.g. "2026.12.01 · 8568976"), the same wherever the commit
  is built, shallow clones included (Vercel fetches only 10 commits, so a commit count is
  unusable). "-dev" marks the dev server and local builds with uncommitted changes; CI
  builds (`CI` / `VERCEL` set) never get it. "dev" without git. The build time is in its
  tooltip.
- **Dev tools:** in dev builds, a "Reveal map" toggle in the top bar ignores fog of war, and
  the store is on `window.__sovereignStore`. Debug mode (dev builds, or `?debug=1` in the
  address once, `?debug=0` to turn it off; see `debug.ts`) logs to the console and shows an
  FPS counter with the slowest frame of each half second (`FpsCounter`), also in production
  builds, for measuring on devices like tablets.

## Tech stack

Same base as the sibling project `../birdhouse`, plus PixiJS for the map:

- **Vite 8** + **React 19** + **TypeScript** (`create-vite`, `react-compiler-ts` template)
- **React Compiler** via `@rolldown/plugin-babel` + `reactCompilerPreset()`
- **PixiJS 8**: WebGL rendering of the galaxy map (stars, hyperlanes, fleets, fog of war).
  Used imperatively from one React component (`GalaxyCanvas`); no `@pixi/react`. The 2D
  battles draw on plain 2D canvases.
- **Tailwind CSS v4** via `@tailwindcss/vite`: all HTML UI (panels, planet grid, research)
- **zustand**: the app store (game state, UI selection, game speed, options)
- **@dnd-kit/core**: drag and drop for placing buildings
- **i18next + react-i18next**: English (`en-us`) only for now
- **vite-plugin-pwa**: installable, offline-capable PWA
- **vite-plugin-mkcert**: local HTTPS for `dev` (`https://localhost:8345`) and `preview` (`https://localhost:4173`)
- **vitest** for tests, **oxlint** for linting

### Commands

| Command             | Purpose                                                      |
| ------------------- | ------------------------------------------------------------ |
| `npm run dev`       | Dev server (HTTPS, `https://localhost:8345`)                 |
| `npm run build`     | Type-check (`tsc -b`) + build                                |
| `npm run lint`      | oxlint                                                       |
| `npm run preview`   | Serve the production build (HTTPS)                           |
| `npm run test`      | vitest: every `__tests__/*.test.ts` under `src/`             |
| `npm run dev:ships` | Writes `ship-gallery.html`: every ship as 2D battles draw it |
| `npm run simulate`  | Plays AI-vs-AI games and prints balance statistics           |

Requires Node.js v26.

CI (`.github/workflows/test.yml`) runs `npm test` on every push to any branch.

> Windows note: run vitest from a path with an upper-case drive letter (`C:\...`).
> With a `c:\...` cwd vitest loads two module copies and every suite fails with
> "Vitest failed to find the current suite".

## Architecture

### The simulation is pure and UI-free

- Everything in `src/game/` is plain TypeScript: no React, no Pixi, no DOM, no
  `Math.random()`, no `Date.now()`. Randomness goes through a seeded RNG stored in the
  state, so the same seed and the same commands always replay the same game.
- One `GameState` object holds the whole game. It changes in exactly two ways:
  - `applyCommand(state, command) => state`: a player or AI order (build, move fleet,
    set research, …), validated first. Invalid commands are rejected with a
    `GameMessage`, and the state is not changed.
  - `step(state) => state`: advances the simulation by **one tick**.
- **Immutable updates.** Never mutate state; return new objects and reuse unchanged
  branches (structural sharing) so React and the renderer can compare by reference.
- The AI uses the same `applyCommand` API as the player. It never touches state directly.
- The 2D battles (`src/tactical/`) run outside the simulation, in real time, and hand their
  result back as a command (`resolveBattle`, `resolveInvasion`).

### Time

- **1 tick = 0.1 game day.** Movement and combat advance every tick; economy
  (production, population growth, construction, research, upkeep) runs once per day,
  on every 10th tick.
- Game speeds: paused, 1× (10 ticks/s ≈ 1 day per second), 2×, 4×.
- The game loop (`src/loop.ts`, not in `src/game/`) uses `requestAnimationFrame` with a
  fixed-timestep accumulator: it runs as many `step`s as real time requires, capped per
  frame (`MAX_TICKS_PER_FRAME`) so a background tab doesn't freeze the page when it comes
  back. Commands are applied by the store as they are issued, between frames.
- The game pauses itself on important events (see Options → Pause the game when) and while
  a 2D battle waits.

### State store and rendering

- `src/store/gameStore.ts` (zustand) holds `game`, the speed, the options and UI-only
  state: the selected system / planet / fleet and open panels. UI-only state is never
  saved.
- HTML panels read the store with selectors. **Selectors return existing values only**;
  derive new objects in components, or zustand re-renders forever (for a derived object,
  `useShallow`, as the top bar does for its daily rates).
- **Select narrowly.** `game` changes on every tick, so a component that selects all of it
  re-renders 10–40 times a second. Always-visible parts (top bar, event log, notices)
  select only what they show (`s.game?.log`, the day, …); `formatMessage` needs only
  `NameSource` (planets, systems, empires).
- `GalaxyCanvas` creates the Pixi `Application` once and reads the store every frame
  (`useGameStore.getState()`, not a React subscription). `GalaxyRenderer.update` redraws
  only the layers whose inputs changed and returns whether the frame needs rendering at
  all; Pixi's own per-frame render is taken off the ticker. While time runs with fleets in
  flight it renders every frame (fleets are interpolated between ticks with
  `tickFraction()`); with only pulsing rings (a selection, a battle) about 20 fps; an idle
  map not at all. While zooming, lanes scale with the map and are redrawn at the right
  width once the zoom settles.
- Star and label objects are kept in a map keyed by system id; fleets are drawn into one
  `Graphics`. Pointer events on the canvas go to store actions: left-click (tap) selects a
  fleet marker or system, right-click (long press) moves the selected fleet.
- The planet surface is an HTML/CSS grid (Tailwind), not Pixi: it is small, and click
  handling and accessibility are easier in the DOM.

## Game design

Keep it **basic**. Fewer systems done well beat many half-done ones. All numbers are
starting points for balancing and live in `src/game/data/` as typed constants, never
inline in logic.

### Galaxy

- Sizes: tiny (6 systems), small (24), medium (40), large (60), galactic (100)
  (`SYSTEM_COUNT`). Rivals allowed per size (`MAX_RIVALS_BY_SIZE`): tiny 1, small 3, medium
  4, large 7, galactic 10; with more, homeworlds would start next door to each other.
  Choosing a size on the start screen sets the rival count to its preset
  (`DEFAULT_RIVALS_BY_SIZE`: 1 / 1 / 2 / 4 / 7, about 12–14 systems per empire), which the
  player can still change.
- Generated from a seed: Poisson-disc star placement, then hyperlanes from a minimum
  spanning tree plus extra short edges (each system has 2–5 lanes, none crossing). To
  avoid dead ends, the lane builder relaxes its rules step by step: star clearance first,
  then the minimum angle between lanes. Small maps need the latter.
- Each system has a star and one planet (`PLANETS_PER_SYSTEM`; the data model still allows
  several, as `StarSystem.planetIds`). About 1 system in 10 holds a gas giant and can't be
  settled. Planet types: `terran`, `ocean`, `desert`,
  `ice`, `barren`, `gas` (gas giants can't be colonised).
  Sizes: small (4×4 grid), medium (5×5), large (6×6).
- Habitability by type (max population per buildable tile): terran 1.0, ocean 0.8,
  desert 0.6, ice 0.4, barren 0.2.
- Surface tiles: `plain` (buildable), `ore` (buildable, mines +50%), `rough` (not buildable).
- Star and system names are generated from original syllable tables.
- Empires start on a medium terran homeworld, spread as far apart as possible, with a
  pre-built Habitat Dome, Mine, Trade Hub and Shipyard and population 4.
- **Fog of war:** systems are `unknown` → `explored` (seen once: layout and planets) →
  `visible` (in sensor range of your colonies or fleets: you see fleets there now; see
  Sensors).

### Economy

- **Empire stockpiles:** `credits` and `alloys`. **Research** is a flow (points per day),
  not stored.
- **Population** per colony, shown as millions (fractional; each whole unit is one
  worker). It grows by 2% of the current value per day (minimum 0.05) up to the cap:
  habitability × buildable tiles + housing from Habitat Domes. Each unit of population
  pays 0.2 credits per day in tax.
- **Buildings** take one tile, cost alloys and credits, take days to build (one
  construction at a time per colony, with a queue) and need workers. Each building
  employs 1 population; buildings without workers produce nothing (the newest go
  unstaffed first).

  | Building        | Cost (cr / al) | Days | Effect per day (when staffed)       |
  | --------------- | -------------- | ---- | ----------------------------------- |
  | Habitat Dome    | 40 / 20        | 10   | +3 population cap, needs no workers |
  | Mine            | 30 / 10        | 8    | +1.5 alloys (+2.25 on `ore`)        |
  | Trade Hub       | 40 / 15        | 8    | +3 credits                          |
  | Research Lab    | 50 / 20        | 12   | +2 research                         |
  | Shipyard        | 80 / 40        | 20   | Builds ships; max 1 per colony      |
  | Defense Battery | 60 / 40        | 15   | +20 planetary defense in battles    |

- Buildings can be demolished (no refund). Upkeep: 0.5 credits per building per day.
- **Bankruptcy:** if credits go below 0, buildings switch off until the day's balance is
  no longer negative, and the player gets a warning (see Economy and colonies above).
- **Late game:** colonies beyond the first five cost administration, and any queue's head
  can be rushed for credits. Buildings next to the right neighbour get a small bonus, and
  each colony's morale (0–100) scales its output by ×0.75–×1.25. Random events (good
  and bad) strike every empire now and then. Details in Economy and colonies above.

### Ships and fleets

- No ship designer. Fixed ship types, built at a colony with a Shipyard (one at a time per
  shipyard, queued):

  | Ship            | Cost (cr / al) | Days | Hull | Attack | Speed (lanes/day) | Upkeep/day | Role                      |
  | --------------- | -------------- | ---- | ---- | ------ | ----------------- | ---------- | ------------------------- |
  | Scout           | 20 / 10        | 5    | 10   | 0      | 0.5               | 0.2        | Explores, sees further    |
  | Colony Ship     | 80 / 60        | 15   | 20   | 0      | 0.2               | 0.5        | Founds a colony, consumed |
  | Frigate         | 40 / 40        | 10   | 40   | 8      | 0.3               | 0.5        | Light; ×1.5 vs heavy      |
  | Destroyer       | 60 / 50        | 12   | 55   | 10     | 0.35              | 0.7        | Light; ×2 vs light (res.) |
  | Cruiser         | 90 / 100       | 20   | 120  | 20     | 0.2               | 1.2        | Heavy warship (research)  |
  | Siege Monitor   | 80 / 90        | 18   | 100  | 14     | 0.2               | 1          | ×3 vs defense, ×0.5 ships |
  | Battleship      | 220 / 260      | 35   | 400  | 50     | 0.15              | 3          | Heaviest (research)       |
  | Troop Transport | 50 / 40        | 10   | 30   | 0      | 0.25              | 0.5        | Invades, consumed         |
  | Suicide Bomber  | 60 / 40        | 8    | 10   | 0      | 0.5               | 0.3        | Wipes out enemy ships (3) |
  | Planet Cracker  | 200 / 200      | 30   | 80   | 0      | 0.15              | 2          | Shatters a planet (3)     |

- A **fleet** is a group of ships at one system or moving along a lane; it moves at the
  speed of its slowest ship. Orders: move (A\* over hyperlanes), colonise planet, invade
  planet, merge, split. Fleets merge on their own only with the "Merge fleets that meet"
  option, and invade on their own only with "Invade when troops suffice".
- Colonising needs a Colony Ship at a system with no hostile fleets; the new colony
  starts with population 1 and no buildings.

### Combat

- Without diplomacy, every empire is at war with every other; with it, only empires at
  war fight (see Diplomacy). A battle starts when fleets of empires at war are in the same
  system (or meet on a hyperlane), or a fleet is in a system with
  an enemy colony that has defense.
- Fleets can't slip past each other: a fleet passing through a system with an armed enemy
  fleet is stopped there and fights.
- **Simulated** (deterministic, with the seeded RNG): each day of battle, every armed side
  deals its total attack (±20% random) as damage, split across the enemy's ships and
  planetary defense, weighted by hull, times each ship type's bonus against light ships,
  heavy ships or defense (Scouts, Frigates, Destroyers, Transports and Bombers are light;
  the rest heavy). Ships at 0 hull are destroyed. Damaged ships repair 10% hull per day in
  a system with your Shipyard (5% elsewhere with Field Repairs).
- **In 2D:** by default the player commands their own ship battles and invasions in real
  time (see 2D battles); the options switch them to the simulated rules.
- **Planetary defense** = 10 base + Defense Batteries. Once it is 0, the planet is
  **besieged**: production stops and Troop Transports can invade.
- **Invasion:** each Troop Transport lands 5 troops; the planet defends with
  population × 1. If troops win, the colony (with its buildings) changes owner and loses
  half its population. Defense regenerates 5 per day when no enemy fleet is present.
- Every battle produces a `BattleReport` (participants, losses, outcome) shown in the log.

### Research

- One active research project at a time, with a queue of techs to follow; research points
  accumulate on the project per day.
- 19 techs in four branches, each tier requiring the previous one in that branch
  (plus the Superweapons branch):
  - **Economy:** Efficient Mining (mines +0.5 alloys), Orbital Trade (trade hubs +1 credit),
    Arcology Design (Habitat Domes +2 cap), Automated Labs (labs need no workers).
  - **Military:** Hardened Hulls (+20% hull), Targeting Computers (+20% attack),
    Planetary Shields (+50% planetary defense), Composite Armor (+25% hull more), Plasma
    Weapons (+25% attack more), Field Repairs (5% hull a day anywhere outside battle).
  - **Shipbuilding** (after Hardened Hulls): Destroyer Design, Cruiser Design, Siege
    Monitors, Fleet Logistics (−25% ship upkeep), Battleship Design.
  - **Expansion:** Improved Drives (+25% speed), Long-Range Sensors (+1 lane of sight),
    Frontier Medicine (colonies start at population 2, +1% growth), Xenoterraforming
    (barren and ice habitability +0.2).
- Costs rise by tier: 60, 150, 300, 500 (military goes on: 800, 1,200); shipbuilding
  150, 300, 500, 800, 1,500.

### Computer rivals

- Rule-based, in `src/game/ai/`. Each AI empire decides every 5 game days (at different
  offsets) and only issues commands through `applyCommand`.
- It develops its colonies, scouts, settles the best planets it knows of, defends what is
  threatened, and attacks the cheapest enemy colony it knows of once strong enough, then
  besieges and invades it (details above).
- It only knows what its own fog of war shows it. **No cheating.**
- Difficulty (easy / normal / hard) changes a production multiplier (0.75 / 1 / 1.25)
  and how aggressive it is.

### Victory and defeat

- **Victory:** every rival empire has lost all its colonies.
- **Defeat:** you have lost all your colonies.
- The end screen shows a summary: days played, systems owned, ships built and lost, and
  every empire's status.

## Screens

- **Start screen** (over a slowly drifting starfield, `StarfieldBackground`: three
  parallax layers whose drift direction wanders, still with reduced motion): the version
  at the top, a fullscreen button top right (browser tabs only: hidden in the installed app,
  which opens full screen anyway; `fullscreen.ts`, `FullscreenButton`), new game (empire name, colour, galaxy size, number of rivals, difficulty,
  seed: random or typed, random events on or off, diplomacy on or off; megaprojects on or off; all of it but the seed is remembered in localStorage as it was last left,
  `sovereign-expanse.startOptions`, via `loadStartOptions` / `saveStartOptions`), Options, continue the saved game, and "How to play": a tabbed
  rules dialog (`components/rules/`) covering the goal and flow of a game, resources and
  research, colonies, fleets, combat and controls. Its numbers and the building and ship
  tables come from `src/game/data/`, so it stays in step with the rules: when a rule
  changes, update its text in `rules.*` in `en-us.json` too. (A language switch comes with
  a second language.)
- **Galaxy map** (main screen, Pixi): pan (drag, or hold W A S D: `input.ts` tracks the
  held keys by physical position, the renderer moves the camera each frame), zoom (wheel /
  pinch). Systems are coloured by owner: a colonised system's ring is split into one arc per
  planet, each in the colour of the empire holding it, faint if nobody does. Lanes, fleets
  with movement lines (fleets of empires not at war with the player are faded,
  `NEUTRAL_FLEET_ALPHA`), and fog of war: unexplored systems one lane from charted space get a
  dashed ring, and lanes into unexplored space are dashed.
- **Top bar:** empire name (centres on the homeworld), the day, credits (tap for where the
  day's credits come from and go: `CreditsBreakdown`), alloys, research
  per day and the current project, speed controls (pause, 1×, 2×, 4×), Options, Main menu
  (and Results after the game ends). Keys (in `GameScreen`): Space pauses or resumes at the
  last speed used, 0 pauses and 1 / 2 / 3 set the speed (1×, 2×, 4×), R opens or closes the research panel, T the diplomacy panel (with diplomacy on), L the
  fleet list, F
  sends the selected fleet to the system under the mouse pointer (or else the open system
  panel's; `sendSelectedFleet`, fed by the map's `onHover`), P opens or closes the planet of
  the selected system or fleet (`togglePlanet`), E opens or closes the event log, Esc
  closes the topmost panel. Keys are ignored while typing or with Ctrl / Alt / Cmd held,
  and speed keys do nothing once the game is over.
- **System panel** (side): the selected system's planets (click one to open it) and the
  fleets there.
- **Planet view:** the surface grid; the build palette, whose buildings (and Demolish) are
  dragged onto tiles or picked and then clicked; construction queue; ship build queue if it
  has a Shipyard (both with a ⚡ rush button on their head item); population, jobs,
  defense, morale (tap to list its reasons) and output; ✦ marks buildings with their
  adjacency bonus. On wide screens (`xl`) the view widens and the build palette and
  shipyard sit side by side, so the ship list fits. Drag and drop uses `@dnd-kit/core`: the
  `DndContext` is in `PlanetView`, palette buttons are `DraggableTool`s, tiles are
  `SurfaceTile` drop targets. A mouse drag starts after 6 px (so a click still picks the
  tool) and a touch drag after a 180 ms hold (so a swipe still scrolls). While dragging,
  tiles that would take the drop are outlined (`validateCommand`), and the one under the
  pointer is ringed, red if the order would be refused. Dropping issues the same `build` /
  `demolish` command as a click. The target is the tile under the pointer or finger
  (`pointerWithin`), and the dragged label follows the pointer (`followPointer` in
  `dragPointer.ts`): centred on a mouse, just above a finger so it isn't hidden.
- **Fleet panel:** ships in the selected fleet, orders, split/merge, invade, patrol.
- **Fleet list** (`FleetList`; L, or Fleets in the top bar; `fleetListOpen` in the store):
  the player's fleets in creation order, top left above the event log: each one's name,
  where it is and what it does (stopped, in battle, en route with days left, patrolling),
  its ships by type as icons with counts (the name on hover), and its hull when damaged.
  Clicking one selects it and centres the map on it.
- **Research panel** (opened from the research counter in the top bar): the current
  project with its progress and days left, and the queue under it (each entry removable),
  then the five branches as columns of tech cards (researched / researching / queued /
  available / locked, with any points already spent). Available and locked cards have a
  Queue button; queued ones show their place and a remove button.
- **Event log:** timestamped, clickable entries that centre the map on what happened.
- **2D battles:** full-screen views for ship battles and ground battles (see 2D battles).

Desktop (mouse and keyboard) and tablets (touch) are both supported; the layout must work
on both. A dedicated phone layout is a later goal.

## Conventions

- **No TS `enum`s or `namespace`s** (`erasableSyntaxOnly` is on). Use string-literal
  unions and `as const` objects.
- **Entities are referenced by id** (`SystemId`, `PlanetId`, `FleetId`, `EmpireId`;
  branded string types), stored in `Record<Id, T>` maps in `GameState`, never by object
  reference.
- **No manual memoization** (`useMemo` / `useCallback` / `React.memo`); React Compiler
  does it.
- **Styling:** Tailwind utility classes only. Components are function components, one
  per file, PascalCase filenames.
- **Same look on every device.** No per-device visual or quality modes; a visual trade-off
  is either applied everywhere or offered as an option with one default for all. Input
  handling (mouse vs touch) may differ.
- **No hardcoded user-facing text.** Every string comes from `src/i18n/en-us.json`
  through `t()` (a test checks that every key used in components exists). English is the
  only language for now; a later language (e.g. Hungarian, `hu-hu.json`) must have
  exactly the same keys, with a test for that.
  `src/game/` never imports i18n: it emits `GameMessage = { key, params }` for the log
  and errors, translated in the UI.
- **Tests:** every rule in `src/game/` gets vitest unit tests. Keep the determinism test
  (same seed + same commands → identical state after N ticks) and the bot simulation tests
  (AI vs AI games run without errors) passing.
- **Persistence:** `src/persistence.ts` is the only code touching storage for saves and
  options, and every call is wrapped in try/catch. The game is saved to `localStorage`
  (`sovereign-expanse.savedGame`). If saves outgrow localStorage, move to IndexedDB (a
  medium galaxy is about 115 KB; a test keeps a large one under 1 MB).
  - `src/game/save.ts` owns the format `{ version: SAVE_VERSION, state }`;
    **bump `SAVE_VERSION` whenever `GameState`'s shape changes**. Older saves are then
    ignored (no migrations yet). Loading validates the structure and every id reference
    (`deserializeGame` returns null for anything wrong); extend the checks in `save.ts`
    together with `GameState`.
  - There is one save slot. The store saves when a game starts (so a new game replaces
    the old save), every `settings.autosaveDays` game days in `advance` (in idle time,
    `scheduleAutosave`: it saves the game as it is by then, or nothing if the player has
    left it), and on "Main menu", which needs no confirmation because it saves.
    `GameScreen` installs `saveWhenLeaving` (`visibilitychange` → hidden, `pagehide`, and
    `blur` if the option is on).
  - The start screen reads the save once and offers Continue. A continued game opens
    paused on the homeworld.
  - A finished game is never kept: `saveGame` clears the save instead when
    `state.outcome` is set. The store does this as soon as the game ends, and every later
    save attempt (leaving the page, "Main menu") does the same.
- **Debug logging:** a silent logger hook in `src/game/logger.ts`, connected to the
  console in debug mode (dev builds, `?debug=1`, or
  `localStorage.setItem('sovereign-expanse.debug', '1')`). Log new games with their seed,
  so any game can be replayed.
- **PWA:** as in birdhouse: `registerType: 'autoUpdate'`, Workbox precache of the whole
  build, icons generated from one source image in `public/`. The service worker only runs
  in production builds (`npm run build && npm run preview`).

## Project structure

```
src/
  main.tsx                 // entry: loads i18n, starts debug logging, mounts <App/>
  index.css                // Tailwind, and the pad-safe-* utility (safe areas)
  vite-env.d.ts            // __APP_VERSION__, __BUILD_TIME__ (set in vite.config.ts)
  App.tsx                  // picks the screen from the store
  loop.ts                  // fixed-timestep game loop (rAF), speed, tickFraction() for the renderer
  store/gameStore.ts       // zustand: game, speed, options, UI selection, issue(command), notice,
                           // auto-pause, autosave scheduling
  store/selection.ts       // which fleets are selected: one, or a group
  game/                    // PURE LOGIC: no React, no Pixi, no DOM. The core at the top, domains in folders
    types.ts               // ids, GameState, Empire, StarSystem, Planet, Fleet, Ship, Command, GameMessage
    state.ts               // immutable-update helpers: withPlanet/withFleet, logEvent, ids, fleetsAt
    commands.ts            // validateCommand, applyCommand
    step.ts                // step(state): movement; daily combat, economy, random events, unrest, AI (runAi)
    victory.ts             // checkVictory (elimination, outcome), empireSummary for the end screen
    save.ts                // versioned save format + validation
    rng.ts                 // seeded PRNG (mulberry32)
    logger.ts
    data/                  // buildings (and adjacency), ships, techs, planet types, morale, random
                           // events, unrest, pirates, AI tuning, name syllables (constants)
    galaxy/                // the map and what each empire sees of it:
      generate.ts          //   stars, planets, surfaces (plus lanes.ts, names.ts)
      setup.ts             //   createGame(options) => GameState, homeworld placement
      graph.ts             //   hyperlane graph helpers (hop distances, systems in range)
      visibility.ts        //   fog of war, and when it needs recomputing
    economy/
      economy.ts           // colonyReport/empireReport (morale, adjacency, administration), daily
                           // production, growth, queues, rush costs, bankruptcy
      money.ts             // prices, paying and earning, in credits or (Cryptocurrency) in alloys
      research.ts          // projects and queue, daily points (addResearch), researchBlocker
      modifiers.ts         // modifiersOf(empire): every tech effect; maxHull, shipAttack, shipSpeed, sensor ranges
      colonyOrders.ts      // restoreOrders: a retaken colony's old shipyard orders, given again
    fleets/
      movement.ts          // fleet movement, pathfinding (A*), interception, enemy arrival log entries
      guard.ts             // defending an area: dailyGuards, lostColonies
      patrol.ts            // patrols: startPatrol, patrolFleets (stopped patrolling fleets set off again)
      autoMerge.ts         // arrivalMerges / newShipMerges: merge orders for the player's fleets
      autoInvade.ts        // autoInvasions: invade orders for the player's fleets (an option)
    combat/
      combat.ts            // dailyCombat (battles, lane battles, reports, defense regen, repairs), invade
      bombard.ts           // Orbital Lances: bombardBlocker, dailyBombardment, captureColony
      superweapons.ts      // ship limits, Planet Cracker, atomic bombs (the bomber is in combat.ts)
    diplomacy/
      relations.ts         // atWar, pairKey, relationOf (who fights whom), noteBattle, noteCapture
      diplomacy.ts         // declareWar, proposePeace / answerProposal / makePeace, warWeariness, acceptsPeace,
                           // updateContacts (first contact)
      attitude.ts          // attitudeOf (an AI's attitude toward an empire, with reasons), attitudeWord
    events/
      events.ts            // random events: dailyEvents, possibleEvents, applyEvent
      merchants.ts         // merchants' offers: createOffer, acceptOffer, expireOffers
      pirates.ts           // pirate raids: raidSystems, raidShips, spawnRaid, dailyPirates
      unrest.ts            // unrest and secession: dailyUnrest, canSecede, secessionTarget, secede
    espionage/
      networks.ts          // pure lookups: costs, intelLevel, growth (used by the economy and sight)
      espionage.ts         // fundNetwork, fundCounterIntel, stopFunding, caughtSpying, dailyEspionage
      missions.ts          // spyMission, missionOdds, missionCost, missionBlocker
    megaprojects/
      sites.ts             // lookups: siteOwner, siteAt, machineOf, activeSite
      megaprojects.ts      // startMegaproject, researchMegaproject, syncMegaprojects
    ai/                    // computer rivals: index.ts (runAi, aiTurn), memory.ts (observe), context.ts, diplomacy.ts, espionage.ts, megaprojects.ts,
                           // economy.ts (research, buildings, ships, rushing), fleets.ts (scouts, colonists,
                           // military), strength.ts (combat strength estimates)
    __tests__/             // every domain's tests side by side, and helpers.ts
  render/                  // Pixi: galaxyRenderer.ts (layers, render-on-change), camera.ts (pan/zoom),
                           // input.ts (mouse, touch, keys), resolution.ts (Sharp graphics)
  tactical/                // 2D battles: engine.ts + draw.ts + shipShapes.ts (ships), ground.ts + groundDraw.ts (invasions)
  components/              // React UI: GameScreen, GalaxyCanvas, TopBar, SystemPanel, FleetPanel, FleetGroupPanel,
                           // PlanetView (SurfaceGrid + SurfaceTile, BuildPalette + DraggableTool, ShipyardPanel,
                           // ShipQueue, RallyPointPicker; CompactQueue for both queues, under the grid;
                           // rush.ts: rush buttons), CreditsBreakdown (top bar), EventLog, BattleReportView, EndScreen,
                           // FleetList, Notice, OptionsDialog, AtomicBombDialog, RandomEventDialog, FpsCounter, StartScreen,
                           // ContinueCard, StarfieldBackground, PatrolPickBanner, MerchantOfferCard, icons.ts, ui/, rules/ (How to play),
                           // MegaprojectList, MegaprojectLabel, DiplomacyPanel (IntelSection, SpyMissions: spies), ProposalDialog, RelationBadge, research/ (ResearchPanel, TechCard, MegaprojectSection), battle/ (TacticalBattleView,
                           // GroundBattleView)
  i18n/                    // index.ts, message.ts, en-us.json, __tests__/
  persistence.ts           // localStorage: saved game, options; autosave timing, saveWhenLeaving
  settings.ts              // the player's options: Settings, defaults, parseSettings, auto-pause events
  wakeLock.ts              // keepScreenOn: Screen Wake Lock on touch devices
  fullscreen.ts            // Fullscreen API for the start screen's button; isInstalledApp (PWA display modes)
  debug.ts                 // debug mode (console logging, FPS counter)
  __tests__/               // store, persistence and wake lock tests
scripts/                   // ship-gallery.mjs (npm run dev:ships) and its page code,
                           // simulate.mjs (npm run simulate: batches of AI-vs-AI games)
public/                    // icon.svg: app icon source (PWA icons are generated from it)
```

## Roadmap

Ideas, roughly in order.

**Already built from the original roadmap:** real-time 2D fleet battles you command
yourself, invasions fought on the planet's surface (with one unit type a side), the
late-game economy (rush buying, administration costs, an AI that spends its treasury), and
building adjacency bonuses, planet morale and random events.

Commented out lines are reserved for later consideration, skip for now.

<!-- 2. **Sound and music**, especially cues for the events that pause the game. -->

1. **Species and traits:** playable factions with their own bonuses and preferred planets
   (through `modifiersOf`); rivals get one each.
2. **Diplomacy:** peace, war, trade agreements, alliances with AI empires (in progress:
`docs/DIPLOMACY.md`; all three stages are built; alliances and more are
later ideas there). Espionage (`docs/ESPIONAGE.md`) is built.
   **Megaprojects** (`docs/MEGAPROJECTS.md`): all three stages are built.
<!-- 5. **Ship designer:** hulls with weapon / shield / engine slots, unlocked by research. -->
3. **Ground combat with unit types** instead of one tank per transport.
   <!-- 6. **Heroes/officers** who lead fleets and govern colonies. -->
   <!-- 7. **Phone layout.** -->
