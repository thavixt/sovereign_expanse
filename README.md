# Sovereign Expanse

A real-time space strategy (4X) game for the browser.

Build an interstellar empire from a single homeworld. Explore a procedurally generated
galaxy, settle new worlds, lay out their cities building by building, research new
technology, and send your fleets against rival empires, all in real time that you can
pause whenever you need to think.

> **Status:** early development. You can explore with scouts, build on your colonies,
> build ships and found new colonies, and the game is saved in the browser so you can
> continue later. You can besiege and invade rival worlds, and win by taking every rival's
> last colony, and research a tech tree of 12 technologies. The computer rivals explore,
> expand, build fleets and attack you once they find you and feel strong enough.
> [AGENTS.md](AGENTS.md) describes the first version and how it will be built.

## The four X's

- **Explore:** scouts uncover a new galaxy every game, generated from a seed. Systems
  you haven't explored stay dark.
- **Expand:** colony ships settle planets. Every planet has its own surface grid where
  you place mines, labs, trade hubs, habitats and shipyards, so no two colonies play
  out the same.
- **Exploit:** your colonies' population works their buildings to produce credits,
  alloys and research. Planning each surface well is what makes an empire strong.
- **Exterminate:** build warships, move fleets along hyperlanes, defend your borders
  and invade enemy worlds. Rival empires do all of this too.

## What makes it different

- **Real time with pause.** The galaxy keeps moving. Pause at any moment, give orders,
  and pick a speed (1×, 2× or 4×) to resume. Important events can pause the game for you.
- **Hands-on colonies.** Your colonies are surfaces you build on, not lists of sliders.
  Terrain matters: ore deposits make better mines, rough ground can't be built on.
- **Short to medium sessions.** A small galaxy plays in about an hour, and the game is
  saved in the browser so you can stop at any time.
- **Installable app (PWA)** that works offline once installed.

## First version (v1)

- A galaxy of 6 to 100 star systems connected by hyperlanes, in five sizes from tiny to
  galactic.
- You against 1–3 computer-controlled rival empires (one on a tiny map).
- 3 resources (credits, alloys, research), 6 buildings, 7 ship types, and a small tech
  tree in three branches, plus a fourth for superweapons (suicide bombers, planet
  crackers, atomic bombs), each usable only a few times per game.
- Fleet battles and planet sieges are resolved automatically, with a battle report.
- You win by conquering every rival and lose if your last colony falls.

Later versions may add a ship designer, tactical real-time battles, diplomacy, spies,
heroes, and species with their own traits. See the roadmap in [AGENTS.md](AGENTS.md).

## Getting started

Requires Node.js 22.12 or newer.

```sh
npm install
npm run dev
```

The dev server runs at **https://localhost:8240**, using a local certificate from
vite-plugin-mkcert.

## Controls

The full rules are under **How to play** on the start screen.

| Action                         | How                                                   |
| ------------------------------ | ----------------------------------------------------- |
| Pan / zoom the map             | Drag or hold W A S D / mouse wheel (pinch on touch screens) |
| Select a system or fleet       | Left-click it (fleets are the small arrows)           |
| Send the selected fleet        | Right-click the destination system                    |
| Open a planet                  | Click it in the system panel                          |
| Build on a planet              | Pick a building in the planet view, then a free tile  |
| Queue five of a ship           | Ctrl-click it in the shipyard                          |
| Build a ship continuously      | Shift-click it in the shipyard (Shift-click again to stop) |
| Attack                         | Send warships to an enemy system; battles fight daily |
| Invade                         | With the planet's defense at 0, "Invade" in the fleet panel (needs Troop Transports) |
| Battle report                  | Click the battle's result in the event log            |
| Command a battle yourself      | Options → "Simulated fleet battles" off: click/drag to select, right-click to move or attack |
| Show / hide the event log      | "Events" button bottom left / "Hide" on the open log  |
| Pause / resume                 | Space (resumes at the last speed used)                |
| Set the speed                  | 0 pause, 1 / 2 / 4 for 1×, 2×, 4×, or the top bar buttons |
| Research panel                 | R, or the research counter in the top bar             |
| Options                        | ⚙ in the top bar or next to Launch (merging fleets, autosave, 2D battles, …) |
| Save and leave                 | "Main menu" (it also saves every 25 days, see Options, and on exit) |
| Resume a saved game            | "Continue" on the start screen                        |
| See the results again          | "Results" in the top bar, after the game has ended    |
| Close a panel                  | Esc                                                   |

## Stack

React 19 (with React Compiler) · TypeScript · Vite 8 · PixiJS 8 · Tailwind CSS v4 ·
zustand · i18next · vite-plugin-pwa · vitest · oxlint
