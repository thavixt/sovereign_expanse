# Easier fleets: plan

Late in a game, the hard part is steering many fleets at once: raids, revolts and sieges all
over the galaxy, one fleet at a time. One real game's last 2,000 of 5,000 days were a two-way
war with colonies in constant revolt. This plan makes that easier in three steps, one commit
each, the simplest first:

| Step | What | Why |
| --- | --- | --- |
| 1 | **Disband ships** | A fleet you can't pay for shouldn't ruin you for good |
| 2 | **Several fleets at once** | One order for many fleets |
| 3 | **Defend an area** | Fleets that look after themselves |

Everything new kept on fleets or in the game state is optional, as patrols are, so saves from
before still load.

## Step 1: Disband ships (built)

Command: `disbandShips { empireId, fleetId, shipIds }`. The ships are gone, with no refund.

- **Refused** during a battle (in a system or on a lane), or for ships not in the fleet.
- **Not losses:** they don't count as ships lost, and a limited ship (a Planet Cracker, say) can't
  be built again.
- **UI:** a Disband button in the fleet panel, clicked twice. It uses the same − n + counters as
  splitting (the most damaged first); with none chosen, it's the whole fleet.
- **AI:** when bankrupt, it disbands ships until it makes a profit again, enough to pay off its
  debt within 60 days. Those with the least attack for their upkeep go first. This also fixes
  the debt trap left by Cryptocurrency.

**Tests:** the command and its refusals; the AI recovers from debt and leaves a healthy fleet
alone.

## Step 2: Several fleets at once (built)

**Selecting**, your own fleets only:

| How | Where |
| --- | --- |
| Shift-click adds a fleet, or takes it out | Map, fleet list, system panel |
| Shift-drag draws a box | Map |
| A checkbox on each row | Fleet list (the way to do it on touch screens) |

A plain click selects one fleet again, as now.

**Ordering:** every way of sending a fleet sends all of them (right-click, long press, F, "Send …
here"). One that can't go doesn't stop the others.

**Panel:** with two or more selected, a group panel replaces the fleet panel. It lists them (✕
takes one out), shows their ships in total, and has buttons for all of them: stop, merge those
stopped in the same system, and (from step 3) defend.

**How it's kept:** `fleetGroup` in the store: two or more fleet ids, or none. It's interface
state, never saved. Fleets that are destroyed or merged leave the group; when one is left, it's
an ordinary selection.

**Tests:** adding and taking out, only your own, orders to all, fleets merging or being
destroyed while selected.

## Step 3: Defend an area (built)

Built as planned. Two things to know:
- The Defend buttons turn **Retake lost colonies** on; switch it off in the fleet panel.
- Colonies lost before `lostColonies` existed (in older saves) aren't remembered, so they aren't
  retaken.

A standing order: the fleet guards its **post** and everything within 3 lanes of it, and comes
back when there's nothing to do.

Command: `setGuard { empireId, fleetId, guard: { post, retake } | null }`, kept in `Fleet.guard`.
It needs an armed fleet and a system you know. Like a patrol, it ends when you give the fleet
another order.

Every day, the fleet does the first of these that applies:

1. **An armed enemy is where it is stopped:** it fights. If the enemy is more than twice as
   strong, it falls back to your nearest safe colony.
2. **Badly damaged** (below half its hull): it goes to your nearest safe Shipyard, and stays until
   it's repaired (95%).
3. **An enemy fleet is in its area:** it attacks the nearest one it's at least as strong as, those
   at your colonies first. It doesn't attack enemies at their own colonies.
4. **A lost colony is in its area** (only with **Retake lost colonies** on): it goes there,
   besieges it, and takes it with its troops or the Orbital Lances.
5. **Otherwise** it returns to its post, or waits at a safe colony while the post is held by an
   enemy too strong for it.

Details:
- **No cheating:** it only reacts to what you can see.
- **Retaking** needs more troops than the colony has people, or the Orbital Lances. It never
  declares war, so a colony that joined an empire you're at peace with stays lost until you do.
- **What counts as lost:** `GameState.lostColonies` remembers who lost which planet to whom, by
  capture or revolt, until they get it back.
- **Invasions** it starts are fought in 2D or simulated, following your option.
- **Merging:** like patrolling fleets, defending fleets aren't merged automatically.
- **The AI** doesn't use it: its fleets already do all this.

**UI:** a Defend button in the fleet and group panels (its post is where the fleet is, or is
heading). While defending, the panel shows the post, a Retake lost colonies switch and Stop
defending. The map rings the post of the selected fleet, and the fleet list says what it
guards.

**Code:** `fleets/guard.ts`, run once a day after the AI. It moves fleets directly rather than
with `moveFleet`, which would end the order.

**Tests:** each of the five rules, fog of war, what ends it, retaking by troops and by lances,
peace, 2D battles waiting, saves.

## Files

| File | Step | Change |
| --- | --- | --- |
| `commands.ts`, `types.ts` | 1, 3 | The new commands |
| `ai/economy.ts`, `ai/index.ts` | 1 | Disbanding when broke |
| `store/gameStore.ts`, `render/`, `GalaxyCanvas.tsx` | 2 | Selecting and ordering several fleets |
| `FleetPanel.tsx`, `FleetList.tsx`, `SystemPanel.tsx`, `FleetGroupPanel.tsx` (new) | 1–3 | UI |
| `fleets/guard.ts`, `data/guard.ts` (new), `step.ts`, `state.ts`, `save.ts` | 3 | The standing order |
| `AGENTS.md`, How to play | 1–3 | The rules |

## Later ideas (not in this plan)

- **Arriving together:** a group that travels at its slowest fleet's speed.
- **Numbered groups:** keeping a group under a key, as in real-time strategy games.
- **Defending together:** several defending fleets joining up against an enemy too strong for
  each alone.
- **Reinforcements:** new ships finding their own way to a defending fleet.
