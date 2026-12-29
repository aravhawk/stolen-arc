import assert from 'node:assert/strict'
import { join } from 'node:path'

// Keep the real adapter and shaders. Destroy only the test page's device
// so the controller handoff and the fallback optics are both exercised.
export function observeDevice() {
  if (!window.GPUAdapter) return
  const request = GPUAdapter.prototype.requestDevice
  GPUAdapter.prototype.requestDevice = async function (...args) {
    const device = await request.apply(this, args)
    window.lensDevice = device
    return device
  }
}

export async function handlingCheck(page, output) {
  page.setDefaultTimeout(3000)
  const stats = () => page.evaluate(() => window.__hardDeckDebug.stats())
  const flight = () => page.evaluate(() => window.__hardDeckDebug.flight())
  const frames = (n) =>
    page.evaluate(async (n) => {
      while (n-- > 0) await new Promise(requestAnimationFrame)
    }, n)
  const shown = (name) => page.screenshot({ path: join(output, 'handling-' + name + '.png') })
  const report = await stats()
  const { width, height } = page.viewportSize()
  const x = width / 2,
    y = height / 2
  await page.mouse.move(x, y)
  await page.keyboard.press('t')
  await frames(2)
  assert.ok((await flight()).mission.quick)
  await page.mouse.click(x, y)
  await page.waitForFunction(() => window.__hardDeckDebug.flight().heat > 0)
  const fired = await flight()
  const bolts = fired.mission.rounds.filter((b) => b.kind === 'bolt')
  assert.equal(bolts.length, 2, 'a tap must emit one pair from the two palms')
  // Both projectiles already have a lead solution when sampled. Trace
  // each constant-speed path back to its original port.
  const ports = bolts.map((b) => b.x - b.direction.x * b.age * fired.run.suit.velocity)
  assert.ok(ports[0] < -0.37 && ports[1] > 0.37, JSON.stringify(ports))
  report.separation = ports[1] - ports[0]
  report.pointerLocked = await page.evaluate(() => document.pointerLockElement?.id === 'world')
  await page.mouse.move(x + 42, y - 30, { steps: 7 })
  await frames(2)
  const forward = (await flight()).mission.axes.forward
  assert.ok(forward.x > 0.03 && forward.h > 0.03, JSON.stringify(forward))
  report.aim = forward
  await page.mouse.down({ button: 'right' })
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.locks.length >= 5)
  await shown('paint')
  report.painted = (await flight()).mission.locks.length
  await page.mouse.up({ button: 'right' })
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.reload > 0)
  const launched = (await flight()).mission
  assert.equal(launched.locks.length, 0)
  report.launched = launched.rounds.filter((b) => b.kind === 'salvo').length
  assert.ok(report.launched >= report.painted)
  for (const [key, action] of [
    ['v', 'shield'],
    ['c', 'ram'],
    ['q', 'dodge'],
  ]) {
    await page.keyboard.press(key)
    await frames(2)
    assert.ok((await flight()).mission[action] > 0, action)
  }
  await shown('counter')
  await page.keyboard.press('h')
  await page.waitForFunction(() => !document.pointerLockElement && document.querySelector('#pause').open)
  const stopped = await flight()
  await page.keyboard.press('k')
  await frames(8)
  assert.deepEqual(await flight(), stopped)
  await page.keyboard.press('h')
  await frames(8)
  const resumed = await flight()
  assert.ok(resumed.ticks > stopped.ticks)
  assert.equal(resumed.mission.trigger, false)
  await page.keyboard.press('h')
  await shown('paused')
  await page.keyboard.press('r')
  await frames(3)
  const retried = await flight()
  assert.ok(retried.ticks > 0 && retried.ticks < stopped.ticks, 'retry must replace the suspended sortie')
  assert.ok(retried.mission.quick)
  assert.equal(await page.locator('#pause').isVisible(), false)
  // Reverse lift turns the wrists over. A shot must take priority even
  // at full travel, then the boots have to brake the uncommanded fall.
  await page.keyboard.down('ControlLeft')
  await page.waitForFunction(() => {
    const s = window.__hardDeckDebug.flight()
    return s.v > 54 && s.mission.reverseStroke === 1
  })
  const diving = await flight()
  assert.ok(diving.mission.jetTrim.h < -0.6)
  await shown('reverse')
  await page.keyboard.up('ControlLeft')
  await page.keyboard.press('k')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().heat > 0)
  const counter = await flight()
  assert.ok(counter.mission.reverseStroke < diving.mission.reverseStroke)
  assert.equal(counter.mission.rounds.filter((b) => b.kind === 'bolt').length, 2)
  await page.waitForFunction(() => window.__hardDeckDebug.flight().v < 8)
  const braking = await flight()
  assert.ok(braking.mission.jetTrim.h > 0.8)
  assert.equal(braking.mission.reverseStroke, 0)
  report.reverse = { sink: diving.v, fire: counter.ticks, arrested: braking.ticks }

  // Turn away and hold the trigger through cutout. The tracking servo
  // can recover a firing solution while the emitters are cooling.
  await page.keyboard.press('r')
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.axes.forward.z < -0.9)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('k')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().hot)
  await page.keyboard.up('k')
  const blind = await flight()
  assert.ok(blind.mission.searchTicks >= 24)
  await shown('track')
  await page.keyboard.down('Tab')
  await page.waitForFunction(() => window.__hardDeckDebug.flight().mission.searchTicks === 0)
  await page.keyboard.up('Tab')
  const acquired = await flight()
  assert.ok(acquired.mission.axes.forward.z > 0 && acquired.hot)
  report.track = { cutout: blind.ticks, acquired: acquired.ticks }

  if (report.backend.includes('WebGPU')) {
    const before = await flight()
    await page.evaluate(() => window.lensDevice.destroy())
    await page.waitForFunction(() => window.__hardDeckDebug.stats().backend === 'WebGL2')
    await frames(4)
    assert.ok((await flight()).ticks > before.ticks)
    report.afterDeviceLoss = (await stats()).backend
    await shown('fallback')
  }
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await page.mouse.down({ button: 'right' })
  await frames(12)
  assert.ok((await flight()).pose < -0.5)
  await page.mouse.up({ button: 'right' })
  await page.mouse.down({ button: 'middle' })
  await frames(24)
  assert.ok((await flight()).pose > 0.65)
  await page.mouse.up({ button: 'middle' })
  const stage = await flight()
  await page.keyboard.press('h')
  await page.keyboard.press('r')
  await frames(3)
  const restarted = await flight()
  assert.ok(restarted.ticks > 0 && restarted.ticks < stage.ticks, 'retry must restart freefall')
  assert.ok(!restarted.mission)
  assert.equal(restarted.drop, stage.drop)
  report.glError = await page.evaluate(() => document.querySelector('#world').getContext('webgl2').getError())
  assert.equal(report.glError, 0)
  return report
}
