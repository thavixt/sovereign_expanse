import { it } from 'vitest'
import { TICKS_PER_DAY } from '../data/time'
import { contextFor } from '../ai/context'
import { transportsNeeded, warshipCount } from '../ai/economy'
import { colonyStrength, fleetsStrength } from '../ai/strength'
import { createGame } from '../setup'
import { stepMany } from '../step'
import { coloniesOf } from '../state'
import type { GameState } from '../types'

function diag(s: GameState, id: string): string {
  const ctx = contextFor(s, id as never)
  const mem = ctx.memory
  const t = mem.target ? mem.colonies[mem.target] : null
  const fleets = ctx.fleets.military.map((f) => `${f.systemId}${f.path.length ? '→' + f.path.at(-1) : ''}:${f.ships.map((sh) => sh.type[0]).join('')}`).join(' ')
  const counts = Object.values(s.fleets).filter((f) => f.owner === id).flatMap((f) => f.ships).reduce<Record<string, number>>((m, sh) => ({ ...m, [sh.type]: (m[sh.type] ?? 0) + 1 }), {})
  const queues = ctx.colonies.map((p) => p.colony!.shipQueue.map((o) => o.ship[0]).join('')).filter(Boolean).join('|')
  return `${id}: cr ${Math.round(s.empires[id].credits)} al ${Math.round(s.empires[id].alloys)} inc ${''} target ${t ? `${t.systemId} pop ${t.population.toFixed(0)} def ${t.defense.toFixed(0)} est ${colonyStrength(t.defense).toFixed(0)}` : '-'} capital ${ctx.capital} need ${transportsNeeded(ctx)} have ${JSON.stringify(counts)} queues ${queues} | fleets ${fleets} str ${fleetsStrength(s, ctx.fleets.military).toFixed(0)}`
}

it('ai vs ai stats', () => {
  const out: string[] = []
  let s = createGame({ seed: 'bot-1', galaxySize: 'small', rivals: 1, difficulty: 'normal', empireName: 'P', empireColor: 0x38bdf8 })
  for (let day = 100; day <= 1000; day += 100) {
    s = stepMany(s, 100 * TICKS_PER_DAY, () => true)
    out.push(`day ${day}: ${s.empireOrder.map((id) => `${id} col ${coloniesOf(s, id).length} war ${warshipCount(s, id)}`).join(', ')}`)
    out.push('  ' + diag(s, 'e1'))
  }
  throw new Error('STATS\n' + out.join('\n'))
}, 600_000)
