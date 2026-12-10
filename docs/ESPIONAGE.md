# Espionage: plan

Spying on other empires: networks that reveal what a rival is doing, and later missions that
hurt it without declaring war. It adds two things the game lacks:
- **Something to do about a rival short of war.** Today that's only trade and gifts.
- **A running cost for rich empires,** which still out-earn what they can spend.

There are no spy units to manage. Each empire has at most **one network per empire it has
met**, run from the Diplomacy panel.

It's built in two stages, one commit each. Stage 1 can be played and judged on its own before
stage 2 is started. All numbers are starting points for balancing and go in
`src/game/data/espionage.ts`.

**Switch:** none of its own. Espionage is part of **Diplomacy** (`GameOptions.diplomacy`),
since it needs first contact and attitudes. With diplomacy off, there's no espionage.

**Pirates:** can't spy or be spied on. Nobody "meets" them.

**The AI doesn't cheat:** it plays by the same rules, through the same commands, and learns
only what its networks let it see.

## Stage 1: Networks and intel (built)

Built as planned, with these differences:
- `SpyNetwork` also keeps `reached`, the highest intel level so far, so each is announced once.
- `dailyEspionage` removes the networks of eliminated empires, instead of `victory.ts`.
- The AI goes on funding a network down to a quarter of the credits it starts one with, or its
  funding would flicker on and off.

In 16 AI games of 1,500 days, captures rose from 0.95 to 1.20 per 100 days, and wars stayed the
same (0.58 and 0.57).

You pay for a network each day, it grows, and a stronger one tells you more.

**State:** `Empire.networks`, by target empire. No entry means no network:

```
{ funding: 'none' | 'low' | 'high', strength: number }   // SpyNetwork, strength 0–100
```

**Command:** `fundNetwork { empireId, target, funding }`. It's refused when:
- the target isn't met (`error.notMet`);
- the target is eliminated;
- diplomacy is off.

It's allowed at war, at peace and during a truce.

**Cost and growth,** once a day:

| Funding | Credits a day | Strength a day |
| --- | --- | --- |
| None | 0 | −0.5; at 0, the entry is removed |
| Low | 2 + 0.5 × the target's colonies | +0.25 up to 50 (above 50: −0.5, down to 50) |
| High | 3 × low | +0.5 up to 100 |

- **Example:** against a rival with 12 colonies, low costs 8 credits a day and reaches its
  limit in 200 days. High costs 24 and takes 200 days to reach 100.
- **Where the cost goes:** a new `espionage` line in `EmpireReport`, subtracted from
  `credits` and shown in `CreditsBreakdown`.
- **Bankruptcy:** an empire with negative credits at the daily update has all its funding set
  to none before the day's costs are worked out. Otherwise its buildings would be switched off
  to pay for spies. It gets `log.spiesUnpaid`.
- **Elimination:** an eliminated empire's networks, and all networks on it, are removed.

**What a network reveals** (`intelLevel(network)` → 0–3):

| Level | From strength | You learn |
| --- | --- | --- |
| 1: Finances | 15 | Its credits, alloys, techs and current research, in the Diplomacy panel |
| 2: Colonies | 40 | Sight of every system where it has a colony |
| 3: Fleets | 70 | Sight of every system where it has a fleet (in flight: both ends of the lane) |

Levels 2 and 3 are ordinary sight, added in `visibleSystems` with no range around the system.
The map, the system panel and the AI's memory (`observe`) therefore need no changes. Three
things follow from it:
- **Charting:** the systems stay charted if the network is lost, so atomic bombs can reach
  them.
- **First contact:** seeing a third empire through a network counts as meeting it.
- **Recomputing sight:** `visibilityInputsChanged` must also compare each empire's intel
  levels. It must compare levels, not the networks themselves, or sight would be recomputed
  every time strength changes.

**Daily update:** `dailyEspionage` in a new `src/game/espionage/espionage.ts`. `step` runs it
after `dailyUnrest` and before `updateVisibility`.

**AI** (`planEspionage` in `ai/espionage.ts`, on its turns, before `planDiplomacy`):
- **How many:** one network at a time.
- **On whom:** an empire it's at war with, else the one it likes least. Never a trade partner.
- **When:** from `AI_SPY_CREDITS` (400) credits, if its daily balance stays above
  `AI_MIN_INCOME` after paying.
- **How much:** low; high from 1,600 credits.
- **Keeping the target:** it changes target only when the old one is eliminated, becomes a
  trade partner, or it goes to war with someone else. Otherwise no network would ever grow.

**UI, in each empire's card in the Diplomacy panel:**
- **An Intelligence section:** the network's strength as a bar marked at the three levels, and
  None / Low / High buttons with their daily cost.
- **Level 1 intel** under it, once reached.
- **Logs:** `log.intelGained` when a network reaches a level for the first time.

**How to play:** a section in the Diplomacy tab.

**Tests:**
- **Networks:** growth, limits and decay for each funding; cost in the report; the refusals.
- **Bankruptcy and elimination.**
- **Sight:** each level shows what it should, and it's lost when strength falls.
- **`visibilityInputsChanged`:** true when a level changes, false when only strength does.
- **AI:** picks the right target, keeps it, and stops when poor.
- **Diplomacy off:** nothing changes.
- **Persistence:** the save round trip, and `save.ts` refuses invalid networks.

**Balance check:** compare with the commit before (`npm run simulate -- --ref`). An AI that
sees more also attacks more:
- Seeing more colonies gives it more targets.
- Seeing more fleets changes its "stronger" and "weaker" attitude factors, and can make more
  of its colonies count as threatened.

Wars and captures should stay within about a third of what they were.

**Before going on:** play a game with stage 1. If the intel isn't interesting by itself, fix
that first.

## Stage 2: Missions and counter-intelligence (built)

Built as planned, with these changes from tuning in AI games (at first 70% of missions failed,
and unrest was never incited):
- Success starts at 60%, and counter-intelligence's defense is 10% (low) and 20% (high).
- An AI at war with a high-funded network skips sabotage, saving up to incite unrest.

Over 32 games of 1,500 days, empires run about 4–5 missions each, about half of them failing,
and spend 9% of their earnings on espionage. Both are a little below the goals under Balance
check. Wars, captures and secessions are unchanged.

A strong network can act, and empires can defend themselves.

### Missions

Command: `spyMission { empireId, target, mission, planetId? }`. It's carried out at once, with
the seeded RNG.

| Mission | Needs | Uses up | Credits | Effect |
| --- | --- | --- | --- | --- |
| Steal research | 40 | 30 | 3 days' income, at least 100 | 40% of the cost of a tech they have and you could research now |
| Sabotage | 50 | 30 | 2 days' income, at least 80 | One colony loses a building, or its current ship starts over |
| Incite unrest | 60 | 40 | 4 days' income, at least 120 | One colony's morale is 15 lower for 40 days |

"Needs" and "Uses up" are network strength. Income is your own `dailyIncome`, so missions stay
expensive late in a game. Both costs are paid whether or not the mission works.

- **Steal research:**
  - It prefers your current project, else picks a random tech. Superweapons can't be stolen.
  - The points go into `researchProgress`, stopping 1 short of the cost, so the tech is
    still finished the usual way.
- **Sabotage:**
  - You choose a colony you can see.
  - It hits one at random: any building but a Shipyard (like a meteor strike), or the ship
    being built.
- **Incite unrest:**
  - You choose a colony you can see.
  - It sets `Colony.agitatedUntil`, a new `agitators` morale factor, cleared when the colony
    changes hands.
  - 40 days can't reach the 60 days of unrest that secession takes, so it only tips over
    colonies already in trouble.
  - A colony that secedes joins whoever it would have anyway, not necessarily you.
  - With random events off there's no secession, only the lost output.

**Refused when:**
- the network is too weak, or the empire can't pay;
- the target is on alert (see Fairness);
- there's nothing to steal, or nothing to sabotage;
- the chosen colony isn't the target's, or can't be seen.

**Chances,** where *defense* is the target's counter-intelligence (below):

- **Success:** 60% + 0.5% per point of strength above what the mission needs − defense, kept
  between 10% and 90%.
- **Getting caught:** 20% + defense, and 20% more if the mission failed. A mission can succeed
  and still be caught.

**When caught:**
- The network loses 20 more strength.
- The victim learns who did it (`log.spiesCaught`). Otherwise it's told only that unknown
  agents struck (`log.agentsStruck`).
- It's noted in `Relation.incidents` (`{ by, tick }[]`), which gives a new attitude factor:
  `espionage`, −15 per incident, down to −45, fading over 200 days.

Being caught isn't an act of war and doesn't break a treaty.

### Counter-intelligence

`Empire.counterIntel`, set by `fundCounterIntel { empireId, funding }`. It works against every
foreign network at once:

| Funding | Credits a day | Enemy networks grow | Defense | Chance a day to uncover each network |
| --- | --- | --- | --- | --- |
| None | 0 | ×1 | 0% | 0 |
| Low | 1 + 0.5 × own colonies | ×0.75 | 10% | 0.25% |
| High | 3 × low | ×0.5 | 20% | 0.5% |

An uncovered network counts as caught: its owner is named, it loses 20 strength, and it's an
incident. The cost is part of the same `espionage` line, and bankruptcy stops it too.

### Fairness

Being a victim must not feel like one more bad random event:
- **Warning:** when a foreign network reaches strength 40, the earliest a mission is possible,
  its target gets `log.agentsSuspected`. With high counter-intelligence it also names the
  empire. At most once per 100 days per network (`SpyNetwork.warnedAt`).
- **Alert:** after any mission against an empire, nobody can try another on it for 30 days
  (`Empire.alertUntil`, `error.onAlert`). In a game with ten rivals, this is what stops them
  all striking at once.
- **No early missions:** the AI runs none before its `firstAttackDay`.
- **Auto-pause:** a new option, "Foreign agents strike" (`log.agentsStruck`,
  `log.spiesCaught`), on by default.

### AI

- **Missions:** only against empires it's at war with, or with an attitude at or below its
  `WAR_ATTITUDE`. It must keep `AI_RUSH_RESERVE` credits.
- **Which:** incite unrest at a colony it sees, if at war and its network is strong enough;
  otherwise steal research if it can; otherwise sabotage. It must not use a colony's real
  morale to choose, since it can't see it.
- **Counter-intelligence:** low from 400 credits; high for 100 days after being struck, if it
  can afford it.

### UI

- **Missions:** buttons in the Intelligence section, each showing its cost, chance of success
  and chance of being caught. Two clicks to confirm. Missions on a colony first show a list
  of the ones in sight. The chances take the target's counter-intelligence into account, so
  they give it away; that's simpler than hiding it.
- **Counter-intelligence:** None / Low / High at the top of the Diplomacy panel.
- **Planet view:** the `agitators` reason in the morale list.
- **Attitude reasons:** "Caught spying".

### Tests

- **Each mission:** its effect, costs and refusals.
- **Chances:** the limits, and the effect of defense.
- **Caught:** strength lost, attitude, and that the treaty stays.
- **Not caught:** the victim's log doesn't name the empire.
- **Agitators:** lower morale, wear off, and are cleared on capture and secession.
- **Counter-intelligence:** growth, uncovering, cost, bankruptcy.
- **Alert and warning.**
- **AI:** runs missions only when allowed, and answers being struck.
- **Determinism and persistence,** and the bot simulations.

**Balance check,** over 1,500-day AI games:
- 5–15 missions per empire, and no empire struck more than about once per 100 days on average.
- Secessions still rare (0–3 a game now).
- Wars and captures within about a third of what they were.
- The share of late-game income spent on espionage: aim for 10–20%.

`scripts/simulate.mjs` needs new statistics for this: missions by type, times caught and
credits spent.

## Files

| File | Stage | Change |
| --- | --- | --- |
| `data/espionage.ts`, `espionage/espionage.ts`, `ai/espionage.ts` | 1, 2 | New |
| `types.ts`, `save.ts` | 1, 2 | New state and checks; bump `SAVE_VERSION` in each stage (old saves stop loading) |
| `commands.ts` | 1, 2 | The new commands |
| `step.ts`, `galaxy/visibility.ts` | 1 | Daily update, sight |
| `economy/economy.ts` | 1, 2 | The cost, bankruptcy; the morale factor |
| `diplomacy/attitude.ts` | 2 | The `espionage` factor |
| `state.ts`, `combat/`, `events/unrest.ts` | 2 | Clearing agitators when a colony changes hands |
| `settings.ts` | 2 | Auto-pause option |
| `DiplomacyPanel.tsx`, `CreditsBreakdown.tsx`, `rules/`, `en-us.json` | 1, 2 | UI and text |
| `AGENTS.md` | 1, 2 | The rules, and the roadmap (espionage is commented out there today) |

`DiplomacyPanel.tsx` is already long, so the Intelligence section should be its own component.

## Later ideas (not in this plan)

- **Framing:** a mission that blames another empire when caught.
- **Planted intel:** false information fed to a rival's network.
- **Tech and species:** spying techs, and species that are good or bad at it.
- **Shared intel:** with allies, once there are alliances.
- **Expelling spies:** demanding that a rival withdraw its network, with war as the threat.
