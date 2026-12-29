// Follow the text that a new keyboard player actually sees. Poll ten
// times per second, then apply the sampled action after a reaction delay.
// No shared state changes except those made by the live 120 Hz integrator.
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
const server = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
try {
  const load = (name) => server.ssrLoadModule('/src/' + name + '.ts')
  const { STEP, neutral, count } = await load('sim/flight')
  const { firstFlight } = await load('sim/jump')
  const { missionTick } = await load('sim/mission')
  const { promptFor } = await load('coach')
  const { controls } = await load('controls')
  const { sequence } = await load('sim/campaign')
  const trials = +(process.env.TRIALS || 24)
  const rows = []
  for (const delay of [0.08, 0.16, 0.24, 0.32]) {
    for (let seed = 1; seed <= trials; seed++) {
      const s = firstFlight(), random = sequence(seed * 433)
      let next = 0, held = neutral, last, changes = 0
      const pending = [], stages = [], trace = []
      while (s.status === 'fall' && !s.lesson.pause && s.ticks < 210 / STEP) {
        if (s.ticks >= next) {
          const prompt = promptFor(s, 'keys')
          const instruction = prompt?.instruction || ''
          const key = /^(?:(?:Hold|Keep holding) )?(Shift|Space|W|A|S|D|↑|↓)(?: |$)/.exec(instruction)?.[1]
          const keys = new Set()
          const stage = s.lesson.skill
          if (key) {
            const aliases = { '↑': 'ArrowUp', '↓': 'ArrowDown', Shift: 'ShiftLeft', Space: 'Space' }
            keys.add(aliases[key] || 'Key' + key)
          }
          const command = controls(keys).read(s, STEP)
          if (stages.at(-1)?.stage !== stage) stages.push({ stage, at: s.ticks })
          const at = s.ticks + Math.round(Math.max(0, delay + (random() - 0.5) * 0.06) / STEP)
          pending.push({ command, at })
          if (last !== instruction) {
            if (process.env.TRACE && seed === 1)
              trace.push([s.ticks, stage, prompt?.title, instruction, +s.x.toFixed(1), +s.h.toFixed(1), +s.z.toFixed(1), +s.v.toFixed(1)])
            last = instruction
            changes++
          }
          next += 10 + Math.round(random() * 4)
        }
        while (pending[0]?.at <= s.ticks) held = pending.shift().command
        missionTick(s, held)
        s.events.length = 0
        if (s.mission) s.mission.cues.length = 0
      }
      rows.push({ delay, seed, seconds: +(s.ticks * STEP).toFixed(2), changes, status: s.lesson.pause === 'burn' ? 'save' : s.status,
        count: count(s), phase: s.lesson.skill, reason: s.mission?.reason ?? '', stages, trace })
    }
    const batch = rows.slice(-trials)
    const aggregate = {}
    for (const { status, phase, reason } of batch) {
      const label = status === 'save' ? 'landed' : phase + (reason && ' ' + reason)
      aggregate[label] = (aggregate[label] ?? 0) + 1
    }
    console.log(JSON.stringify({ delay, trials, aggregate }))
  }
  if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(rows, null, 2))
} finally {
  await server.close()
}
