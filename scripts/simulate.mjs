// Plays batches of AI-vs-AI games and prints what happened, for balancing. Run with
// `npm run simulate`, options after `--`:
//   --games 8        how many games (they cycle through the setups in SETUPS)
//   --days 1500      length of a game
//   --seed sim       seed prefix: the same prefix and code always play the same games
//   --ref <commit>   play the rules of a git commit instead of the working tree
//   --json <file>    also write the full results to a file
//   --no-events, --no-diplomacy, --no-megaprojects
// Games run in parallel, one worker thread each.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const SETUPS = [
  { galaxySize: 'tiny', rivals: 1, difficulty: 'normal' },
  { galaxySize: 'small', rivals: 1, difficulty: 'easy' },
  { galaxySize: 'small', rivals: 2, difficulty: 'normal' },
  { galaxySize: 'small', rivals: 3, difficulty: 'hard' },
  { galaxySize: 'medium', rivals: 1, difficulty: 'hard' },
  { galaxySize: 'medium', rivals: 2, difficulty: 'normal' },
  { galaxySize: 'medium', rivals: 3, difficulty: 'easy' },
  { galaxySize: 'medium', rivals: 3, difficulty: 'hard' },
]

if (isMainThread) await main()
else parentPort.postMessage(await playGame(workerData))

async function main() {
  const { values } = parseArgs({
    options: {
      games: { type: 'string', default: '8' },
      days: { type: 'string', default: '1500' },
      seed: { type: 'string', default: 'sim' },
      ref: { type: 'string' },
      json: { type: 'string' },
      'no-events': { type: 'boolean', default: false },
      'no-diplomacy': { type: 'boolean', default: false },
      'no-megaprojects': { type: 'boolean', default: false },
    },
  })
  // E.g. from an unset shell variable.
  if (values.ref === '') throw new Error('--ref needs a commit.')
  const games = positiveInt('games', values.games)
  const days = positiveInt('days', values.days)
  if (values.json !== undefined && !existsSync(dirname(resolve(values.json)))) {
    throw new Error(`--json: the folder of "${values.json}" doesn't exist.`)
  }
  const code = await bundleGame(values.ref)
  // Workers import it from a file: from a data: URL, every line of a stack trace would hold the whole bundle.
  const bundleDir = mkdtempSync(join(tmpdir(), 'sovereign-simulate-'))
  process.on('exit', () => rmSync(bundleDir, { recursive: true, force: true }))
  const bundle = join(bundleDir, 'game.mjs')
  writeFileSync(bundle, code)

  const jobs = Array.from({ length: games }, (_, i) => ({
    bundle,
    days,
    options: {
      ...SETUPS[i % SETUPS.length],
      seed: `${values.seed}-${i}`,
      empireName: 'Simulated',
      empireColor: 0x38bdf8,
      randomEvents: !values['no-events'],
      diplomacy: !values['no-diplomacy'],
      megaprojects: !values['no-megaprojects'],
    },
  }))
  const results = new Array(games)
  const failures = []
  let next = 0
  const runWorker = async () => {
    while (next < games) {
      const i = next++
      try {
        results[i] = await playInWorker(jobs[i])
        console.error(`game ${i + 1}/${games} done`)
      } catch (error) {
        failures.push({ options: jobs[i].options, error: error.stack })
        process.exitCode = 1
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(games, Math.max(1, availableParallelism() - 1)) }, runWorker))

  const finished = results.filter(Boolean)
  if (finished.length > 0) printResults(finished, values.ref ?? 'working tree', days)
  if (values.json) writeFileSync(values.json, JSON.stringify({ ref: values.ref ?? null, days, results: finished, failures }, null, 2))
  for (const { options, error } of failures) console.error(`\nGame failed: ${JSON.stringify(options)}\n${error}`)
}

function positiveInt(name, text) {
  const n = Number(text)
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a positive whole number, not "${text}".`)
  return n
}

/** The game's rules (src/game) of the working tree or of a commit, as one JavaScript module. */
async function bundleGame(ref) {
  const { build } = await import('vite')
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const temp = ref ? mkdtempSync(join(tmpdir(), 'sovereign-simulate-')) : null
  try {
    if (temp) {
      execFileSync('git', ['archive', '--format=tar', '-o', join(temp, 'src.tar'), ref, 'src/game'], { cwd: root })
      execFileSync('tar', ['-xf', 'src.tar'], { cwd: temp })
    }
    // Commits from before src/game had folders keep these files at its top.
    const source = (...paths) => {
      const files = paths.map((path) => join(temp ?? root, 'src/game', path))
      const found = files.find((file) => existsSync(file))
      if (!found) throw new Error(`Can't simulate ${ref ?? 'the working tree'}: it has no src/game/${paths[0]}.`)
      return found.replaceAll('\\', '/')
    }
    const files = {
      setup: source('galaxy/setup.ts', 'setup.ts'),
      step: source('step.ts'),
      economy: source('economy/economy.ts', 'economy.ts'),
      victory: source('victory.ts'),
      ships: source('data/ships.ts'),
      time: source('data/time.ts'),
    }
    const entry = 'simulate-entry.js'
    const result = await build({
      root,
      configFile: false,
      logLevel: 'warn',
      plugins: [
        {
          name: 'simulate-entry',
          enforce: 'pre',
          resolveId: (id) => (id.endsWith(entry) ? `\0${entry}` : null),
          load: (id) =>
            id === `\0${entry}`
              ? `export { createGame } from '${files.setup}'
                 export { step } from '${files.step}'
                 export { empireReport } from '${files.economy}'
                 export { empireSummary } from '${files.victory}'
                 export { SHIPS } from '${files.ships}'
                 export { TICKS_PER_DAY } from '${files.time}'`
              : null,
        },
      ],
      build: { write: false, minify: false, lib: { entry, formats: ['es'], fileName: 'game' } },
    })
    const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output)
    const chunk = outputs.find((o) => o.type === 'chunk')
    if (!chunk) throw new Error('The game bundle produced no code.')
    return chunk.code
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true })
  }
}

function playInWorker(job) {
  return new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: job })
    worker.once('message', done)
    worker.once('error', fail)
    worker.once('exit', (code) => code !== 0 && fail(new Error(`A game's worker stopped with code ${code}.`)))
  })
}

/** Plays one game with every empire computer-controlled. */
async function playGame({ bundle, options, days }) {
  const game = await import(pathToFileURL(bundle))
  let s = game.createGame(options)
  // The computer plays the player's empire too, so it gets the difficulty's production like the rest.
  const seat = s.empires[s.playerId]
  s = { ...s, empires: { ...s.empires, [seat.id]: { ...seat, isPlayer: false } } }
  const counts = { battles: 0, pirateBattles: 0, captures: 0, surrenders: 0, secessions: 0, wars: 0, treaties: 0, trades: 0, raids: 0, brokeDays: 0, thefts: 0, sabotages: 0, incitements: 0, failedMissions: 0, spiesCaught: 0 }
  // Log entries written once, for one empire, whenever the thing happens.
  const LOGGED = {
    'log.colonyCaptured': 'captures',
    'log.colonySurrendered': 'surrenders',
    'log.colonySeceded': 'secessions',
    'log.event.pirateRaid': 'raids',
    'log.mission.stealResearch': 'thefts',
    'log.mission.sabotageBuilding': 'sabotages',
    'log.mission.sabotageShip': 'sabotages',
    'log.mission.inciteUnrest': 'incitements',
    'log.mission.failed': 'failedMissions',
    'log.spiesCaught': 'spiesCaught',
  }
  let firstCapture = null
  // Credits spent on spies and missions, as a share of all credits earned.
  // Megaprojects: the sites seen (by planet and start) and those ever besieged, and who finished the first one.
  const sites = new Set()
  const besieged = new Set()
  let firstFinisher = null
  let firstFinish = null
  let finished = 0
  let taken = 0
  let earned = 0
  let spent = 0
  // Planets shooting at passing scouts are no battle: two sides need guns.
  const isArmed = (side) => side.planetIds.length > 0 || Object.keys(side.ships).some((type) => game.SHIPS[type].attack > 0)
  const countBattle = ({ sides }) => {
    if (sides.some((side) => s.empires[side.empireId].pirate)) counts.pirateBattles++
    else if (sides.filter(isArmed).length >= 2) counts.battles++
  }

  for (let day = 1; day <= days && !s.outcome; day++) {
    const before = s
    for (let t = 0; t < game.TICKS_PER_DAY && !s.outcome; t++) s = keepPlaying(game.step(s, () => true))
    // The log and the reports keep only the latest entries, so they are counted every day. Ids only rise.
    for (const entry of s.log) {
      const count = LOGGED[entry.message.key]
      if (entry.id < before.nextId || !count) continue
      if (entry.message.key.startsWith('log.mission.')) spent += entry.message.params.cost
      counts[count]++
      if (count === 'captures') firstCapture ??= day
    }
    // Days broke, over all empires: one struggling empire goes broke and recovers again and again.
    counts.brokeDays += living(s).filter((id) => s.empires[id].bankrupt).length
    for (const m of s.megaprojects ?? []) {
      const key = `${m.planetId}|${m.startedAt}`
      sites.add(key)
      const { colony } = s.planets[m.planetId]
      const old = before.megaprojects.find((b) => b.planetId === m.planetId && b.startedAt === m.startedAt)
      const oldOwner = old && before.planets[m.planetId].colony?.owner
      if (oldOwner && colony.owner !== oldOwner) taken++
      if (s.battles[s.planets[m.planetId].systemId] || colony.defense <= 0) besieged.add(key)
      if (m.finishedAt !== null && (old?.finishedAt ?? null) === null) {
        finished++
        firstFinisher ??= colony.owner
        firstFinish ??= day
      }
    }
    for (const id of living(s)) {
      const report = game.empireReport(s, id)
      earned += report.tax + report.production.credits + (report.trade ?? 0)
      // Older rules have no espionage.
      spent += report.espionage ?? 0
    }
    s.battleReports.filter((r) => r.id >= before.nextId).forEach(countBattle)
    for (const [pair, now] of Object.entries(s.relations ?? {})) {
      const was = before.relations[pair]
      if (now.status === 'war' && was?.status !== 'war') counts.wars++
      if (now.status === 'peace' && was?.status === 'war') counts.treaties++
      if (now.trade && !was?.trade) counts.trades++
    }
  }

  // Battles still being fought have no report yet.
  ;[...Object.values(s.battles), ...(s.laneBattles ?? [])].forEach(countBattle)

  return {
    options,
    endDay: Math.floor(s.tick / game.TICKS_PER_DAY),
    decided: s.outcome !== null,
    winner: s.outcome ? (living(s)[0] ?? null) : null,
    firstCapture,
    ...counts,
    projectsStarted: sites.size,
    projectsFinished: finished,
    projectsTaken: taken,
    projectsAttacked: besieged.size,
    firstFinisher,
    firstFinish,
    espionagePercent: earned > 0 ? (spent * 100) / earned : 0,
    empires: s.empireOrder.map((id) => {
      const { credits, alloys, techs, eliminatedAt, temperament } = s.empires[id]
      const eliminatedDay = eliminatedAt === null ? null : Math.floor(eliminatedAt / game.TICKS_PER_DAY)
      // The day's change, after costs (the game's own dailyIncome is before them).
      const netCredits = game.empireReport(s, id).credits
      return { id, temperament, credits, alloys, netCredits, techs: techs.length, eliminatedDay, ...game.empireSummary(s, id) }
    }),
  }
}

function living(s) {
  return s.empireOrder.filter((id) => s.empires[id].eliminatedAt === null)
}

/** The game ends when the player's empire is out. With several rivals left, one of them takes its seat and the game goes on. */
function keepPlaying(s) {
  const left = living(s)
  return s.outcome && left.length > 1 ? { ...s, playerId: left[0], outcome: null } : s
}

function printResults(results, source, days) {
  const alive = (r) => r.empires.filter((e) => e.eliminatedDay === null)
  const COUNTS = ['battles', 'pirateBattles', 'captures', 'surrenders', 'secessions', 'wars', 'treaties', 'trades', 'raids', 'brokeDays', 'thefts', 'sabotages', 'incitements', 'failedMissions', 'spiesCaught']
  console.log(`${results.length} AI-vs-AI games of up to ${days} days, rules from: ${source}\n`)
  const games = results.map((r) => {
    const { seed, galaxySize, rivals, difficulty } = r.options
    return [
      seed,
      `${galaxySize}, ${rivals} ${rivals === 1 ? 'rival' : 'rivals'}, ${difficulty}`,
      r.endDay,
      r.decided ? (r.winner ?? 'nobody') : '-',
      `${alive(r).length}/${r.empires.length}`,
      r.firstCapture ?? '-',
      ...COUNTS.map((c) => r[c]),
    ]
  })
  printTable(['Game', 'Setup', 'End day', 'Winner', 'Alive', '1st capture', ...COUNTS], games, ['Game', 'Setup', 'Winner'])

  // Games differ in length once one is decided early, so counts are compared per 100 days,
  // and treasuries and the like only between games that ran to the end.
  printStats('Per 100 days', COUNTS.map((c) => [c, results.map((r) => (r[c] * 100) / r.endDay)]))
  printStats('Per game', [
    ['espionage, % of earnings', results.map((r) => r.espionagePercent)],
    ['megaprojects started', results.map((r) => r.projectsStarted)],
    ['megaprojects finished', results.map((r) => r.projectsFinished)],
    ['megaprojects attacked', results.map((r) => r.projectsAttacked)],
    ['megaprojects changing hands', results.map((r) => r.projectsTaken)],
  ])
  const firsts = results.filter((r) => r.firstFinish !== null)
  if (firsts.length > 0) printStats('When one was finished', [['day of the first', firsts.map((r) => r.firstFinish)]])
  const survivors = results.filter((r) => !r.decided).flatMap(alive)
  if (survivors.length > 0) {
    const KEYS = ['credits', 'netCredits', 'alloys', 'colonies', 'population', 'ships', 'shipsBuilt', 'techs']
    printStats('Per surviving empire, at the end of undecided games', KEYS.map((k) => [k, survivors.map((e) => e[k])]))
  }
  const decided = results.filter((r) => r.decided).length
  console.log(`
Decided (one empire left): ${decided}/${results.length}.`)
  const won = firsts.filter((r) => r.decided)
  if (won.length > 0) console.log(`Won by the first to finish a megaproject: ${won.filter((r) => r.winner === r.firstFinisher).length}/${won.length}.`)
}

/** A table of the spread of each named list of values. */
function printStats(title, lists) {
  const rows = lists.map(([name, values]) => {
    const v = [...values].sort((a, b) => a - b)
    const mid = v.length / 2
    const median = v.length % 2 ? v[Math.floor(mid)] : (v[mid - 1] + v[mid]) / 2
    const mean = v.reduce((a, b) => a + b, 0) / v.length
    // Always two decimals, so the decimal points line up.
    return [name, ...[v[0], median, mean, v.at(-1)].map((x) => x.toFixed(2))]
  })
  console.log()
  printTable([title, 'min', 'median', 'mean', 'max'], rows, [title])
}

/** A Markdown table padded to line up as plain text too. Columns are right-aligned, except those in `left`. */
function printTable(header, rows, left) {
  const isLeft = header.map((name) => left.includes(name))
  const widths = header.map((name, i) => Math.max(3, ...[name, ...rows.map((row) => row[i])].map((cell) => String(cell).length)))
  const line = (cells) => `| ${cells.map((cell, i) => (isLeft[i] ? String(cell).padEnd(widths[i]) : String(cell).padStart(widths[i]))).join(' | ')} |`
  console.log(line(header))
  console.log(line(widths.map((w, i) => (isLeft[i] ? '-'.repeat(w) : `${'-'.repeat(w - 1)}:`))))
  for (const row of rows) console.log(line(row))
}
