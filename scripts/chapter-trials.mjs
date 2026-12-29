// Begin each exercise at a checkpoint reached through live input. The
// operator uses only the prompt from that point on. No retries or key
// changes are made in response to test results.
import { writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const server = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
try {
  const load = (name) => server.ssrLoadModule('/src/sim/' + name + '.ts')
  const { firstFlight } = await load('jump')
  const { missionTick } = await load('mission')
  const { neutral, STEP } = await load('flight')
  const { student } = await load('__tests__/pilot')
  const { follow } = await load('__tests__/reader')
  const runs = Number(process.env.TRIALS ?? 24)
  assert(Number.isSafeInteger(runs) && runs > 0)
  const results = [], summary = []
  const sections = [
    ['range', 'aim', 'thrust', 50],
    ['pier', 'reverse', 'bridge', 120],
    ['guns', 'evade', 'net', 65],
    ['net', 'net', 'hook', 55],
    ['rescue', 'hook', 'bridge', 45],
    ['home', 'turn', 'land', 120],
    ['touchdown', 'turn', 'takeJoint', 150],
    ['boost', 'approachPost', 'save', 12],
  ]
  for (const route of ['recording','radar']) {
    const states = new Map()
    const s = firstFlight()
    let i = neutral
    while (s.status === 'fall' && s.ticks < 450 / STEP) {
      const skill = s.lesson.skill
      if (!states.has(skill)) states.set(skill, structuredClone(s))
      if (s.ticks % 6 === 0) i = student(s, route)
      missionTick(s,i)
      s.events.length = 0
      if (s.mission) s.mission.cues.length = 0
    }
    assert.equal(s.status,'save')
    assert.equal(s.chapter.choice,route)
    for (const [name, from, until, seconds] of sections) {
      // The routes share the same flight up to the bridge.
      if (route === 'radar' && from !== 'turn') continue
      for (const delay of [0.08,0.16,0.24,0.32]) {
        const rows = []
        for (let seed = 1; seed <= runs; seed++) {
          const state = states.get(from)
          const row = follow(state,until,seconds,delay,seed,seed === 1)
          if (!row.success && !row.steps.length)
            row.steps = follow(state,until,seconds,delay,seed,true).steps
          rows.push(row)
        }
        const wins = rows.filter(t=>t.success)
        results.push({route,name,delay,rows})
        const result = {route, name, delay, runs, passed: wins.length,
          meanSeconds: wins.length ? +(wins.reduce((sum,t)=>sum+t.elapsed,0)/wins.length).toFixed(2) : null}
        summary.push(result)
        console.log(JSON.stringify(result))
      }
    }
  }
  if (process.argv[2]) await writeFile(process.argv[2],JSON.stringify({summary,results},null,2))
} finally {
  await server.close()
}
