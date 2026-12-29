// A repeatable human-input envelope, independent of the game's prompts.
// Sample at human intervals. Apply the last observation after an additional
// reaction delay. No state edits, teleporting, analog precision or time warp.
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'

const server = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
try {
  const load = (file) => server.ssrLoadModule('/src/sim/' + file + '.ts')
  const { firstFlight } = await load('jump')
  const { neutral, relative, STEP, count, launch, releaseStation } = await load('flight')
  const { missionTick } = await load('mission')
  const { sequence } = await load('campaign')
  const trials = Number(process.env.TRIALS ?? 64)
  const modes = ['hands off', 'steer away', 'late', 'deliberate', 'miss first']
  function fly(seed, mode, open) {
    const s = open ? launch(4000, { formation: 2 }, releaseStation(0)) : firstFlight()
    const random = sequence(seed * 3571)
    const slow = mode === 'late'
    const pending = []
    let next = 0, input = neutral, deflections = 0, missed = false, recovered = false
    let first
    while (s.status === 'fall' && !s.mission && s.ticks < 105 / STEP) {
      if (s.ticks >= next) {
        const pieces = s.parts.filter((p) => p.h > 0 && !p.locked)
        const p = pieces.sort((a, b) => relative(s, a).distance - relative(s, b).distance)[0]
        first ??= p
        const command = { ...neutral }
        if (p && mode !== 'hands off') {
          const r = relative(s, p)
          if (mode === 'steer away') command.x = -Math.sign(r.x || 1)
          else if (mode !== 'miss first' || missed) {
            const dx = r.x - (s.vx - p.vx) * 0.35
            const dz = r.z - (s.vz - p.vz) * 0.35
            const error = (slow ? 3 : 1.5) * (random() - 0.5)
            const threshold = 3.1 + error
            if (Math.hypot(dx, dz) > threshold) {
              if (Math.abs(dx) >= Math.abs(dz)) command.x = Math.sign(dx)
              else command.z = Math.sign(dz)
            }
            if (r.y > 36 && s.v - p.v < 14) command.pose = 1
            else if (r.y < -1 || (s.v - p.v > 15 && r.y < 21)) command.pose = -1
          }
        }
        const delay = Math.round((slow ? 0.26 : 0.115) / STEP + random() * 10)
        pending.push({ tick: s.ticks + delay, command })
        next += Math.round((slow ? 0.34 : 0.18) / STEP + random() * 11)
      }
      if (pending.length && pending[0].tick <= s.ticks) input = pending.shift().command
      missionTick(s, input)
      if (!first.locked && first.h - s.h > 4) missed = true
      if (missed && first.locked) recovered = true
      for (const e of s.events) if (e.kind === 'bounce') deflections++
      s.events.length = 0
    }
    return { seed, pieces: count(s), seconds: +(s.ticks * STEP).toFixed(2), deflections, missed, recovered }
  }
  const results = []
  for (const open of [false, true]) {
    for (const mode of modes) {
      const start = performance.now()
      const runs = Array.from({ length: trials }, (_, n) => fly(n + 1, mode, open))
      const mean = (f) => +(runs.reduce((n, r) => n + f(r), 0) / runs.length).toFixed(3)
      const summary = {
        route: open ? 'standard' : 'first', mode, trials, assembled: runs.filter((a) => a.pieces === 7).length,
        pieces: mean((r) => r.pieces), missRate: mean((r) => (7 - r.pieces) / 7),
        missedFirst: runs.filter((r) => r.missed).length, recovered: runs.filter((r) => r.recovered).length,
        seconds: mean((r) => r.seconds), elapsedMs: Math.round(performance.now() - start),
      }
      console.log(JSON.stringify(summary))
      results.push({ ...summary, runs })
    }
  }
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(results, null, 2))
} finally {
  await server.close()
}
