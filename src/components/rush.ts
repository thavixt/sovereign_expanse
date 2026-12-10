// Rush buying from a build queue (see rushCost): the props CompactQueue needs for it.
import { validateCommand } from '../game/commands'
import { rushCost } from '../game/economy/economy'
import { creditPrice, paysInAlloys } from '../game/economy/money'
import type { GameState, Planet, RushQueue } from '../game/types'
import { useGameStore } from '../store/gameStore'

export function rushControl(game: GameState, planet: Planet, queue: RushQueue) {
  const command = { type: 'rush', empireId: game.playerId, planetId: planet.id, queue } as const
  const empire = game.empires[game.playerId]
  const credits = rushCost(planet.colony!, queue)
  const inAlloys = paysInAlloys(empire)
  return {
    cost: credits === null || !inAlloys ? credits : creditPrice(empire, credits).alloys,
    inAlloys,
    affordable: validateCommand(game, command) === null,
    onRush: () => void useGameStore.getState().issue(command),
  }
}
