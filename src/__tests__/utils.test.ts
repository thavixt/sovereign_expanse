import { describe, expect, it } from 'vitest'
import { sortByKey } from '../utils'

describe('sortByKey', () => {
  const items = [
    { name: 'Velorax 10', id: 'c' },
    { name: 'arcturus', id: 'a' },
    { name: 'Velorax 2', id: 'b' },
    { name: 'Borealis', id: 'd' },
  ]

  it('sorts a copy by the key’s string, ignoring case, with numbers in number order', () => {
    const sorted = sortByKey(items, 'name')
    expect(sorted.map((i) => i.name)).toEqual(['arcturus', 'Borealis', 'Velorax 2', 'Velorax 10'])
    expect(items[0].name).toBe('Velorax 10') // left unchanged
    expect(sortByKey(items, 'name', 'desc').map((i) => i.name)).toEqual(['Velorax 10', 'Velorax 2', 'Borealis', 'arcturus'])
  })

  it('keeps the order of equal values', () => {
    const same = [{ k: 'x', n: 1 }, { k: 'x', n: 2 }, { k: 'a', n: 3 }]
    expect(sortByKey(same, 'k').map((i) => i.n)).toEqual([3, 1, 2])
  })
})
