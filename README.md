# Sovereign Expanse

A real-time space strategy (4X) game for the browser.

Build an interstellar empire from a single homeworld. Explore a procedurally generated
galaxy, settle new worlds, lay out their cities building by building, research new
technology, and send your fleets against rival empires, all in real time that you can
pause whenever you need to think.

> **Status:** playable from start to finish, still in development. Explore, colonise,
> build, research, and win by taking every rival's last colony, against computer rivals
> that expand, build fleets and come for you once they feel strong enough. Command your
> fleet battles and invasions yourself in 2D, or let them play out on their own. Your game
> is saved in the browser so you can continue later. [AGENTS.md](AGENTS.md) has the full
> rules and how the code is built.

## The four X's

- **Explore:** scouts uncover a new galaxy every game, generated from a seed. Systems
  you haven't explored stay dark.
- **Expand:** colony ships settle planets. Every planet has its own surface grid where
  you place mines, labs, trade hubs, habitats, shipyards and defense batteries, so no two
  colonies play out the same.
- **Exploit:** your colonies' population works their buildings to produce credits,
  alloys and research. Planning each surface well is what makes an empire strong.
- **Exterminate:** build warships, move fleets along hyperlanes, defend your borders,
  besiege enemy worlds and invade them. Rival empires do all of this too.

## What makes it different

- **Real time with pause.** The galaxy keeps moving. Pause at any moment, give orders,
  and pick a speed (1×, 2× or 4×) to resume. Important events can pause the game for you,
  and you choose which.
- **Hands-on colonies.** Your colonies are surfaces you build on, not lists of sliders.
  Terrain matters: ore deposits make better mines, rough ground can't be built on.
- **Battles you can command.** When your ships meet the enemy, take control in a
  real-time 2D battle, or let it resolve on its own. Invasions can be fought on the
  planet's surface: tanks against the colony's militia.
- **Short to medium sessions.** A medium size galaxy plays in about an hour, and the game is
  saved in the browser so you can stop at any time and continue later.
- **Installable app (PWA)** that works offline once installed, on desktop and tablets.

## What's in the game

- A galaxy of 6 to 100 star systems connected by hyperlanes, in five sizes from tiny to
  galactic.
- You against 1–10 computer-controlled rival empires, on easy, normal or hard. How many
  depends on the galaxy size, and choosing a size suggests a number.
- 3 resources (credits, alloys, research), 6 buildings and 7 ship types.
- A tech tree of 12 technologies in three branches, plus a fourth for superweapons
  (suicide bombers, planet crackers, atomic bombs), each usable only a few times per game.
  Queue research to have one tech follow another.
- Fleet battles in star systems and on hyperlanes, sieges and invasions, each with a
  battle report.
- You win by conquering every rival and lose if your last colony falls.

Later versions may add a richer late-game economy, sound, species with their own traits,
diplomacy and a ship designer. See the roadmap in [AGENTS.md](AGENTS.md#roadmap).

## Getting started

Requires Node.js 22.12 or newer.

```sh
npm install
npm run dev
```

The dev server runs at **https://localhost:8345**, using a local certificate from
vite-plugin-mkcert.

| Command           | Purpose                                           |
| ----------------- | ------------------------------------------------- |
| `npm run dev`     | Dev server                                        |
| `npm run build`   | Type-check and build for production               |
| `npm run preview` | Serve the production build (with offline support) |
| `npm run test`    | Run the tests                                     |
| `npm run lint`    | Lint                                              |

## Controls

The full rules are under **How to play** on the start screen.

| Action                    | Mouse and keyboard                                                                   | Touch                                            |
| ------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Pan / zoom the map        | Drag or hold W A S D / mouse wheel                                                   | Drag / pinch                                     |
| Select a system or fleet  | Click it (fleets are the small arrows)                                               | Tap it                                           |
| Send the selected fleet   | Right-click the destination system                                                   | Long-press it, or tap it and press "Send … here" |
| Open a planet             | Click it in the system panel                                                         | Tap it in the system panel                       |
| Build on a planet         | Drag a building onto a free tile, or pick it and click tiles                         | Hold and drag a building onto a tile, or pick it and tap tiles |
| Demolish a building       | Drag Demolish onto it, or pick Demolish and click it                                 | The same, with taps                              |
| Queue five of a ship      | ×5 next to it in the shipyard, or Ctrl-click it                                      | ×5 next to it in the shipyard                    |
| Build a ship continuously | ♾ next to it in the shipyard, or Shift-click it (again to stop)                      | ♾ next to it in the shipyard (again to stop)     |
| Research                  | R or the research counter; "Research" or "Queue" on a tech                           | Tap the research counter                         |
| Attack                    | Send warships to an enemy system                                                     |                                                  |
| Invade                    | With the planet's defense at 0, "Invade" in the fleet panel (needs Troop Transports) |                                                  |
| Command a 2D battle       | Click or drag to select (Shift adds), right-click to move or attack                  | Drag to select or tap to add / remove, then tap  |
| Battle report             | Click the battle's result in the event log                                           | Tap it                                           |
| Show / hide the event log | "Events" button bottom left / "Hide" on the open log                                 |                                                  |
| Pause / resume            | Space (resumes at the last speed used)                                               | The top bar buttons                              |
| Set the speed             | 0 pause, 1 / 2 / 4 for 1×, 2×, 4×, or the top bar buttons                            |                                                  |
| Close a panel             | Esc                                                                                  | ✕                                                |

**Options** (⚙ in the top bar or next to Launch): autosave interval, merging fleets that
meet, which events pause the game, sharp graphics, and whether fleet battles and
invasions are fought in 2D or simulated.

**Saving:** the game saves itself every 25 days (see Options), when you leave the page and
on "Main menu". "Continue" on the start screen picks it up again. After a game ends,
"Results" in the top bar shows the summary again.

**On a tablet:** if the game runs choppily, turn off "Sharp graphics" in Options. Opening
the game once with `?debug=1` in the address shows a frame-rate counter (`?debug=0` hides
it). While a game is open, the screen stays on.

## Stack

React 19 (with React Compiler) · TypeScript · Vite 8 · PixiJS 8 · Tailwind CSS v4 ·
zustand · i18next · vite-plugin-pwa · vitest · oxlint
