import { activeMission, clamp, type Flight } from './sim/flight'
import { onBench } from './content/training'
import { closeToPier, onStrip, returns } from './sim/chapter'
import { rescuing } from './sim/training'
import type { Controls } from './sim/mission'

// Every contact has one owner until release. Moving across a button
// cannot light a boot, and a held boost cannot carry through to ignition.
const commands = {
  steer: [],
  confirmed: [],
  dive: ['Dive'],
  slow: ['Slow'],
  catch: ['Slow', 'Dive'],
  fall: ['Left jet', 'Right jet', 'Slow', 'Brake', 'Dive'],
  boost: ['Boost'],
  aim: [],
  shoot: ['Fire'],
  cruise: ['Thrust', 'Reverse', 'Boost'],
  fight: ['Thrust', 'Reverse', 'Fire'],
  winch: ['Thrust', 'Reverse'],
  bridge: ['Thrust', 'Reverse', 'Boost', 'Fire'],
  home: ['Thrust', 'Reverse', 'Boost'],
  strip: ['Boost'],
  bench: [],
  align: [],
  cable: ['Up', 'Down'],
  clear: [],
  combat: ['Boost', 'Shield', 'Ram', 'Beam', 'Lock', 'Fire'],
  rescue: ['Up', 'Down', 'Boost'],
  return: ['Up', 'Down', 'Boost'],
  deck: ['Brake'],
} as const
export type Phase = keyof typeof commands
type Action = (typeof commands)[Phase][number]
type Stick = { id: number; x: number; y: number; u: number; v: number }
type Contact = Action | 'Steer' | 'Aim'
const flying = (mode?: Phase) => mode === 'cruise' || mode === 'fight' || mode === 'bridge' ||
  mode === 'home' || mode === 'winch' || mode === 'strip'
const aiming = (mode?: Phase) => mode === 'combat' || mode === 'shoot' || mode === 'boost' ||
  mode === 'aim' || flying(mode)
export function phase(s: Flight): Phase {
  const m = activeMission(s)
  if (s.lesson?.confirmed !== undefined) return 'confirmed'
  const skill = s.lesson?.skill
  if (!m) return skill === 'steer' || skill === 'dive' || skill === 'slow' || skill === 'catch' ? skill : 'fall'
  if (skill === 'align' || skill === 'drift') return 'align'
  if (onBench(skill)) return 'bench'
  if (s.chapter?.resumedPractice) return 'fight'
  if (skill === 'aim') return skill
  if (skill === 'thrust' || skill === 'open' || skill === 'reverse') return 'cruise'
  if (skill === 'cross' || (m.cable && s.chapter)) return 'winch'
  if (closeToPier(skill)) return 'fight'
  if (skill === 'bridge') return 'bridge'
  if (returns(skill)) return 'home'
  if (onStrip(s)) return 'strip'
  if (skill === 'clear') return skill
  if (m.cable) return 'cable'
  if (rescuing(m)) return 'rescue'
  if (m.phase !== 'combat') return m.phase
  return s.lesson ? skill === 'boost' || skill === 'catch' ? 'boost' : 'shoot' : 'combat'
}

export class Fingers {
  private actions = new Map<number, Action>()
  private edges = new Set<Action>()
  private stick?: Stick
  private aim?: Stick
  private trigger?: Stick
  private evasion = 0
  private extended = false
  private lookX = 0
  private lookY = 0
  private mode?: Phase

  sync(next: Phase) {
    if (this.mode === next) return
    this.clear()
    this.mode = next
  }
  clear() {
    this.stick = this.aim = this.trigger = undefined
    this.evasion = 0
    this.extended = false
    this.lookX = this.lookY = 0
    this.actions.clear()
    this.edges.clear()
  }
  down(id: number, command: Contact, x: number, y: number) {
    if (command === 'Steer') this.stick ??= { id, x, y, u: 0, v: 0 }
    else if (command === 'Aim') this.aim ??= { id, x, y, u: 0, v: 0 }
    else {
      // A fire drag can aim with the same thumb. A separate right-side
      // contact always wins, so a resting trigger never fights the aim.
      if (['Fire', 'Lock', 'Beam', 'Boost'].includes(command)) this.trigger ??= { id, x, y, u: 0, v: 0 }
      this.actions.set(id, command)
      this.edges.add(command)
    }
  }
  move(id: number, x: number, y: number) {
    if (this.stick?.id === id) {
      const dx = x - this.stick.x,
        dy = this.stick.y - y
      const travel = Math.hypot(dx, dy)
      const response = clamp((travel - 3) / 43, 0, 1) / (travel || 1)
      this.stick.u = response ? dx * response : 0
      this.stick.v = response ? dy * response : 0
      // A sideways stroke past the normal travel gives one evasive roll.
      // Holding the strafe stick at its stop must never repeat that roll.
      if (Math.abs(dx) < 48) this.extended = false
      if (
        this.mode === 'combat' &&
        !this.extended &&
        Math.abs(dx) > 82 &&
        Math.abs(dx) > Math.abs(dy) * 1.6
      ) {
        this.evasion = Math.sign(dx)
        this.extended = true
      }
    } else {
      const pointer = this.aim?.id === id ? this.aim : this.trigger?.id === id ? this.trigger : undefined
      if (!pointer) return
      if (!this.aim || pointer === this.aim) {
        this.lookX += x - pointer.x
        this.lookY += pointer.y - y
      }
      pointer.x = x
      pointer.y = y
    }
  }
  release(id: number, cancel = false) {
    if (this.stick?.id === id) {
      this.stick = undefined
      this.extended = false
      if (cancel) this.evasion = 0
    }
    if (this.aim?.id === id) this.aim = undefined
    if (this.trigger?.id === id) this.trigger = undefined
    const key = this.actions.get(id)
    this.actions.delete(id)
    if (cancel && key) this.edges.delete(key)
  }
  apply(i: Controls, dt: number) {
    const held = this.edges
    for (const action of this.actions.values()) held.add(action)
    const x = this.stick?.u ?? 0,
      z = this.stick?.v ?? 0
    if (this.stick) i.x = x
    if (aiming(this.mode)) {
      if (held.has('Thrust') || held.has('Reverse')) i.throttle = +held.has('Thrust') - +held.has('Reverse')
      if (this.stick) i.lift = z
      if (this.evasion) {
        if (this.evasion < 0) i.left = true
        else i.right = true
        this.evasion = 0
      }
      i.fire ||= held.has('Fire')
      i.paint ||= held.has('Lock')
      i.shield ||= held.has('Shield')
      i.ram ||= held.has('Ram')
      i.beam ||= held.has('Beam')
      i.boost ||= held.has('Boost')
      if (this.lookX || this.lookY) {
        const fine = this.mode === 'fight' || this.mode === 'winch'
        const slew = (fine ? 0.0024 : this.mode === 'bridge' ? 0.004 : this.mode === 'home' ? 0.009 : 0.006) / Math.max(1 / 120, dt)
        i.yaw = clamp(this.lookX * slew, -5, 5)
        i.pitch = clamp(this.lookY * slew, -4, 4)
        this.lookX = this.lookY = 0
      }
    } else {
      if (this.stick) i.z = z
      if (held.has('Dive')) i.pose = 1
      if (held.has('Slow')) i.pose = -1
      if (held.has('Left jet')) i.left = true
      if (held.has('Right jet')) i.right = true
      if (held.has('Boost')) i.boost = true
      if (held.has('Up') || held.has('Down')) i.lift = +held.has('Up') - +held.has('Down')
      if (held.has('Brake')) i.burn = true
    }
    this.edges.clear()
    return i
  }
}

export function touchFlight(active: () => boolean, flight: () => Flight) {
  const pilot = new Fingers()
  const layer = document.getElementById('touch-flight')!
  const panel = document.getElementById('touch-actions')!
  const base = document.getElementById('stick-base')!
  const thumb = base.firstElementChild as HTMLElement
  const stickName = base.lastElementChild as HTMLElement
  let steering: number | undefined
  const world = document.getElementById('world')!
  const options = document.getElementById('touch-options')!
  let bounds: DOMRect[] | undefined
  const invalidate = () => {
    bounds = undefined
  }
  // Only read layout on first use or a change of phase, size or typeface.
  window.addEventListener('resize', invalidate)
  const observer = new ResizeObserver(invalidate)
  observer.observe(panel)
  observer.observe(options)
  let current: Phase | undefined
  let enabled = matchMedia('(pointer:coarse)').matches
  const held = new Map<number, HTMLElement>()
  function clear() {
    for (const button of held.values()) button.classList.remove('held')
    held.clear()
    steering = undefined
    base.classList.remove('active')
    base.style.left = base.style.top = thumb.style.transform = ''
    pilot.clear()
  }
  function render(s: Flight, pad: boolean) {
    const visible = enabled && !pad
    if (layer.hidden === visible) layer.hidden = !visible
    if (!visible) return
    const next = phase(s)
    if (next !== current) {
      clear()
      pilot.sync(next)
      current = next
      invalidate()
      layer.dataset.phase = next
      layer.classList.toggle('flying', flying(next))
      base.hidden = next === 'confirmed' || next === 'dive' || next === 'slow' || next === 'bench' ||
        (aiming(next) && !flying(next) && next !== 'combat')
      stickName.textContent = flying(next) ? 'Slide' : next === 'combat' ? 'Move' : 'Steer'
      panel.replaceChildren(
        ...commands[next].map((name) => {
          const button = document.createElement('button')
          button.dataset.command = name
          button.textContent = name === 'Slow' ? 'Flare' : name === 'Brake' ? 'Burn' : name === 'Fire' ? 'Pulse' : name
          return button
        }),
      )
    }
    return (bounds ??= [panel.getBoundingClientRect(), options.getBoundingClientRect()])
  }
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !active()) return
    const target = e.target as HTMLElement
    const button = target.closest<HTMLElement>('[data-command]')
    if (!button && target !== world) return
    e.preventDefault()
    enabled = true
    const s = flight()
    render(s, false)
    const right = e.clientX >= innerWidth * 0.55
    const command =
      (button?.dataset.command as Action | undefined) ??
      ((right && aiming(current)) || current === 'aim' || current === 'shoot' ? 'Aim' : 'Steer')
    if (command === 'Steer' && steering === undefined) {
      steering = e.pointerId
      base.classList.add('active')
      base.style.left = e.clientX + 'px'
      base.style.top = e.clientY + 'px'
      base.dataset.x = String(e.clientX)
      base.dataset.y = String(e.clientY)
    }
    const key = button ?? panel.querySelector<HTMLElement>('[data-command="' + command + '"]')
    if (key) {
      key.classList.add('held')
      held.set(e.pointerId, key)
    }
    target.setPointerCapture(e.pointerId)
    pilot.down(e.pointerId, command, e.clientX, e.clientY)
  })
  window.addEventListener('pointermove', (e) => {
    if (!enabled || e.pointerType === 'mouse') return
    pilot.move(e.pointerId, e.clientX, e.clientY)
    if (e.pointerId === steering) {
      const x = e.clientX - Number(base.dataset.x), y = e.clientY - Number(base.dataset.y)
      const speed = 32 / Math.max(46, Math.hypot(x, y))
      thumb.style.transform = 'translate(' + x * speed + 'px,' + y * speed + 'px)'
    }
  })
  function end(e: PointerEvent) {
    if (e.pointerId === steering) {
      base.classList.remove('active')
      base.style.left = base.style.top = thumb.style.transform = ''
      steering = undefined
    }
    const key = held.get(e.pointerId)
    held.delete(e.pointerId)
    if (key && ![...held.values()].includes(key)) key.classList.remove('held')
    pilot.release(e.pointerId, e.type !== 'pointerup')
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    window.addEventListener(event, end)
  return {
    render,
    clear,
    use(value: boolean) {
      if (enabled && !value) clear()
      enabled = value
    },
    get enabled() {
      return enabled
    },
    read(s: Flight, i: Controls, dt: number) {
      if (!enabled) return i
      pilot.sync(phase(s))
      i.touchAim = true
      return pilot.apply(i, dt)
    },
  }
}
