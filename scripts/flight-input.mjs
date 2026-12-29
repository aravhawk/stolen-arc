// Browser qualification uses only OS-style CDP input. One point per
// contact, a separate pointer ID for each thumb, no simulation writes.
function keysFor(s, i) {
  const held = new Set()
  const fall = !s.mission
  const deck = s.mission?.phase === 'deck'
  if (i.x) held.add(i.x < 0 ? 'KeyA' : 'KeyD')
  if (fall && i.z) held.add(i.z > 0 ? 'ArrowUp' : 'ArrowDown')
  if (deck && i.z) held.add(i.z > 0 ? 'KeyW' : 'KeyS')
  if (!fall && !deck && i.throttle) held.add(i.throttle > 0 ? 'KeyW' : 'KeyS')
  if (i.pose) held.add(i.pose > 0 ? 'KeyW' : 'KeyS')
  if (i.fire) held.add('KeyK')
  if (i.burn) held.add('Space')
  if (i.lift) held.add(i.lift > 0 ? 'Space' : 'ControlLeft')
  if (i.boost) held.add('ShiftLeft')
  return held
}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
export async function controlsFor(page, mobile, viewport) {
  const cdp = await page.context().newCDPSession(page)
  let keys = new Set()
  const mouse = { x: viewport.width * 0.5, y: viewport.height * 0.46 }
  let active = ''
  let fingers = []
  let peakContacts = 0
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const point = (x, y, id) => ({ x, y, id, radiusX: 3, radiusY: 3, force: 0.85 })
  async function release() {
    for (const k of keys) await page.keyboard.up(k)
    keys.clear()
    if (fingers.length) await touch('touchEnd', [])
    active = ''
    fingers = []
  }
  const press = async (selector) => {
    await release()
    const button = page.locator(selector)
    if (mobile) await button.tap({ timeout: 2500 })
    else await button.click({ timeout: 2500 })
  }
  async function desktop(s, i) {
    const next = keysFor(s, i)
    for (const k of keys) if (!next.has(k)) await page.keyboard.up(k)
    for (const k of next) if (!keys.has(k)) await page.keyboard.down(k)
    keys = next
    if (i.yaw || i.pitch) {
      // Bound mouse pixels per event at the controller's slew limit.
      // Keyboard turns cover the long return turn without pointer lock.
      const dx = Math.round(clamp((i.yaw || 0) * 19, -13, 13))
      const dy = Math.round(clamp(-(i.pitch || 0) * 19, -11, 11))
      if (dx || dy) {
        mouse.x = clamp(mouse.x + dx, 16, viewport.width - 16)
        mouse.y = clamp(mouse.y + dy, 16, viewport.height - 16)
        await page.mouse.move(mouse.x, mouse.y)
      }
    }
  }
  async function phone(i, view) {
    const { mode, buttons } = view
    const slide = ['fight', 'winch', 'home', 'cruise', 'bridge', 'strip'].includes(mode)
    const x = i.x || 0,
      z = slide ? i.lift || 0 : i.z || 0
    const useStick = (x || z) && !['confirmed', 'bench', 'dive', 'slow', 'shoot', 'aim'].includes(mode)
    const contacts = []
    if (useStick) contacts.push('Steer')
    if (i.pose) contacts.push(i.pose > 0 ? 'Dive' : 'Slow')
    if (i.burn) contacts.push('Brake')
    if (i.throttle) contacts.push(i.throttle > 0 ? 'Thrust' : 'Reverse')
    if (i.boost) contacts.push('Boost')
    if (i.fire) contacts.push('Fire')
    if ((i.yaw || i.pitch) && !i.fire && !i.boost) contacts.push('Aim')
    // Only two thumbs. Stop thrusting to line up if a third gesture
    // would be required. Fire and Boost already support aim by dragging.
    const next = contacts.filter((k) => k === 'Steer' || k === 'Aim' || buttons[k])
    if (next.length > 2) {
      const drive = next.findIndex((k) => k === 'Thrust' || k === 'Reverse')
      if (drive >= 0) next.splice(drive, 1)
    }
    if (next.length > 2) throw Error('Unreachable gesture: ' + next.join(' + '))
    peakContacts = Math.max(peakContacts, next.length)
    let tag = mode + ' ' + next.join(' ')
    if (
      tag === active &&
      fingers.some(
        (p) =>
          p.x > viewport.width - 14 ||
          p.x < 17 ||
          p.y < 125 ||
          (p.x < viewport.width * 0.55 && next[fingers.indexOf(p)] === 'Aim'),
      )
    )
      tag = ''
    if (tag !== active) {
      await release()
      active = mode + ' ' + next.join(' ')
      for (let j = 0; j < next.length; j++) {
        const k = next[j]
        const at = buttons[k] ?? (k === 'Steer' ? [94, 484] : [292, 405])
        fingers.push(point(at[0], at[1], j + 1))
      }
      if (fingers.length) await touch('touchStart', fingers)
    }
    if (!fingers.length) return
    let changed = false
    const fine = mode === 'fight' || mode === 'winch'
    const factor = 0.05 / (fine ? 0.0024 : mode === 'home' ? 0.009 : mode === 'bridge' ? 0.004 : 0.006)
    for (let j = 0; j < fingers.length; j++) {
      const k = next[j],
        p = fingers[j]
      const dx = clamp(factor * (i.yaw || 0), -12, 12)
      const dy = clamp(-factor * (i.pitch || 0), -12, 12)
      const u = k === 'Steer' ? 94 + x * 54 : p.x + (['Aim', 'Fire', 'Boost'].includes(k) ? dx : 0)
      const v = k === 'Steer' ? 484 - z * 54 : p.y + (['Aim', 'Fire', 'Boost'].includes(k) ? dy : 0)
      if (p.x !== u || p.y !== v) {
        p.x = u
        p.y = v
        changed = true
      }
    }
    if (changed) await touch('touchMove', fingers)
  }
  return {
    press,
    release,
    get peakContacts() {
      return peakContacts
    },
    apply: async (s, i, view) => {
      if (mobile) return phone(i, view)
      if (
        s.lesson.skill === 'turn' &&
        Math.abs(i.yaw) > 2 &&
        Math.abs(s.mission.axes.forward.x) > 0.14 &&
        s.mission.axes.forward.z > -0.94
      ) {
        await desktop(s, { ...i, yaw: 0, pitch: 0 })
        const key = i.yaw > 0 ? 'ArrowRight' : 'ArrowLeft'
        await page.keyboard.down(key)
        keys.add(key)
        return
      }
      await desktop(s, i)
    },
    async resetMouse() {
      if (!mobile) await page.mouse.move(mouse.x, mouse.y)
    },
    async close() {
      await release()
      await cdp.detach()
    },
  }
}
