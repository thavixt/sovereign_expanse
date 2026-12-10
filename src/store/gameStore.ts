// The app store: the game in progress, the game speed and UI-only state (selection, open
// panels, camera requests, notices). UI-only state is never saved.
import { create } from 'zustand'
import { applyCommand, validateCommand } from '../game/commands'
import { describeMessage, gameLog } from '../game/logger'
import { createGame } from '../game/galaxy/setup'
import { isWaiting, stepMany } from '../game/step'
import { isAutosaveDue, loadSettings, saveGame, saveSettings } from '../persistence'
import { autoInvasions } from '../game/fleets/autoInvade'
import { arrivalMerges, newShipMerges } from '../game/fleets/autoMerge'
import { hopDistances } from '../game/galaxy/graph'
import { coloniesOf, fleetsAt } from '../game/state'
import { ownSelected, refreshSelection, selectionOf, type FleetSelection } from './selection'
import { knowledgeOf } from '../game/galaxy/visibility'
import { AUTO_PAUSE_EVENTS, AUTO_PAUSE_OPTIONS, type Settings } from '../settings'
import type { Command, FleetId, GameMessage, GameOptions, GameSpeed, GameState, PlanetId, ShipId, SystemId } from '../game/types'

export interface GameStore extends FleetSelection {
  game: GameState | null
  speed: GameSpeed
  /** The speed Space resumes to. */
  resumeSpeed: Exclude<GameSpeed, 0>
  selectedSystemId: SystemId | null
  /** The planet whose surface view is open. */
  selectedPlanetId: PlanetId | null
  /** The system under the mouse pointer on the map (the F key sends the selected fleet there). */
  hoveredSystemId: SystemId | null
  /** Dev only: draw the whole galaxy, ignoring fog of war. */
  revealMap: boolean
  /** Asks the map to centre on a system; `nonce` makes repeated requests distinct. */
  focusRequest: { systemId: SystemId; nonce: number } | null
  /** A rejected command's reason, shown briefly. */
  notice: { message: GameMessage; nonce: number } | null
  /** The battle report shown in a dialog (BattleReport.id), or null. */
  openReportId: number | null
  /** Whether the event log is expanded (it starts collapsed on narrow screens). */
  eventLogOpen: boolean
  /** Id of the newest log entry the player has seen; newer ones count as unread while the log is collapsed. */
  logSeenId: number
  /** The victory / defeat screen is showing (it opens when the game ends; "View the galaxy" hides it). */
  endScreenOpen: boolean
  /** The research panel is open. */
  researchOpen: boolean
  /** The diplomacy panel is open. */
  diplomacyOpen: boolean
  /** The list of the player's fleets is shown. */
  fleetListOpen: boolean
  /** The Options dialog is open. */
  optionsOpen: boolean
  /** The atomic bomb targeting dialog is open. */
  bombTargetingOpen: boolean
  /** The log entry of the random event shown in its dialog (null: none shown). */
  randomEventId: number | null
  /** A computer rival's offer shown in its dialog (null: none shown). */
  proposalId: number | null
  /** Picking the two systems of a patrol on the map: the fleet, and the first system once picked (null: not picking). */
  patrolPick: { fleetId: FleetId; first: SystemId | null } | null
  /** The player's options (see settings.ts). */
  settings: Settings

  /** Starts a new game (and saves it, replacing any saved game). */
  newGame: (options: GameOptions) => void
  /** Resumes a game loaded from storage (paused). */
  continueGame: (game: GameState) => void
  /** Saves the game and returns to the start screen. */
  quitToMenu: () => void
  setSpeed: (speed: GameSpeed) => void
  togglePause: () => void
  /** Runs `ticks` simulation steps (called by the game loop). */
  advance: (ticks: number) => void
  /**
   * Validates and applies a player command. Commands are applied between frames, so always
   * at a tick boundary. Returns false (and shows the reason) if it was rejected.
   */
  issue: (command: Command) => boolean
  /** The same for several commands: those that are valid are applied. False (with the reason) if none was. */
  issueAll: (commands: readonly Command[]) => boolean
  /** `keepFleet`: keep the player's selected fleet selected (taps on touch screens). */
  selectSystem: (id: SystemId | null, keepFleet?: boolean) => void
  selectFleet: (id: FleetId | null) => void
  /** Adds one of the player's fleets to those selected, or takes it out. */
  toggleFleet: (id: FleetId) => void
  /** Adds the player's fleets among these to those selected. */
  addFleets: (ids: readonly FleetId[]) => void
  /** Sends the player's selected fleets to a system. */
  sendFleets: (to: SystemId) => void
  setHoveredSystem: (id: SystemId | null) => void
  /**
   * The F key: sends the player's selected fleets to the system under the pointer, or else to
   * the system whose panel is open. Does nothing without such a fleet or destination.
   */
  sendSelectedFleet: () => void
  /** The P key: closes the open planet, or opens the planet of the selected system (or fleet). */
  togglePlanet: () => void
  openPlanet: (id: PlanetId | null) => void
  focusSystem: (id: SystemId) => void
  toggleRevealMap: () => void
  dismissNotice: () => void
  openReport: (id: number | null) => void
  toggleEventLog: () => void
  setEndScreenOpen: (open: boolean) => void
  setResearchOpen: (open: boolean) => void
  setDiplomacyOpen: (open: boolean) => void
  setFleetListOpen: (open: boolean) => void
  setOptionsOpen: (open: boolean) => void
  setBombTargetingOpen: (open: boolean) => void
  /** Closes the random event dialog; `resume`: and lets time run again at the last speed. */
  closeRandomEvent: (resume: boolean) => void
  /** Closes the offer dialog (the offer stays open in the diplomacy panel); `resume`: time runs again. */
  closeProposal: (resume: boolean) => void
  /** Ends the waiting 2D battle with its result; `withdraw` also sends the player's surviving ships away. */
  resolveBattle: (hulls: Record<ShipId, number>, withdraw: boolean) => void
  /** Ends the waiting ground battle with the troops and defenders left (a retreat leaves both). */
  resolveInvasion: (troopsLeft: number, defendersLeft: number) => void
  /** Starts picking a patrol for one of the player's fleets on the map (closing what covers the map). */
  startPatrolPick: (fleetId: FleetId) => void
  /** A system clicked while picking a patrol: the first end, or the second (which gives the order). */
  pickPatrolSystem: (systemId: SystemId) => void
  cancelPatrolPick: () => void
  /** Changes some options and keeps them (in the browser, not in the game). */
  updateSettings: (change: Partial<Settings>) => void
}

/** The player's nearest colony system other than `from`, by lanes (where withdrawing ships go). */
function retreatTarget(game: GameState, from: SystemId): SystemId | null {
  const hops = hopDistances(game.systems, from)
  const options = coloniesOf(game, game.playerId)
    .map((p) => p.systemId)
    .filter((id) => id !== from && hops.has(id))
    .sort((a, b) => hops.get(a)! - hops.get(b)! || a.localeCompare(b))
  return options[0] ?? null
}

/** An autosave waits for idle time at most this long (ms). */
const AUTOSAVE_IDLE_TIMEOUT = 2000
let autosavePending = false

/**
 * Autosaves in the browser's idle time (soon after, at the latest), so writing the save
 * doesn't make a frame stutter. It saves the game as it is by then; if the player has
 * left it meanwhile (it was saved on the way out), there is nothing to do.
 */
function scheduleAutosave(): void {
  if (autosavePending) return
  autosavePending = true
  const run = () => {
    autosavePending = false
    const { game } = useGameStore.getState()
    if (game) saveGame(game, 'autosave')
  }
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: AUTOSAVE_IDLE_TIMEOUT })
  else setTimeout(run, 0)
}

/** True if the player got a log entry between `before` and `after` that pauses the game (see the options). */
export function shouldAutoPause(before: GameState, after: GameState, autoPause: Settings['autoPause']): boolean {
  const keys = new Set(AUTO_PAUSE_OPTIONS.filter((option) => autoPause[option]).flatMap((option) => AUTO_PAUSE_EVENTS[option]))
  const lastSeen = before.log.at(-1)?.id ?? -1
  return after.log.some((e) => e.id > lastSeen && e.empireId === after.playerId && keys.has(e.message.key))
}

/** Id of the player's newest log entry (-1 if none). */
function latestPlayerLogId(game: GameState | null): number {
  if (!game) return -1
  for (let i = game.log.length - 1; i >= 0; i--) if (game.log[i].empireId === game.playerId) return game.log[i].id
  return -1
}

/** Id of the player's newest random event logged between `before` and `after` (null if none). */
export function newRandomEvent(before: GameState, after: GameState): number | null {
  const lastSeen = before.log.at(-1)?.id ?? -1
  for (let i = after.log.length - 1; i >= 0 && after.log[i].id > lastSeen; i--) {
    const entry = after.log[i]
    if (entry.empireId === after.playerId && entry.message.key.startsWith('log.event.')) return entry.id
  }
  return null
}

const gameJustEnded = (before: GameState, after: GameState) => before.outcome === null && after.outcome !== null

/** When the game ends: stop, drop the save (a finished game isn't kept), show the end screen. */
function endGame(game: GameState): Partial<GameStore> {
  gameLog('info', `Game over: ${game.outcome!.result} on tick ${game.outcome!.tick}`)
  saveGame(game, 'game over')
  return { speed: 0, endScreenOpen: true, selectedPlanetId: null, openReportId: null, researchOpen: false, diplomacyOpen: false, bombTargetingOpen: false, randomEventId: null, proposalId: null }
}

/** Store state for showing `game` from the start: paused, home system selected and centred. */
function openGame(game: GameState): Partial<GameStore> {
  const home = game.empires[game.playerId].homeSystemId
  return {
    game,
    speed: 0,
    selectedSystemId: home,
    selectedFleetId: null,
    fleetGroup: [],
    selectedPlanetId: null,
    focusRequest: { systemId: home, nonce: Date.now() },
    notice: null,
    openReportId: null,
    logSeenId: latestPlayerLogId(game),
    endScreenOpen: game.outcome !== null,
    researchOpen: false,
    diplomacyOpen: false,
    optionsOpen: false,
    bombTargetingOpen: false,
    randomEventId: null,
    proposalId: null,
    patrolPick: null,
  }
}

export const useGameStore = create<GameStore>()((set, get) => ({
  game: null,
  speed: 0,
  resumeSpeed: 1,
  selectedSystemId: null,
  selectedFleetId: null,
  fleetGroup: [],
  selectedPlanetId: null,
  hoveredSystemId: null,
  revealMap: false,
  focusRequest: null,
  notice: null,
  openReportId: null,
  eventLogOpen: false,
  logSeenId: -1,
  endScreenOpen: false,
  researchOpen: false,
  diplomacyOpen: false,
  fleetListOpen: false,
  optionsOpen: false,
  bombTargetingOpen: false,
  randomEventId: null,
  proposalId: null,
  patrolPick: null,
  settings: loadSettings(),

  newGame: (options) => {
    const game = createGame(options)
    gameLog('info', `New game, seed "${game.options.seed}"`, game.options)
    // Replaces any earlier saved game right away, so "Continue" always means this one.
    saveGame(game, 'new game')
    set(openGame(game))
  },

  continueGame: (game) => {
    gameLog('info', `Continuing saved game, seed "${game.options.seed}"`)
    set(openGame(game))
  },

  quitToMenu: () => {
    const { game } = get()
    if (game) saveGame(game, 'quit to menu')
    set({
      game: null,
      speed: 0,
      selectedSystemId: null,
      selectedFleetId: null,
      fleetGroup: [],
      selectedPlanetId: null,
      focusRequest: null,
      notice: null,
      openReportId: null,
      endScreenOpen: false,
      researchOpen: false,
      diplomacyOpen: false,
      optionsOpen: false,
      bombTargetingOpen: false,
      randomEventId: null,
      proposalId: null,
      patrolPick: null,
    })
  },

  setSpeed: (speed) => set(speed === 0 ? { speed } : { speed, resumeSpeed: speed }),

  togglePause: () => {
    const { speed, resumeSpeed } = get()
    set({ speed: speed === 0 ? resumeSpeed : 0 })
  },

  advance: (ticks) => {
    const { game, settings, patrolPick } = get()
    // Time stands still while a 2D battle waits for the player.
    if (!game || ticks <= 0 || isWaiting(game)) return
    let next = stepMany(
      game,
      ticks,
      undefined,
      settings.simulatedFleetBattles ? null : game.playerId,
      settings.simulatedGroundBattles ? null : game.playerId,
    )
    // The player's new ships join the last fleet of theirs above the planet, and (an option)
    // fleets that meet merge. Ordinary merge orders, as if clicked.
    const merges = [
      ...newShipMerges(game, next, next.playerId),
      ...(settings.autoMergeFleets ? arrivalMerges(game, next, next.playerId) : []),
    ]
    const merged = new Map<FleetId, FleetId>()
    for (const merge of merges) {
      next = applyCommand(next, merge)
      if (merge.type === 'mergeFleets') merged.set(merge.otherFleetId, merge.fleetId)
    }
    // (An option) fleets at a besieged enemy colony with troops enough land them, as if clicked.
    if (settings.autoInvade) {
      for (const invasion of autoInvasions(next, next.playerId, !settings.simulatedGroundBattles)) next = applyCommand(next, invasion)
    }
    if (isAutosaveDue(game, next, settings.autosaveDays)) scheduleAutosave()
    const pause = shouldAutoPause(game, next, settings.autoPause)
    // Atomic Bomb research done: pick a target right away.
    const bombsArrived = next.empires[next.playerId].atomicBombs > game.empires[game.playerId].atomicBombs
    // (An option) a random event pauses the game and opens its dialog.
    const randomEvent = settings.autoPause.randomEvent ? newRandomEvent(game, next) : null
    // (An option) a rival's offer pauses the game and opens its dialog.
    const proposal = settings.autoPause.proposal ? next.proposals.find((p) => p.to === next.playerId && !game.proposals.some((q) => q.id === p.id)) : undefined
    // Selected fleets can disappear (colony ship used up, destroyed in battle).
    set({
      game: next,
      ...(pause || isWaiting(next) ? { speed: 0 } : {}),
      ...(bombsArrived ? { bombTargetingOpen: true, researchOpen: false } : {}),
      ...(randomEvent !== null ? { randomEventId: randomEvent } : {}),
      ...(proposal ? { proposalId: proposal.id } : {}),
      ...(gameJustEnded(game, next) ? endGame(next) : {}),
      ...refreshSelection(get(), next, merged),
      // So can the fleet a patrol is being picked for (or it is merged away).
      ...(patrolPick && !next.fleets[patrolPick.fleetId] ? { patrolPick: null } : {}),
    })
  },

  issue: (command) => get().issueAll([command]),

  issueAll: (commands) => {
    const { game } = get()
    if (!game) return false
    let next = game
    let refused: GameMessage | null = null
    const merged = new Map<FleetId, FleetId>()
    for (const command of commands) {
      const error = validateCommand(next, command)
      if (error) {
        gameLog('debug', `Rejected ${command.type}: ${describeMessage(error)}`, command)
        refused ??= error
        continue
      }
      next = applyCommand(next, command)
      if (command.type === 'mergeFleets') merged.set(command.otherFleetId, command.fleetId)
    }
    if (next === game) {
      if (refused) set({ notice: { message: refused, nonce: (get().notice?.nonce ?? 0) + 1 } })
      return refused === null
    }
    set({
      game: next,
      ...(gameJustEnded(game, next) ? endGame(next) : {}),
      ...refreshSelection(get(), next, merged),
    })
    return true
  },

  selectSystem: (id, keepFleet = false) => {
    const { game } = get()
    const keep = keepFleet && game && ownSelected(game, get()).length > 0
    set({ selectedSystemId: id, selectedPlanetId: null, ...(keep ? {} : selectionOf([])) })
  },

  selectFleet: (id) => set(selectionOf(id ? [id] : [])),

  toggleFleet: (id) => {
    const { game } = get()
    if (game?.fleets[id]?.owner !== game?.playerId || !game) return
    const ids = ownSelected(game, get()).map((f) => f.id)
    set(selectionOf(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]))
  },

  addFleets: (ids) => {
    const { game } = get()
    if (!game) return
    const own = ids.filter((id) => game.fleets[id]?.owner === game.playerId)
    if (own.length > 0) set(selectionOf([...ownSelected(game, get()).map((f) => f.id), ...own]))
  },

  sendFleets: (to) => {
    const { game, issueAll } = get()
    if (!game) return
    issueAll(ownSelected(game, get()).map((f) => ({ type: 'moveFleet', empireId: game.playerId, fleetId: f.id, to })))
  },

  openPlanet: (id) => set({ selectedPlanetId: id }),

  setHoveredSystem: (id) => {
    if (get().hoveredSystemId !== id) set({ hoveredSystemId: id })
  },

  sendSelectedFleet: () => {
    const { game, hoveredSystemId, selectedSystemId, issueAll } = get()
    const to = hoveredSystemId ?? selectedSystemId
    if (!game || !to) return
    // Those already there or on their way have nothing to do.
    const fleets = ownSelected(game, get()).filter((f) => (f.path.at(-1) ?? f.systemId) !== to)
    issueAll(fleets.map((f) => ({ type: 'moveFleet', empireId: game.playerId, fleetId: f.id, to })))
  },

  togglePlanet: () => {
    const { game, selectedPlanetId, selectedSystemId, selectedFleetId, revealMap } = get()
    if (selectedPlanetId) return set({ selectedPlanetId: null })
    const fleet = game && selectedFleetId ? game.fleets[selectedFleetId] : undefined
    const systemId = selectedSystemId ?? fleet?.systemId
    if (!game || !systemId) return
    // As in the system panel: an uncharted system's planet isn't known yet.
    if (!revealMap && knowledgeOf(game.empires[game.playerId], systemId) === 'unknown') return
    const planetId = game.systems[systemId].planetIds[0]
    if (planetId) set({ selectedPlanetId: planetId })
  },

  focusSystem: (id) => set({ focusRequest: { systemId: id, nonce: (get().focusRequest?.nonce ?? 0) + 1 } }),

  toggleRevealMap: () => set({ revealMap: !get().revealMap }),

  dismissNotice: () => set({ notice: null }),

  openReport: (id) => set({ openReportId: id }),

  // Opening or closing the log marks everything in it as seen.
  toggleEventLog: () => set({ eventLogOpen: !get().eventLogOpen, logSeenId: latestPlayerLogId(get().game) }),

  setEndScreenOpen: (open) => set({ endScreenOpen: open }),

  setResearchOpen: (open) => set({ researchOpen: open }),
  setDiplomacyOpen: (open) => set({ diplomacyOpen: open }),

  setFleetListOpen: (open) => set({ fleetListOpen: open }),
  setOptionsOpen: (open) => set({ optionsOpen: open }),
  setBombTargetingOpen: (open) => set({ bombTargetingOpen: open }),
  closeProposal: (resume) => {
    const { game, resumeSpeed } = get()
    const canRun = resume && game !== null && !game.outcome && !isWaiting(game)
    set({ proposalId: null, ...(canRun ? { speed: resumeSpeed } : {}) })
  },
  closeRandomEvent: (resume) => {
    const { game, resumeSpeed } = get()
    const canRun = resume && game !== null && !game.outcome && !isWaiting(game)
    set({ randomEventId: null, ...(canRun ? { speed: resumeSpeed } : {}) })
  },

  resolveBattle: (hulls, withdraw) => {
    const { game, issue } = get()
    const systemId = game?.pendingBattles[0]
    if (!game || !systemId) return
    if (!issue({ type: 'resolveBattle', empireId: game.playerId, systemId, hulls })) return
    if (!withdraw) return
    // Withdrawing: the surviving ships fall back to the nearest other colony of the player's.
    const after = get().game!
    const retreat = retreatTarget(after, systemId)
    if (!retreat) return
    for (const fleet of fleetsAt(after, systemId).filter((f) => f.owner === after.playerId)) {
      issue({ type: 'moveFleet', empireId: after.playerId, fleetId: fleet.id, to: retreat })
    }
  },

  resolveInvasion: (troopsLeft, defendersLeft) => {
    const { game, issue } = get()
    const pending = game?.pendingInvasions[0]
    if (!game || !pending) return
    issue({ type: 'resolveInvasion', empireId: game.playerId, planetId: pending.planetId, troopsLeft, defendersLeft })
  },

  startPatrolPick: (fleetId) =>
    set({ patrolPick: { fleetId, first: null }, ...selectionOf([fleetId]), selectedPlanetId: null, openReportId: null, researchOpen: false, diplomacyOpen: false }),

  pickPatrolSystem: (systemId) => {
    const { game, patrolPick, issue } = get()
    if (!game || !patrolPick) return
    if (patrolPick.first === null || patrolPick.first === systemId) return set({ patrolPick: { ...patrolPick, first: systemId } })
    if (issue({ type: 'setPatrol', empireId: game.playerId, fleetId: patrolPick.fleetId, systems: [patrolPick.first, systemId] })) set({ patrolPick: null })
  },

  cancelPatrolPick: () => set({ patrolPick: null }),

  updateSettings: (change) => {
    const settings = { ...get().settings, ...change }
    saveSettings(settings)
    set({ settings })
  },
}))
