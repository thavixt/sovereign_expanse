# Performance ideas

Ideas for making the game run smoothly on weak devices. The test case is a Lenovo Tab M10
FHD Plus (TB-X606X): MediaTek Helio P22T, PowerVR GE8320 GPU, 1920×1200 screen. On it the
game is choppy. Its weak points are GPU fill rate and JavaScript speed, and the chip
throttles when it gets hot.

None of this is measured or implemented yet. The ideas are ordered roughly by expected gain
for the effort. The suggested order is: 0, then 1–3 (small and low-risk), then measure again
before 4–8.

## 0. Measure first

- Profile on the device itself: connect the tablet over USB, open `chrome://inspect` in
  Chrome on the PC, and record a Performance trace of the running game. It shows whether
  the time goes to the GPU, map drawing, React or the simulation.
- Add a small FPS / frame-time counter (dev builds, or a debug option) so changes can be
  compared on the tablet without a PC.

## GPU (likely the main cost on this device)

### 1. Lower the map's render resolution

`GalaxyCanvas` creates the Pixi `Application` with `resolution: window.devicePixelRatio`
(about 1.5–2 on tablets) and `antialias: true`. Capping the resolution at 1–1.25 and turning
MSAA off on touch devices means 2–4× fewer pixels drawn, with little visible difference on
a 10" screen.

### 2. Drop `backdrop-blur` on touch or low-end devices

The top bar, the side panels (`FleetPanel`, `SystemPanel`) and the event log use
`backdrop-blur`. Over a canvas that redraws every frame, the GPU re-blurs the area every
frame, which is often the biggest single cost on Android. Solid semi-transparent backgrounds
look almost the same.

### 3. Render only when something changes

The Pixi ticker renders every frame, even when the game is paused and nothing moves. Render
only when the camera, the game state or the selection changes, or while an animation runs
(selection pulse, battle markers, fleets moving). This also saves battery and heat, which
keeps the chip from throttling.

## Map drawing (CPU)

### 4. Don't rebuild the map on every zoom frame

In `GalaxyRenderer.update`, a zoom change redraws all lanes (`drawLanes`), dashed lanes
included, each made of many short segments, and every star body (`drawSystems`). During a
pinch that happens every frame. Options: draw once and let the camera scale do the work,
redrawing line widths only once the zoom settles; or skip the dashes while zooming.

### 5. Skip fleet redraws when nothing moves

`drawFleets` clears and redraws every fleet marker and route every frame. When paused with
nothing selected or moving, the previous frame's drawing can be kept.

## React and the simulation (CPU)

### 6. Fewer React updates

At 1× the store publishes a new `game` 10 times a second (more at 2× / 4×), and every
component that selects `game` re-renders each time. Options: at most one store update per
frame; narrower selectors (e.g. the top bar reading only credits, alloys and the day) so
most panels skip updates that don't concern them.

### 7. Visibility only when it can change

`updateVisibility` (`game/visibility.ts`) searches the lane graph for every empire on every
tick. Visibility can only change when a fleet reaches a system, a colony is founded or lost,
or a sensor tech is researched, so it can be skipped on other ticks. The determinism tests
must still pass.

### 8. Smooth out autosaves

Saving serialises about 115 KB of JSON (a medium galaxy) on the main thread, a visible
hitch on a slow CPU. Run it in idle time (`requestIdleCallback`) and keep the work done at
save time minimal.

## A "performance mode" option

Bundle 1–3 (resolution cap, no MSAA, no blur, render on change) into one option in
Options. It would be on by default for touch devices or devices with few CPU cores
(`navigator.hardwareConcurrency`), so desktops keep full quality and players can override
it either way.
