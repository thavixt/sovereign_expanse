# Sovereign Expanse

A real-time space strategy (4X) game for the browser, with a pause button.

Start with one homeworld in a galaxy nobody has mapped. Settle planets and build them up
tile by tile, deal with rival empires by treaty, trade, espionage or force, and race them to
machines that change the rules of the game. You win by taking every rival's last colony.

The game is playable from start to finish, and still under active development.

![The galaxy map: four empires, their fleets, and the megaprojects they are racing to finish](screenshots/galaxy-map.png)

| | |
| --- | --- |
| ![A fleet battle in 2D, with battleships trading fire](screenshots/fleet-battle.png) | ![An invasion fought on a planet's surface, tanks against militia](screenshots/ground-battle.png) |
| *Command your fleets in battle* | *Invade planets with ground forces* |
| ![The diplomacy screen: a rival's attitude, and a spy network with its missions](screenshots/diplomacy-and-spies.png) | ![The start screen, with the options for a new game](screenshots/start-screen.png) |
| *Deal with, and spy on rivals* | *Set up a new galaxy every time* |

## Features

- **Real time, at your pace.** Pause whenever you like, give orders, and run time at 1×, 2× or
  4×. Important events pause the game for you; you choose which.
- **Planets you build by hand.** Each planet is a grid of tiles. Ore makes better mines, some
  buildings work better side by side, and unhappy colonies can break away and join a rival.
- **Battles you can command.** Travel between star systems on *hyperlanes*, then fight your fleet battles and invasions yourself in 2D, or let the game simulate and resolve battles automatically.
- **Rivals with opinions.** They remember broken treaties and gifts, declare war, sue for peace
  and grow bolder as they grow rich. They know only what they can see, just like you.
- **Spies.** Fund networks to see a rival's finances, colonies and fleets, then steal its
  research, sabotage its worlds or stir up unrest.
- **Megaprojects.** Five machines no empire can hide: see the whole galaxy, triple your fleets'
  speed, stop needing credits. Every empire sees where one is being built, and whoever captures
  the planet takes it.
- **Fleets that look after themselves.** Order several at once, or tell one to defend an area and
  win back what you lost there.
- **A different galaxy every time.** 6 to 100 star systems and 1 to 10 rivals, generated from a
  seed you can share. Pirates, merchants, epidemics and lucky finds shake things up.

It installs as an app, works offline, and runs on desktop and tablets. *There's no phone layout
yet.*

## Your first game

1. **Pick a small galaxy** with one rival.
2. **Build on your homeworld.** Click its planet in the panel on the right, then drag buildings onto its tiles. A Research Lab is a good start.
3. **Choose a technology** from the research counter in the top bar, or your labs' work is lost. You can queue subsequent research topics to automate your empire's development.
4. **Explore** with your Scout: select it, then right-click a star (on a tablet, hold your finger on it).
5. **Settle a planet** with a Colony Ship from your Shipyard.
6. **Build warships** before your rival does. To take a colony, wear down its defense, then land Troop Transports.

**How to play**, on the start screen, has the full rules.

## Controls

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Move / zoom the map | Drag or W A S D / wheel | Drag / pinch |
| Select a system or fleet | Click | Tap |
| Select several fleets | Shift-click, or Shift-drag a box | Tick them in the fleet list |
| Send the selected fleets | Right-click a system, or point at it and press F | Hold a finger on a system |
| Pause / resume | Space | Top bar |
| Speed 1× / 2× / 4× | 1 / 2 / 3 | Top bar |
| Build on a planet | Drag a building onto a tile | Hold, then drag |
| In a 2D battle: select | Click, or drag a box | Tap, or drag a box |
| In a 2D battle: move or attack | Right-click | Tap the ground or an enemy |
| Close a panel | Esc | ✕ |

More keys: **R** research, **T** diplomacy and spies, **L** fleet list, **P** planet, **E** events.

## Good to know

- **Saving:** the game saves itself in your browser, both as you play and when you leave. There's
  one save, and a new game replaces it.
- **Choppy on a phone or tablet device?** Turn off "Sharp graphics" in Options (⚙).

## For developers

React 19 (with React Compiler), TypeScript, Vite, PixiJS for the map, Tailwind CSS, zustand, and
vitest.

The game's rules are plain TypeScript in [src/game/](src/game/), with no interface code. The same
seed and the same orders always play the same game, so whole games can be tested and simulated.

- **[AGENTS.md](AGENTS.md):** every rule in detail, the architecture, conventions and the
  [roadmap](AGENTS.md#roadmap).
- **[docs/](docs/):** the design plans behind the bigger features.


### Running it locally

Requirements:
- Node.js 26.

```sh
npm install
npm run dev
```

It opens at **https://localhost:8345**. The first run sets up a local HTTPS certificate, so
your system may ask for permission.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server, with the tests running alongside |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Serve the production build, which works offline |
| `npm run test` | Run the tests once |
| `npm run lint` | Lint |
| `npm run simulate` | Play AI-against-AI games and print balance statistics |