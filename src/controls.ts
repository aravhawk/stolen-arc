import { onBench } from './content/training'
import { closeToPier, handFlying } from './sim/chapter'
import { activeMission, clamp, type Flight } from './sim/flight'
import { atRange, rescuing } from './sim/training'
import type { Controls } from './sim/mission'

export function controls(keys: Set<string>) {
  // A press and release can both arrive between simulation samples,
  // especially on a high polling rate mouse. Consume the edge once.
  const pending = new Set<string>()
  const held = (...codes: string[]) => codes.some((k) => keys.has(k) || pending.has(k))
  let mx = 0,
    my = 0
  const down = new Set<number>()
  const pressed = new Set<number>()
  const ignore = new Set<number>()
  let trimX = 0,
    trimZ = 0
  // Arrows have no analogue travel. A short press gives a measured
  // correction. Hold to sweep across the sky. Neither rate uses a target.
  let yawTime = 0, pitchTime = 0
  const hold = (time: number, axis: number, dt: number) =>
    axis ? axis * ((Math.sign(time) === axis ? Math.abs(time) : 0) + dt) : 0
  const slew = (time: number, precision: number, fast: number) =>
    precision + clamp((Math.abs(time) - 0.85) / 1.22, 0, 1) * (fast - precision)
  let padInput = false,
    unavailable = false
  let pad: Gamepad | undefined
  const button = (i: number) => !!pad?.buttons[i]?.pressed && !ignore.has(i)
  const trigger = (id: number) => {
    if (ignore.has(id)) return 0
    const v = pad?.buttons[id]?.value
    return v === undefined ? +button(id) : clamp((v - 0.05) / 0.95, 0, 1)
  }
  const axis = (i: number) => {
    const a = pad?.axes[i] || 0
    return (Math.sign(a) * Math.max(0, Math.abs(a) - 0.14)) / 0.86
  }
  return {
    gamepad: () => !!pad && padInput,
    axis,
    indirect() {
      padInput = false
    },
    press(code: string) {
      keys.add(code)
      pending.add(code)
    },
    drag(dx: number, dy: number) {
      trimX = clamp(trimX + dx / 74, -1, 1)
      trimZ = clamp(trimZ - dy / 74, -1, 1)
    },
    release() {
      trimX = trimZ = 0
    },
    // These controls change meaning at the last lock. A steering jet
    // isn't an order to roll, and spreading to slow down shouldn't paint targets.
    handoff() {
      for (const key of ['KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Mouse0', 'Mouse1', 'Mouse2']) {
        keys.delete(key)
        pending.delete(key)
      }
      for (const id of [4, 5, 6, 7]) if (down.has(id)) ignore.add(id)
      trimX = trimZ = yawTime = pitchTime = 0
    },
    clear() {
      keys.clear()
      pending.clear()
      mx = my = trimX = trimZ = yawTime = pitchTime = 0
      // A button that activates a menu item must be released before it
      // can trigger an action such as a ram in the new flight.
      for (const id of down) ignore.add(id)
      if (document.pointerLockElement) document.exitPointerLock()
    },
    mouse(e: MouseEvent) {
      mx += e.movementX
      my -= e.movementY
    },
    poll() {
      pressed.clear()
      if (unavailable) return pressed
      const connected = !!pad
      try {
        pad = undefined
        for (const candidate of navigator.getGamepads?.() ?? []) {
          if (candidate?.connected && candidate.mapping === 'standard') {
            pad = candidate
            break
          }
        }
      } catch {
        // Sandboxed embeds can explicitly disable the Gamepad API.
        unavailable = true
      }
      if (!pad) {
        ignore.clear()
        down.clear()
        padInput = false
        return pressed
      }
      for (let id = 0; id < 16; id++) {
        if (pad.buttons[id]?.pressed) {
          if (!down.has(id)) pressed.add(id)
          down.add(id)
        } else {
          down.delete(id)
          ignore.delete(id)
        }
      }
      if (!connected || pressed.size || pad.axes.some((a) => Math.abs(a) > 0.22)) padInput = true
      return pressed
    },
    read(s: Flight, dt: number): Controls {
      const mission = activeMission(s)
      const combat = handFlying(s) || (mission?.phase === 'combat' && !rescuing(mission) && !onBench(s.lesson?.skill))
      const navigate = !!mission && !combat && mission.phase !== 'deck'
      if (combat) trimX = trimZ = 0
      const x = trimX + +held('KeyD') - +held('KeyA') + axis(0)
      const z = +held('KeyW') - +held('KeyS') - axis(1)
      const arrows = +held('ArrowRight') - +held('ArrowLeft'),
        vertical = +held('ArrowUp') - +held('ArrowDown')
      const mouseScale = 0.0025 / Math.max(1 / 120, dt)
      const learning = atRange(s) || closeToPier(s.lesson?.skill) || !!mission?.cable
      const yawRate = learning ? 0.34 : s.lesson?.skill === 'bridge' ? 0.55 : 2.3
      const pitchRate = learning ? 0.2 : s.chapter ? 0.48 : 2
      yawTime = hold(yawTime, combat ? arrows : 0, dt)
      pitchTime = hold(pitchTime, combat ? vertical : 0, dt)
      const home = s.lesson?.skill === 'return' || s.lesson?.skill === 'turn'
      const arrowYaw = home ? slew(yawTime, 0.116, 1.25) : atRange(s) ? 0.15 : learning ? 0.092 : yawRate
      const arrowPitch = home ? slew(pitchTime, 0.03, 0.22) : learning ? 0.066 : pitchRate
      const yaw = clamp(mx * mouseScale + arrowYaw * arrows + yawRate * axis(2), -5, 5)
      const pitch = clamp(my * mouseScale + arrowPitch * vertical - pitchRate * axis(3), -4, 4)
      mx = my = 0
      const input: Controls = {
        x: clamp(x + (combat ? 0 : arrows), -1, 1),
        z: clamp(trimZ + vertical + (mission ? z : -axis(1)), -1, 1),
        pose: mission ? 0 :
          Math.max(+held('KeyW', 'ShiftLeft', 'ShiftRight', 'Mouse1'), trigger(7)) -
          Math.max(+held('KeyS', 'Mouse2'), trigger(6)),
        left: held('KeyQ') || button(4),
        right: held('KeyE') || button(5),
        burn: (!mission || mission.phase === 'deck') && (held('Space') || (mission && held('Mouse2')) || button(0)),
        yaw: combat ? yaw : 0,
        pitch: combat ? pitch : 0,
        roll: combat ? 2.7 * (+(held('KeyL') || button(15)) - +(held('KeyJ') || button(14))) : 0,
        throttle: combat ? clamp(z, -1, 1) : 0,
        lift: combat || navigate
          ? +(held('Space') || button(0) || (navigate && held('Mouse1'))) -
            +(held('ControlLeft', 'ControlRight') || button(1) || (navigate && held('KeyX', 'Mouse2')))
          : 0,
        boost: !!(combat || navigate) && (held('ShiftLeft', 'ShiftRight') || button(10) ||
          (combat ? held('Mouse1') : held('Mouse0') && held('Mouse1'))),
        fire: held('Mouse0', 'KeyK') || button(7),
        use: onBench(s.lesson?.skill) && (held('Enter') || button(0)),
        paint: held('Mouse2', 'KeyP') || button(6),
        beam: held('KeyF', 'KeyX') || button(3),
        ram: held('KeyC') || button(2),
        shield: held('KeyV') || button(11),
      }
      pending.clear()
      return input
    },
  }
}
