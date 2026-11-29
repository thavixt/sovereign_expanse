import GameScreen from './components/GameScreen'
import StartScreen from './components/StartScreen'
import { useGameStore } from './store/gameStore'

export default function App() {
  const inGame = useGameStore((s) => s.game !== null)
  return inGame ? <GameScreen /> : <StartScreen />
}
