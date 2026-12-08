// Rush buying from a build queue (see rushCost): the props CompactQueue needs for it.
import { validateCommand } from '../game/commands'
import { rushCost } from '../game/economy/economy'
import type { GameState, Planet, RushQueue } from '../game/types'
import { useGameStore } from '../store/gameStore'

export function rushControl(game: GameState, planet: Planet, queue: RushQueue) {
  const command = { type: 'rush', empireId: game.playerId, planetId: planet.id, queue } as const
  return {
    cost: rushCost(planet.colony!, queue),
    affordable: validateCommand(game, command) === null,
    onRush: () => void useGameStore.getState().issue(command),
  }
}
