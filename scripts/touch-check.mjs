import assert from 'node:assert/strict'
import { join } from 'node:path'
import { measure } from './layout-check.mjs'

// Fly the same route as the keyboard check through the rendered touch
// controls. Only send a new contact when the combination of buttons changes.
export async function touchPilot(page) {
  const cdp = await page.context().newCDPSession(page)
  await page.evaluate(() => {
    window.burnContact = undefined
    function contact(e) {
      if (e.pointerType !== 'touch' || e.target.dataset.command !== 'Burn') return
      window.burnContact = window.__hardDeckDebug.flight().ticks
      window.removeEventListener('pointerdown', contact, true)
    }
    window.addEventListener('pointerdown', contact, true)
  })
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const { width, height } = page.viewportSize()
  const stick = { x: width * 0.3, y: height * 0.42, id: 1 }
  const buttons = { k: 'Pulse', p: 'Pods', g: 'Catch', v: 'Guard', Shift: 'Boost', f: 'Beam', Space: 'Burn' }
  let mode, positions, chord, direction
  const release = async () => {
    if (chord) await send('touchEnd', [])
    chord = direction = ''
  }
  return {
    async steer(phase, keys) {
      if (phase !== mode) {
        await release()
        mode = phase
        if (!mode) return
        const name = phase === 'assembly' ? 'fall' : phase
        const panel = page.locator('#touch-flight[data-phase="' + name + '"]')
        await panel.waitFor({ state: 'visible', timeout: 2000 })
        positions = await panel.locator('[data-command]').evaluateAll((elements) =>
          Object.fromEntries(elements.map((el, i) => {
            const r = el.getBoundingClientRect()
            return [el.dataset.command, { x: r.x + r.width / 2, y: r.y + r.height / 2, id: i + 2 }]
          })),
        )
      }
      if (!mode) return
      const fall = mode === 'assembly'
      const axis = (a, b) => Number(keys.includes(a)) - Number(keys.includes(b))
      const x = axis('d', 'a')
      const y = fall ? axis('ArrowDown', 'ArrowUp') : axis('s', 'w')
      const drag = !!(x || y)
      const names = keys.map((k) => (fall && k === 'w' ? 'Dive' : fall && k === 's' ? 'Flare' : buttons[k]))
        .filter(Boolean)
      // Pulse and Pods engage tracking automatically on the touch visor.
      const next = (drag ? 'stick ' : '') + names.join(' ')
      const move = [x, y].join(',')
      if (chord === next && (!drag || direction === move)) return
      const points = names.map((name) => {
        assert.ok(positions[name], 'missing ' + name + ' on the ' + mode + ' visor')
        return positions[name]
      })
      if (next !== chord) {
        await release()
        if (next) await send('touchStart', drag ? [stick, ...points] : points)
        chord = next
      }
      if (drag) {
        await send('touchMove', [{ ...stick, x: stick.x + 48 * x, y: stick.y + 48 * y }, ...points])
      }
      direction = move
    },
    async close() {
      await release()
      await cdp.detach()
      return page.evaluate(() => window.burnContact)
    },
  }
}

// Use trusted contacts, including an interrupted drag and a two-thumb
// maneuver. Only observe the live simulation through the diagnostics API.
export async function touchCheck(page, output) {
  const flight = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const report = await page.evaluate(() => window.__hardDeckDebug.stats())
  report.commands = []
  const { width: w, height: h } = page.viewportSize()
  const snap = async (name) => page.screenshot({ path: join(output, 'touch-' + name + '.png') })
  const tap = async (selector) => page.locator(selector).tap({ timeout: 2500 })
  const phase = async (name) => {
    await page.locator('#touch-flight[data-phase=' + name + ']:visible').waitFor({ timeout: 3000 })
    const contacts = await page.locator('#touch-flight button').evaluateAll((buttons) =>
      buttons.map((b) => {
        const r = b.getBoundingClientRect(),
          x = r.x + r.width / 2,
          y = r.y + r.height / 2
        return {
          label: b.id || b.textContent,
          x,
          y,
          clear: b.contains(document.elementFromPoint(x, y)) && r.width >= 44 && r.height >= 44,
        }
      }),
    )
    for (const c of contacts) assert.ok(c.clear, JSON.stringify(c))
    report.commands.push(...contacts.map((c) => c.label))
    return (key, id = 2) => {
      const { x, y } = contacts.find((c) => c.label === key)
      return { x, y, id }
    }
  }
  const guide = async (name) => {
    await tap('#touch-pause')
    await page.locator('#pause[open]').waitFor({ timeout: 2000 })
    const notes = await page.locator('#guide').innerText()
    assert.match(notes, /Drag/)
    assert.doesNotMatch(notes, /WASD|Shift|Ctrl/)
    await snap(name + '-guide')
    assert.deepEqual((await page.evaluate(measure, '#pause')).faults, [], name)
    await tap('#leave')
  }
  const cdp = await page.context().newCDPSession(page)
  const send = (type, ...touchPoints) =>
    cdp.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints })
  const stick = { x: 0.32 * w, y: h * 0.42, id: 1 }
  const drag = { ...stick, x: stick.x - 52 }
  await tap('#launch')
  const fall = await phase('fall')
  await send('Start', stick, fall('Dive'))
  await send('Move', drag, fall('Dive'))
  await page.waitForFunction(
    () => {
      const s = window.__hardDeckDebug.flight()
      return s.stick.x < -0.9 && s.pose > 0.32
    },
    null,
    { timeout: 1500 },
  )
  await snap('fall')
  await send('Cancel')
  await page.waitForFunction(
    () => {
      const { stick } = window.__hardDeckDebug.flight()
      return !stick.x && !stick.pose
    },
    null,
    { timeout: 1000 },
  )
  assert.equal(await page.locator('#touch-flight button.held').count(), 0)
  await guide('fall')
  await tap('#quick')
  const combat = await phase('combat')
  const pulse = combat('Pulse')
  await send('Start', stick, pulse)
  await send('Move', drag, pulse)
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.pulseAt !== undefined, null, {
    timeout: 2500,
  })
  await snap('pulse')
  await send('Move', { ...stick, x: stick.x + 94 }, pulse)
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.dodgeSide === 1, null, {
    timeout: 700,
  })
  await send('End')
  await snap('dodge')
  await send('Start', combat('Boost', 1), combat('Guard', 2))
  await page.waitForFunction(
    () => window.__hardDeckDebug.flight().boost && window.__hardDeckDebug.flight().mission.guard,
    null,
    { timeout: 1800 },
  )
  await snap('boost')
  await send('End')
  await guide('combat')
  await tap('#practice')
  const deck = await phase('deck')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().ticks >= 85)
  await send('Start', deck('Burn'))
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.reserve < 146, null, {
    timeout: 900,
  })
  await snap('burn')
  await send('End')
  await tap('#touch-retry')
  const reset = await flight()
  assert.ok(reset.ticks < 60 && reset.mission.reserve === 150 && !reset.thrust)
  await snap('retry')
  await guide('deck')
  await tap('#practice')
  await page.locator('#result').waitFor({ state: 'visible', timeout: 7000 })
  assert.equal((await flight()).status, 'impact')
  await snap('crash')
  await tap('#retry')
  await phase('deck')
  report.glError = await page.evaluate(() => document.getElementById('world').getContext('webgl2').getError())
  assert.equal(report.glError, 0)
  return report
}
