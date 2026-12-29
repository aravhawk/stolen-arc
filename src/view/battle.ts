import { environment } from '../sim/campaign'
import { flotilla } from './formation'
import { exhaust } from './exhaust'
import { resolveCrew } from './rescueRange'
import { salvo } from './salvo'
import { rays } from './rays'
import { breach } from './strike'
import { clearanceTime, releasing } from '../sim/rescue'
import { countermeasures } from './countermeasures'
import { beamExit, beamRadius, bore, muzzle, pulseFlash, pulseAge } from './attack'
import { discharge } from './discharge'
import { combustion, ignitionSize, type Fire } from './combustion'
import { breakup } from './breakup'
import { poseCrew } from './crew'
import * as T from 'three'
import { relative, STEP, type Flight } from '../sim/flight'
import { missile, protectedCore } from '../sim/encounter'
import { fanRate, shipFrame, stations, train } from '../sim/gunship'
import { deck, delta, type Frame, type Point } from '../sim/navigation'
import { aircraft } from './fleet'
import { vaporBatch } from './vapor'
import type { Pilot } from './pilot'

const vec = (p: Point) => new T.Vector3(p.x, p.h, -p.z)
export function attitude(axes: Frame) {
  return new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(vec(axes.right), vec(axes.up), vec(axes.forward).negate()),
  )
}

// Torque-free symmetric shell. Precess about the conserved angular
// momentum and spin around the engine shaft. The two turbines turn
// opposite ways. The ratio approximates a 20 m long, 13.5 m wide tube.
const tumble = [-1, 1].map((side) => {
  const ratio = 0.812
  const spin = side * 5.5
  const axis = new T.Vector3(3.5, -0.5 * side, ratio * spin)
  const rate = axis.length()
  return { axis: axis.normalize(), rate, roll: spin * (1 - ratio) }
})

export function battle(scene: T.Scene, soft: T.Texture, weather: T.DataTexture) {
  const root = new T.Group()
  scene.add(root)
  const deckPosition = new T.Vector3()
  const models = new Map<string, T.Group[]>()
  // Bake each unique airframe once, alongside the ship and the suit.
  // Combat starts on the final latch, when no time is available to tessellate.
  for (const kind of ['drone', 'pod', 'chute', 'core', 'turbine', 'turret', 'seeker', 'wreck'] as const) {
    const g = aircraft(kind)
    root.add(g)
    const pool = [g]
    // Each rig animates a small private set of suspension lines.
    // Allocate those buffers alongside the airframes for two patrols.
    if (kind === 'chute') {
      for (let i = 1; i < 6; i++) {
        const rig = g.clone()
        root.add(rig)
        pool.push(rig)
      }
    }
    models.set(kind, pool)
  }
  root.visible = false
  const fracture = breakup(root, models.get('core')![0])
  const mist = vaporBatch(root, soft, 1600)
  const flow = exhaust(root, weather)
  const detonate = combustion(root, weather)
  const fires: Fire[] = []
  const arc = discharge(root)
  const fx = rays(root)
  const { line, glow, expansion, flush } = fx
  const formation = flotilla(root, mist, fx)
  const missiles = salvo(root, fx, mist)
  const collimator = new T.Vector3()
  const sparkStart = new T.Vector3(),
    sparkDirection = new T.Vector3(),
    sparkEnd = new T.Vector3()
  const scatter = breach(root, models.get('drone')![0], models.get('seeker')![0], line, glow)
  const { field, guard, emit } = countermeasures(root, weather, line, glow)
  return (s: Flight, pilot: Pilot, time: number, density = 1, focalPixels = 0) => {
    const m = s.mission
    root.visible = !!m
    for (const list of models.values()) for (const g of list) g.visible = false
    field.visible = false
    arc()
    flow.clear()
    fires.length = 0
    if (!m || s.status === 'impact') {
      formation(s)
      root.visible = false
      guard.visible = false
      missiles.flush()
      flush(time)
      detonate(s, [], density)
      mist.flush()
      return
    }
    const local = (p: Point) => vec(delta(s, p))
    if (m.wreck) fracture(m.wreck, local(m.wreck.at), attitude(m.wreck.axes), fires, density)
    else fracture()
    function model(kind: Parameters<typeof aircraft>[0], p: Point) {
      const asset = kind === 'strike' ? 'seeker' : kind
      const pool = models.get(asset)!
      let g = pool.find((a) => !a.visible)
      if (!g) {
        g = pool[0].clone()
        root.add(g)
        pool.push(g)
      }
      g.visible = true
      g.position.copy(local(p))
      if (kind === 'pod' || kind === 'chute') resolveCrew(g, focalPixels)
      return g
    }
    const d = deck(s.ticks * STEP + s.phaseOffset, s.run.site)
    deckPosition.set(-s.x, d.h - s.h, s.z)
    emit(s, pilot, time)
    for (const d of m.deflections) {
      if (!d.incoming) continue
      const axis = vec(d.incoming)
      const a = local(d)
      const fade = 1 - ((s.ticks - d.tick) * STEP) / 0.42
      for (let i = 0; i < 25; i++) {
        mist.add(a.x, a.y, a.z, 3 + i * 0.23 - fade, fade * (0.45 - i * 0.016))
        a.addScaledVector(axis, -1.2)
      }
    }
    const ship = shipFrame(m)
    const rotation = attitude(ship)
    for (const t of m.targets) {
      if (t.weakPoint || m.range) continue
      const g = model(t.kind, t),
        p = g.position
      if (t.kind === 'turbine' || t.kind === 'core' || t.kind === 'turret') g.quaternion.copy(rotation)
      let clear = true
      let muzzle = p
      if (t.kind === 'turret') {
        const bearing = train(ship, t, s)
        g.rotateY(bearing.yaw)
        g.rotateX(-bearing.elevation)
        clear = bearing.clear
        muzzle = local(bearing.muzzle)
        if (t.cooldown > 2.86) glow(muzzle, 5.5, 0xffce75, (t.cooldown - 2.86) * 6)
      }
      if (environment(s.run) === 3 && protectedCore(m, t)) {
        field.visible = true
        field.position.copy(p)
        field.quaternion.copy(rotation)
      }
      if (t.kind === 'turbine') {
        flow.emit(g, true, time)
        g.children[0].rotation.z = m.elapsed * fanRate * (t.side ?? 1)
        glow(new T.Vector3(0, 0, 8.4).applyQuaternion(g.quaternion).add(p), 10, 0xff7017, 0.12)
      }
      // Missing stations are reconstructed in the moving core's local frame.
      if (t.kind === 'core') {
        flow.emit(g, false, time)
        for (const side of [-1, 1])
          for (const kind of ['turbine', 'turret'] as const) {
            const fan = kind === 'turbine'
            const { x, h } = stations[kind]
            const at = new T.Vector3(side * x, h, 0).applyQuaternion(g.quaternion).add(p)
            if (m.targets.some((h) => h.kind === kind && h.side === side && h.hp > 0)) continue
            fires.push({ at, scale: fan ? 1 : 0.59 })
            glow(at, fan ? 13 : 7, 0xff5113, 0.67)
            for (let i = 0; i < 24 * density; i++) {
              const age = (time * 0.8 + i * 0.382) % 1
              const v = sparkDirection.set(Math.sin(i * 17), Math.cos(i * 13), Math.sin(i * 5))
              const spark = sparkStart.copy(at).addScaledVector(v, age * 11)
              line(spark, sparkEnd.copy(spark).addScaledVector(v, 0.9), 0.106, 0xff8925)
            }
          }
      }
      if (t.kind === 'drone') {
        // Keep the lamps and silhouette across the transition. Both
        // skins share a material and are resident before deployment.
        const far = p.lengthSq() > 105 * 105
        g.children[0].visible = !far
        g.children[2].visible = far
        g.lookAt(0, 0, 0)
        g.rotateZ(0.4 * Math.sin(time * 2 + t.id))
        glow(new T.Vector3(0, 0.08, 3.9).applyQuaternion(g.quaternion).add(p), 3.4, 0xff5b12, 0.46)
      }
      if (missile(t)) {
        const dir = (t.kind === 'strike' ? deckPosition.clone() : new T.Vector3()).sub(p).normalize()
        g.lookAt(p.clone().add(dir))
        glow(p, 4, 0xff6729, 0.48)
        for (let i = 0; i < 25; i++) {
          const a = p.clone().addScaledVector(dir, -i * 1.2)
          mist.add(a.x, a.y, a.z, 2 + i * 0.23, 0.45 - i * 0.016)
        }
      } else if (clear && (t.kind === 'turret' || t.kind === 'drone') && t.cooldown < 1) {
        line(muzzle, new T.Vector3(), 0.023, 0xff2914)
        glow(muzzle, 6, 0xff3517, 0.54)
      }
    }
    for (const hazard of m.hazards) {
      const p = local(hazard)
      if (hazard.kind === 'debris') {
        const scrap = model('wreck', hazard)
        const { mount, age } = hazard
        const spin = tumble[mount?.side === -1 ? 0 : 1]
        if (mount) scrap.quaternion.copy(attitude(mount.axes))
        else scrap.quaternion.identity()
        scrap.rotateOnAxis(spin.axis, spin.rate * age)
        scrap.rotateZ(spin.roll * age)
        glow(p, 12, 0xff6927, 0.57)
        for (let j = 0; j < 31 * density; j++) {
          const v = hazard.velocity
          const life = (hazard.age * 3.1 + j * 0.621) % 1
          sparkDirection.set(Math.sin(j * 31 + hazard.age), Math.sin(j * 6), Math.cos(j * 84)).normalize()
          sparkStart.copy(p).addScaledVector(sparkDirection, 6.82 + life * 6.6)
          sparkDirection.set(-v.x, -v.h, v.z).normalize()
          sparkStart.addScaledVector(sparkDirection, life * 17)
          line(
            sparkStart,
            sparkEnd.copy(sparkStart).addScaledVector(sparkDirection, 0.65 + life * 1.91),
            0.033 * (1 - life),
            j % 3 ? 0xff851b : 0xffedb6,
          )
          if (j % 5 === 0) glow(sparkStart, 1.67, 0xff580e, 0.31 * (1 - life))
        }
      } else {
        const age = hazard.age - hazard.impact
        arc(p, hazard)
        if (age < 0 && !releasing(m)) {
          const radius = hazard.radius
          for (let j = 0; j < 32; j++) {
            const a = (j * Math.PI) / 16
            sparkStart.set(Math.sin(a) * radius, -2, Math.cos(a) * radius).add(p)
            sparkEnd.set(Math.sin(a + 0.096) * radius, -2, Math.cos(a + 0.096) * radius).add(p)
            line(sparkStart, sparkEnd, 0.021, 0xa4d2fa, 0.19 + 0.23 * Math.exp(age * 2.6))
          }
        }
      }
    }
    if (m.flak) {
      const p = local(m.flak)
      const r = 26 * Math.min(1, m.nextFlak - m.elapsed)
      for (let i = 0; i < 30; i++) {
        const a = (i * Math.PI) / 15
        line(
          p.clone().add(new T.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)),
          p.clone().add(new T.Vector3(Math.cos(a + 0.16) * r, 0, Math.sin(a + 0.16) * r)),
          0.14,
          0xff4810,
        )
      }
    }
    if (m.pod && !m.cable) {
      const pod = model('pod', m.pod)
      const p = pod.position,
        range = p.length()
      pod.lookAt(0, p.y, 0)
      const free = !m.chute || m.chute.age >= clearanceTime
      const approach = free ? m.pod.grip : undefined
      poseCrew(pod, time, -1, approach, free ? pilot : undefined, relative(s, m.pod).speed)
      const fade = Math.min(1, range / 70)
      glow(
        p.clone().add(new T.Vector3(0, 0.11, 0)),
        Math.min(0.63, range * 0.04),
        0xff9328,
        0.31 + 0.26 * Math.cos(time * 10),
      )
      for (let i = 0; i < 44; i++) {
        const age = (i + time * 18) % 44
        mist.add(
          p.x + Math.sin(age * 0.29) * age * 0.035,
          p.y + age * 0.73,
          p.z,
          1 + age * 0.155,
          (0.211 - age * 0.0047) * fade,
        )
      }
    }
    if (m.chute) {
      const recovered = model('chute', m.chute)
      recovered.rotation.set(0, m.chute.heading, 0)
      poseCrew(recovered, time, m.chute.age, m.chute.grip, pilot)
    }
    // Keep released canopies on their own trajectories. They share
    // skin and fabric buffers with the handoff rig, but never animate
    // the player's wrists or consume a second rescue.
    for (const a of m.deployed) {
      if ((a.x - s.x) ** 2 + (a.h - s.h) ** 2 + (a.z - s.z) ** 2 > 1800 ** 2) continue
      const crew = model('chute', a)
      crew.rotation.set(0, a.heading, 0)
      poseCrew(crew, time, a.age, a.grip)
    }
    for (const b of m.rounds) {
      const p = local(b),
        bolt = b.kind === 'bolt'
      if (bolt) glow(p, Math.min(p.length() * 0.11, 1.9), 0xb5edff, 0.82)
      const axis = vec(b.direction)
      if (bolt) {
        // Ionized air stays behind the pulse even when the shooter
        // changes direction. The trail may not extend behind the muzzle.
        const v = s.run.suit.velocity
        const visible = Math.min(b.age * v, v * 0.046, axis.dot(p) - 0.78)
        const head = Math.min(5.7, v * b.age)
        const tip = p.clone().addScaledVector(axis, -head)
        line(p, tip, 0.039, 0xb3ecff, 1.54, 0.013)
        line(p, tip, 0.089, 0x219cff, 0.34, 0.056, true)
        if (visible > head) {
          let last = tip
          for (let k = 1; k <= 7; k++) {
            const t = 1 - (1 - k / 7) ** 1.7
            const next = p.clone().addScaledVector(axis, -(head + (visible - head) * t))
            line(last, next, 0.022, 0x74caff, 0.72 * (1 - (k - 0.5) / 7) ** 1.32)
            last = next
          }
        }
        continue
      }
      missiles.emit(b, p, axis, local, pilot)
    }
    missiles.flush()
    const pulse = pulseFlash(s)
    if (m.trigger || pulse > 0.025) {
      for (const i of [0, 1]) {
        const p = muzzle(pilot, i)
        glow(p, 0.27 * m.extension + 0.66 * pulse, 0x6accff, 0.34 * m.extension + 0.53 * pulse)
        if (pulse > 0.025) {
          const q = bore(pilot, i)
          const age = pulseAge(s)
          expansion(p.clone().addScaledVector(q, 0.094 + age * 12), q, age)
          const life = Math.sqrt(pulse)
          const stem = p.clone().addScaledVector(q, 0.13 + 0.33 * life)
          const end = p.clone().addScaledVector(q, 0.46 + 1.34 * life)
          line(p, stem, 0.021, 0xcaf4ff, 1.61 * life, 0.012)
          line(stem, end, 0.012, 0x87e9ff, 1.13 * life, 0.003, true)
          line(p, end, 0.029, 0x1692ff, 0.47 * life, 0.047, true)
          glow(stem, 0.14 + 0.27 * life, 0x67ddff, 0.61 * life)
          glow(p.clone().addScaledVector(q, 0.089), 0.157 + 0.13 * life, 0xefffff, 1.32 * life)
        }
      }
    }
    if (m.beamEnd) {
      const q = local(m.beamEnd)
      const p = beamExit(pilot, q, collimator)
      line(p, q, beamRadius, 0xfff4d5)
      line(p, q, 0.108, 0x5fa0d3)
      glow(p, 0.79, 0x81ceff)
      for (let j = 1; j < 17; j++) glow(p.clone().lerp(q, j * j * 0.00048), 0.9 + j * 0.141, 0x61aeff, 0.29)
    }
    scatter(s, pilot, density)
    detonate(s, m.blasts, density, fires, m.hazards)
    for (const b of m.blasts) {
      const p = local(b),
        a = b.age,
        r = ignitionSize(b)
      const expansion = 1 - 0.72 * Math.exp(-9 * a)
      if (a < 0.72) glow(p, r * expansion * 3.61, 0xff7121, 0.56 * Math.exp(-a * 4.6))
      if (a < 0.27) glow(p, r * expansion * 1.49, 0xffedbd, 0.76 * Math.exp(-a * 15))
      // Short shutter streaks on incandescent fragments slow under drag,
      // arc earthward, then darken long before the smoke disperses.
      const count = (r > 20 ? 180 : r > 4 ? 35 : 9) * density
      const traveled = (1 - Math.exp(-1.8 * a)) / 1.8
      for (let j = 0; j < count; j++) {
        const u = j * 2.39996 + b.x * 0.013
        const y = 1 - (2 * (j + 0.5)) / count,
          span = Math.sqrt(Math.max(0, 1 - y * y))
        const power = (0.84 + 2.1 * (((j * 23) % 41) / 41) ** 2) * r + 6
        const k = 1 - a * (0.81 + (j % 7) * 0.13)
        if (k <= 0) continue
        const v = sparkDirection.set(Math.cos(u) * span, y, Math.sin(u) * span).multiplyScalar(power)
        const tip = sparkStart.copy(p).addScaledVector(v, traveled)
        tip.y -= 4.905 * a * a
        v.multiplyScalar(Math.exp(-1.8 * a))
        v.y -= 9.81 * a
        const distance = tip.length()
        const width = Math.min(r * 0.00255 + 0.019, distance * 0.002) * k
        line(tip, sparkEnd.copy(tip).addScaledVector(v, -0.025), width, j % 5 ? 0xff7e1a : 0xffdf9c)
        if (r >= 9 && j % 9 === 0) glow(tip, 0.73 + r * 0.021, 0xff5018, 0.82 * k)
      }
    }
    // Give near impacts and missile trails priority in the shared streams.
    formation(s)
    mist.flush()
    flush(time)
  }
}
