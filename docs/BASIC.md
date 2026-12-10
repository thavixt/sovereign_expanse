# Staged changes

New features and changes not yet committed. Details are in AGENTS.md.

## Fleets and combat

- **Interception at systems:** a fleet passing through a system where an armed enemy fleet
  is (already stopped there, or arriving in the same tick) is stopped there and must fight.
  Fleets can no longer slip past each other. Both sides get a log entry. Unarmed fleets
  (e.g. Scouts) stop nobody.
- **Rally points:** a colony with a Shipyard can send every new ship to another colony on
  its own ("Send new ships to" under the shipyard). It works with continuous production.

## Late-game economy (roadmap #1)

- **Rush buying:** a ⚡ button on the item at the front of the construction and shipyard
  queues finishes it at the next daily update for credits (2× its price for the days
  skipped). On touch screens it needs two taps.
- **Administration:** every colony beyond the first 5 costs credits a day, growing with
  empire size (0.3 × excess²).
- **Credits breakdown:** tap the credits in the top bar to see tax, building output,
  upkeep, ship upkeep and administration.
- **AI spends its treasury:** rich rivals rush every day, build up to 4 Shipyards, queue
  more ships and keep larger fleets (limited by upkeep), so wars are more decisive. The
  biggest empires still pile up credits.

## Colonies (roadmap #5)

- **Adjacency bonuses:** Mine next to a Mine +0.5 alloys, Trade Hub next to a Habitat Dome +1
  credit, Research Lab next to a Research Lab +1 research, Defense Battery next to a Defense
  Battery +10 defense. Each building gets its bonus once. The surface marks these buildings
  ✦, and the build palette lists the rules. The AI places its buildings to get them.
- **Planet morale (0–100):** worked out from the capital, room to grow or overcrowding,
  people without work, Defense Batteries, enemy fleets, sieges and empire size. It scales
  building output from ×0.75 to ×1.25. The planet view shows it, with the reasons on tap.
- **Random events:** about one every 50 days per empire from day 30: trade windfall, alloy
  cache, research breakthrough, settlers, ore discovery, derelict Frigate, epidemic, meteor
  strike, embezzlement. Rivals get them too. Bad ones show as warnings in the event log. A
  toggle on the start screen switches them off for a new game.

## Other

- The AI picks its next research project the day the last one finishes, not on its next
  turn.
- In-game keyboard shortcuts are ignored while a dropdown has focus.
- How to play covers interception, rush buying, administration, adjacency, morale and
  random events.
- The roadmap in AGENTS.md drops the items now built.
- Saves from before the rally points (save version 11) no longer load.
