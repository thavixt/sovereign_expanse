/** The keys of `T` whose values are strings. */
type StringKeys<T> = { [K in keyof T]: T[K] extends string ? K : never }[keyof T]

/**
 * A sorted copy of `items` (the array itself is left unchanged), ordered by the string at
 * `key`, alphabetically in the user's language ("Ä" next to "A", "item 2" before "item 10").
 * Items with equal values keep their order.
 *
 * For the UI only: the order can differ between browsers and languages, so the simulation
 * (src/game/) must not use it.
 */
export function sortByKey<T, K extends StringKeys<T>>(items: readonly T[], key: K, direction: 'asc' | 'desc' = 'asc'): T[] {
  const sign = direction === 'asc' ? 1 : -1
  return [...items].sort((a, b) => sign * (a[key] as string).localeCompare(b[key] as string, undefined, { numeric: true }))
}
