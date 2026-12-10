import { useEffect } from 'react'
import { startGameLoop } from '../loop'
import { saveWhenLeaving } from '../persistence'
import { keepScreenOn } from '../wakeLock'
import type { GameSpeed } from '../game/types'
import { useGameStore } from '../store/gameStore'
import BattleReportView from './BattleReportView'
import EndScreen from './EndScreen'
import DiplomacyPanel from './DiplomacyPanel'
import ResearchPanel from './research/ResearchPanel'
import EventLog from './EventLog'
import FleetGroupPanel from './FleetGroupPanel'
import FleetList from './FleetList'
import FleetPanel from './FleetPanel'
import GalaxyCanvas from './GalaxyCanvas'
import MegaprojectList from './MegaprojectList'
import Notice from './Notice'
import OptionsDialog from './OptionsDialog'
import GroundBattleView from './battle/GroundBattleView'
import { isWaiting } from '../game/step'
import AtomicBombDialog from './AtomicBombDialog'
import RandomEventDialog from './RandomEventDialog'
import ProposalDialog from './ProposalDialog'
import TacticalBattleView from './battle/TacticalBattleView'
import PatrolPickBanner from './PatrolPickBanner'
import PlanetView from './PlanetView'
import SystemPanel from './SystemPanel'
import TopBar from './TopBar'
import FpsCounter from './FpsCounter'
import { debugEnabled } from '../debug'

/** Read once: the FPS counter shows in debug mode. */
const SHOW_FPS = debugEnabled()

const isTyping = (e: KeyboardEvent) =>
  e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement

/** Number keys (top row or numpad) that set the game speed. */
const SPEED_KEYS: Record<string, GameSpeed> = { '0': 0, '1': 1, '2': 2, '3': 4 }

/** The main screen: the galaxy map with the HTML panels over it. */
export default function GameScreen() {
  const selectedSystemId = useGameStore((s) => s.selectedSystemId)
  const selectedPlanetId = useGameStore((s) => s.selectedPlanetId)
  const selectedFleetId = useGameStore((s) => s.selectedFleetId)
  const groupSelected = useGameStore((s) => s.fleetGroup.length > 0)
  const openReportId = useGameStore((s) => s.openReportId)
  const endScreenOpen = useGameStore((s) => s.endScreenOpen)
  const researchOpen = useGameStore((s) => s.researchOpen)
  const diplomacyOpen = useGameStore((s) => s.diplomacyOpen)
  const optionsOpen = useGameStore((s) => s.optionsOpen)
  const bombTargetingOpen = useGameStore((s) => s.bombTargetingOpen)
  const randomEventId = useGameStore((s) => s.randomEventId)
  const proposalId = useGameStore((s) => s.proposalId)
  const patrolPicking = useGameStore((s) => s.patrolPick !== null)
  const fleetListOpen = useGameStore((s) => s.fleetListOpen)
  const pendingBattle = useGameStore((s) => s.game?.pendingBattles[0] ?? null)
  const pendingInvasion = useGameStore((s) => s.game?.pendingInvasions[0] ?? null)

  useEffect(() => startGameLoop(), [])
  // Tablets and phones: the screen stays on while a game is shown.
  useEffect(() => keepScreenOn(), [])
  useEffect(
    () =>
      saveWhenLeaving(
        () => useGameStore.getState().game,
        () => useGameStore.getState().settings.saveOnFocusLoss,
      ),
    [],
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Leave browser and system shortcuts (Ctrl+R, Cmd+1, …) alone.
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return
      const store = useGameStore.getState()
      // The end screen and a 2D battle (which has its own keys) take over the keyboard.
      if (store.endScreenOpen || (store.game && isWaiting(store.game))) return
      const gameOver = Boolean(store.game?.outcome)
      if (e.code === 'Space') {
        // Pause, or resume at the last speed used.
        e.preventDefault()
        // With a random event shown, Space closes it and resumes.
        if (store.randomEventId !== null) store.closeRandomEvent(true)
        else if (store.proposalId !== null) store.closeProposal(true)
        else if (!gameOver) store.togglePause()
      } else if (e.key in SPEED_KEYS) {
        if (!gameOver) store.setSpeed(SPEED_KEYS[e.key])
      } else if (e.key === 'r' || e.key === 'R') {
        store.setResearchOpen(!store.researchOpen)
      } else if ((e.key === 't' || e.key === 'T') && store.game?.options.diplomacy) {
        store.setDiplomacyOpen(!store.diplomacyOpen)
      } else if (e.key === 'f' || e.key === 'F') {
        store.sendSelectedFleet()
      } else if (e.key === 'p' || e.key === 'P') {
        store.togglePlanet()
      } else if (e.key === 'l' || e.key === 'L') {
        store.setFleetListOpen(!store.fleetListOpen)
      } else if (e.key === 'e' || e.key === 'E') {
        store.toggleEventLog()
      } else if (e.key === 'Escape') {
        if (store.randomEventId !== null) store.closeRandomEvent(false)
        else if (store.proposalId !== null) store.closeProposal(false)
        else if (store.patrolPick) store.cancelPatrolPick()
        else if (store.optionsOpen) store.setOptionsOpen(false)
        else if (store.bombTargetingOpen) store.setBombTargetingOpen(false)
        else if (store.researchOpen) store.setResearchOpen(false)
        else if (store.diplomacyOpen) store.setDiplomacyOpen(false)
        else if (store.openReportId !== null) store.openReport(null)
        else if (store.selectedPlanetId) store.openPlanet(null)
        else if (store.selectedFleetId) store.selectFleet(null)
        else if (store.fleetListOpen && !store.selectedSystemId) store.setFleetListOpen(false)
        else store.selectSystem(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-950 select-none">
      <GalaxyCanvas />
      <div className="pointer-events-none absolute inset-0 flex flex-col pad-safe-0">
        <TopBar />
        {/* Side panels top right, the event log bottom left. On narrow screens the panels stop
            above the collapsed log button, so they never cover it. */}
        <div className="relative min-h-0 flex-1">
          {patrolPicking && (
            <div className="absolute top-3 left-1/2 z-10 -translate-x-1/2 sm:top-4">
              <PatrolPickBanner />
            </div>
          )}
          <div className="absolute top-3 right-3 bottom-16 flex flex-col items-end gap-3 overflow-y-auto sm:top-4 sm:right-4 sm:bottom-4">
            {groupSelected ? <FleetGroupPanel /> : selectedFleetId && <FleetPanel key={selectedFleetId} fleetId={selectedFleetId} />}
            {selectedSystemId && <SystemPanel key={selectedSystemId} systemId={selectedSystemId} />}
          </div>
          {/* Left: the fleet list at the top, the event log at the bottom; the list shrinks to leave the log room. */}
          <div className="absolute top-3 bottom-3 left-3 flex flex-col items-start gap-3 sm:top-4 sm:bottom-4 sm:left-4">
            <MegaprojectList />
            {fleetListOpen && <FleetList />}
            <div className="mt-auto shrink-0">
              <EventLog />
            </div>
          </div>
        </div>
      </div>
      {selectedPlanetId && <PlanetView key={selectedPlanetId} planetId={selectedPlanetId} />}
      {openReportId !== null && <BattleReportView key={openReportId} reportId={openReportId} />}
      {researchOpen && <ResearchPanel />}
      {diplomacyOpen && <DiplomacyPanel />}
      {optionsOpen && <OptionsDialog />}
      {bombTargetingOpen && <AtomicBombDialog />}
      {randomEventId !== null && <RandomEventDialog key={randomEventId} entryId={randomEventId} />}
      {randomEventId === null && proposalId !== null && <ProposalDialog key={proposalId} proposalId={proposalId} />}
      {pendingBattle && <TacticalBattleView key={pendingBattle} systemId={pendingBattle} />}
      {!pendingBattle && pendingInvasion && (
        <GroundBattleView key={`${pendingInvasion.fleetId}-${pendingInvasion.planetId}`} invasion={pendingInvasion} />
      )}
      <Notice />
      {SHOW_FPS && <FpsCounter />}
      {endScreenOpen && <EndScreen />}
    </div>
  )
}
