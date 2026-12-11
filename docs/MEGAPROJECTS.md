# Megaprojects: plan

Huge research projects that change how the game is played. Each is worked on at one planet that
every empire can see, so starting one is an open invitation to come and stop it.

They should fix three things about long games:
- **Few end.** Only about 1 in 8 AI games of 1,500 days has a winner.
- **Wealth piles up,** with nothing worth spending it on.
- **Research runs out** once the tech tree is finished.

It's built in three stages, one commit each. All numbers are starting points for balancing and
go in `src/game/data/megaprojects.ts`.

**Switch:** a new-game option, **Megaprojects** (`GameOptions.megaprojects`, on by default on
the start screen; absent means off). Rule tests run without it.

**Words used here:**
- **Project:** one of the five below.
- **Site:** the planet where an empire is working on a project.
- **Machine:** a finished project, standing on its planet.

## The projects

| Project | Effect for whoever holds the machine | Needs | Research | Credits / alloys | Stage |
| --- | --- | --- | --- | --- | --- |
| **Aegis** | All its colonies have ×3 defense | Planetary Shields | 1,500 | 5,000 / 5,000 | 1 |
| **Deep-Space Array** | Sees the whole galaxy and every fleet | Long-Range Sensors | 2,000 | 10,000 / 10,000 | 1 |
| **Lightspeed Travel** | Its ships travel 3× as fast | Xenoterraforming | 3,000 | 20,000 / 20,000 | 1 |
| **Orbital Lances** | Its warships can take besieged colonies without troops | Plasma Weapons | 3,000 | 20,000 / 20,000 | 2 |
| **Cryptocurrency** | It no longer needs credits: alloys pay for everything | Automated Labs | 3,000 | 20,000 / 20,000 | 3 |

The Aegis is the catch-up project: cheap, early, and most useful to an empire under attack.

## Rules for every project

### Starting one

Command: `startMegaproject { empireId, project, planetId }`. The price is paid at once. It's
refused when:
- the empire lacks the tech, the credits or the alloys;
- the planet isn't its colony, has no Research Lab, is besieged, or already has a site or
  machine;
- the empire already has an unfinished site;
- the project has been finished by anyone, or its machine destroyed.

Several empires can work on the same project at once, each at its own site. It's a race.

### Everyone knows

From the start, and for as long as the site or machine stands:
- **Sight:** every empire sees its system. This counts as ordinary sight, so seeing its owner
  there is first contact.
- **Highlight:** it's marked on everyone's map (see UI), and its progress is public.
- **News:** every empire gets a log entry when a site is started, reaches 50% and 90%, is
  finished, changes hands, or is destroyed.

### Working on it

- **Points:** the empire's daily research goes into the site instead of its current tech.
- **At least 100 days:** a site takes at most 1% of its cost a day. The rest goes to the current
  tech as usual.
- **Switching:** `focusMegaproject { empireId, on }` turns the labs back to techs, or to the site
  again. Progress is kept.
- **Paused:** no points go in while the planet is besieged or has no Research Lab.

### Finishing it

- The site becomes a machine, and its effect starts at once.
- Other sites of the same project are abandoned. Their owners get back half of what they paid;
  their research points are lost.

### Losing it

The site or machine belongs to **whoever holds the planet**:

| What happens to the planet | Unfinished site | Machine |
| --- | --- | --- |
| Captured, or breaks away | The new owner carries on from the same progress | The new owner gets the effect, the old one loses it |
| Shattered or atom-bombed | Gone; anyone can start again | Gone for good; nobody can ever build it again |

- An empire that captures a site while it has one of its own works on the one nearest to done.
- A successful **sabotage** mission on a site's planet has a third possible target: the project
  itself, which loses 10% of its cost in progress. Machines can't be sabotaged.

## How it's kept

- **State:** `GameState.megaprojects`, a list of sites and machines, and
  `GameState.lostMegaprojects`, the projects destroyed for good:

  ```
  { project, planetId, progress, startedAt: tick, finishedAt: tick | null, paid }   // Megaproject
  ```

  There's deliberately **no owner field**: the owner is whoever owns the planet's colony. So
  capture and secession need no extra code to hand it over.
- **Effects:** `modifiersOf` only gets the empire, not the game state. So each empire keeps a
  list of the machines it holds (`Empire.machines`), refreshed by `syncMachines` after every
  command and tick, before sight is recomputed. Effects are then read like any tech's.
- **Files:** rules in a new `src/game/megaprojects/`.

## Stage 1: Sites, and three projects (built)

Built as planned. In 16 AI games of 1,500 days, 2.6 projects are finished per game, the first
around day 420, and about 4 in 10 sites or machines see fighting. Games don't end any sooner yet
(2 of 16 have a winner, as before).

Everything above, plus the three projects with simple effects, and the AI.

### Effects

- **Deep-Space Array:** `visibleSystems` returns every system. `visibilityInputsChanged` must
  also notice changed machines and sites. Known side effects:
  - atomic bombs can reach every enemy colony;
  - spy networks no longer reveal anything extra, except finances.
- **Lightspeed Travel:** multiplies `speedMultiplier` by 3. Two things to check:
  - 2D battles read their speeds from `shipSpeed` too (`tactical/engine.ts`), and must **not**
    be sped up;
  - 4× is worth trying. Movement allows it: even a Scout would cross only a quarter of a lane
    per tick, so no interception is skipped.
- **Aegis:** multiplies `defenseMultiplier` by 3.

### AI

Without this, AI empires at peace would just watch you finish.

- **Attitude:** a new factor, `megaproject`, toward an empire with a site: −20, growing to −40 as
  it nears completion. Toward one with machines: −15 each, down to −45.
- **Targets:** a site or machine makes a colony count as half as costly when it chooses what to
  attack (`chooseTarget`). It still attacks only when strong enough.
- **Starting one:**
  - from day 300, when it can pay and still keep its reserves, makes at least 10 research a day,
    and isn't besieged anywhere;
  - at its capital, where its fleets already gather (since stage 3, later ones at its other
    colonies);
  - not a project someone else is past 50% on.
- **Which:** by temperament. Aggressive: Lightspeed first. Peaceful: Aegis first. Balanced: the
  Array first. Stages 2 and 3 add theirs.
- **Machines it captures elsewhere:** it treats that colony as threatened when building Defense
  Batteries.

### UI

- **Research panel:** a Megaprojects section with a card per project: effect, price, who is
  working on it and how far, or who holds it. Start asks for a planet, then for a second click,
  with a warning that every empire will see it.
- **Map:** a beacon in the owner's colour, with a ring showing progress. It pulses while
  unfinished and is still once finished: a pulse keeps the map redrawing at 20 fps, which an
  otherwise idle map doesn't (it matters on tablets).
- **List:** a small list of all sites and machines under the top bar, hidden while there are
  none. Clicking one centres the map on it.
- **System panel and planet view:** a line for the site or machine.
- **Auto-pause:** a new option, "A megaproject is started, nearly done or finished", on by
  default.
- **How to play:** a section in the Research tab.

### Tests

- **Starting:** price, and each refusal.
- **Progress:** the 1% limit, the surplus going to techs, switching, and pausing.
- **Finishing:** the effect starts; other sites end, with the refund.
- **Losing:** captured, seceded, shattered and bombed, both unfinished and finished.
- **Sight:** everyone sees the system, and no longer once the site is gone.
- **Sabotage:** on a site, never on a machine.
- **Effects:** each of the three, and that 2D battles keep their speed.
- **AI:** starts one, resents one, and prefers it as a target.
- **Switched off:** nothing changes.
- **Persistence,** determinism and the bot simulations.

## Stage 2: Orbital Lances (built)

Built as planned, with these differences:
- **Relief pauses it.** While an armed enemy of the bombarding fleet is in the system,
  bombardment waits. It goes on once the relief is beaten.
- **No new save version:** `Fleet.bombarding` is optional, so stage 1 saves still load.
- **The Aegis** now has this second effect in its description.

In 32 AI games of 1,500 days it makes little difference: about one surrender a game, as many
captures as before, and still 4 of 32 games with a winner. The AI isn't held back by a lack of
troops, so something else must end games (see Balance check).

Warships bombard a besieged colony from orbit until it surrenders. It needs no Troop
Transports, but you take a nearly empty planet, so troops remain the better way to take a
colony whole.

- **Order:** `bombard { empireId, fleetId, planetId }`, with the same conditions as an invasion
  (at war, in the system, besieged), but needing an armed fleet and the machine. It's kept on
  the fleet (`Fleet.bombarding`), and ends when the fleet gets another order, the siege lifts,
  or the machine is lost.
- **Each day:** the colony loses 0.01 population per point of the fleet's attack, at most 2. So
  a colony of 20 lasts at least 10 days, time for its owner to send help.
- **Surrender:** below 1 population it's captured with 1 population left, and its buildings
  intact. Otherwise it's an ordinary capture.
- **Combining:** troops can still land at any time, and bombardment leaves fewer defenders.
- **Counter:** bombardment doesn't work on colonies of whoever holds the **Aegis**.
- **AI:** aggressive empires build it first. With it, they attack without waiting for
  transports, and bombard once the siege holds.
- **UI:** a Bombard button in the fleet panel, with the days left until surrender. The colony's
  owner sees the same in the planet view. "A colony is besieged" auto-pause also covers
  bombardment starting (`log.colonyBombarded`).
- **Tests:** the daily loss and its limit, surrender, everything that ends it, the Aegis, and
  the AI.

## Stage 3: Cryptocurrency (built)

Built as planned, with these differences:
- **Orders only note their price (`paid`) when it isn't the usual one,** so older saves still load
  and no new save version was needed.
- **The AI builds at more than its capital.** A planet has room for one project, so each AI
  empire could only ever build one. Now the next goes to its colony nearest the capital. About 9
  projects are started and 4.4 finished per game of 1,500 days (4 and 3 before), and idle
  credits fell by more than half.

A problem since solved by disbanding ships (`docs/FLEETS.md`): an empire that builds a huge fleet on alloys and then loses the machine may be
unable to pay the fleet's upkeep in credits, and sinks into debt with no way to disband ships
(seen once in 16 AI games of 3,000 days).

Last because it touches the most: about 40 places read or change an empire's credits. For
whoever holds the machine:

| Today | With Cryptocurrency |
| --- | --- |
| Buildings and ships cost credits and alloys | Only the alloys |
| Upkeep, administration and spies cost credits | Alloys, at 1 alloy per 2 credits |
| Rushing and spy missions cost credits | Alloys, at the same rate |
| Tax, Trade Hubs and trade agreements earn credits | Alloys, at the same rate |
| Bankrupt below 0 credits | Below 0 alloys |

- **Income is converted too.** This wasn't in the original idea, but without it, upkeep would
  eat up the Mines' whole output and the project would ruin whoever built it.
- **The treasury is frozen:** credits can't be spent, given away or earned. They're kept, and
  usable again if the machine is lost. Merchants don't come, except to sell ships for alloys.
- **Why rushing isn't free:** with free rushing, every ship and building would be done in a day.
- **Refunds:** cancelling must return what was actually paid. Otherwise you could order without
  credits, lose the machine, then cancel and be "refunded" credits you never spent. So each
  queued order keeps its price (`paid`).
- **Code:** a new `economy/money.ts` (what an empire can spend, what something costs it, and
  charging it). Every place that uses credits goes through it, as a first commit that changes
  nothing by itself.
- **AI:** its credit thresholds (rushing, boldness, espionage) also go through `money.ts`, so
  they still work. Peaceful empires build it after the Aegis.
- **UI:** the top bar shows the credits greyed out as frozen, prices show alloys only, and the
  credits breakdown shows alloys.
- **Tests:** each row of the table, refunds across gaining and losing the machine, the frozen
  treasury, bankruptcy, and that other empires are unaffected.

## Balance check

After each stage, compare AI games with the commit before
(`npm run simulate -- --games 16 --ref <commit>`). `scripts/simulate.mjs` needs new statistics:
projects started, finished, captured and destroyed, and whether the first to finish one won.

| | Before | Goal | After stage 3 (32 games) |
| --- | --- | --- | --- |
| Games of 1,500 days with a winner | about 1 in 8 | at least 1 in 4 | 5 of 32: missed |
| Projects finished per game | – | 2–4 | 4.4 |
| Sites or machines attacked | – | at least 1 in 4 | about 4 in 10 |
| Winners who finished the first project | – | at most 3 in 4 | 4 of 4 (few games) |

The last one is the snowball check: if whoever is first nearly always wins, the race is over
before it starts. Remedies, in order: raise the 100 days, strengthen the Aegis, weaken the
effects.

## Files

| File | Stage | Change |
| --- | --- | --- |
| `data/megaprojects.ts`, `megaprojects/`, `ai/megaprojects.ts` | 1–3 | New |
| `types.ts`, `save.ts` | 1–3 | New state and checks; bump `SAVE_VERSION` in each stage (old saves stop loading) |
| `commands.ts`, `step.ts` | 1, 2 | New commands, daily progress, `syncMachines` |
| `galaxy/visibility.ts` | 1 | Sites everyone sees; the Array |
| `economy/modifiers.ts`, `economy/research.ts` | 1 | Effects; points going to sites |
| `tactical/engine.ts` | 1 | Battle speed without Lightspeed |
| `combat/superweapons.ts` | 1 | Destroying sites and machines |
| `espionage/missions.ts` | 1 | Sabotaging a site |
| `diplomacy/attitude.ts`, `ai/fleets.ts`, `ai/economy.ts` | 1, 2 | The AI's reactions |
| `combat/combat.ts` | 2 | Bombardment and surrender |
| `economy/money.ts` (new), and everything using credits | 3 | Cryptocurrency |
| `render/galaxyRenderer.ts`, `components/`, `settings.ts`, `en-us.json` | 1–3 | UI and text |
| `AGENTS.md` | 1–3 | The rules, and the roadmap |

## Later ideas (not in this plan)

- **Repeatable research:** small, ever dearer upgrades, so labs still matter once the tree and
  the projects are done.
- **A victory project:** finishing it wins the game. Only if these five don't end games.
- **Joint projects:** allies working on one site together, once there are alliances.
- **More projects,** for example one that terraforms every planet you own.
