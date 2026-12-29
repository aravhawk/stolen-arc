import { writePrefix } from './batches'
import * as T from 'three'
import { sequence } from '../sim/campaign'
import { G, STEP, type Flight } from '../sim/flight'
import { thighEye } from './suit/thigh'
import { shoulderEye } from './suit/shoulder'
import { faceAge } from '../sim/flight'
import { guideContact } from './suit/helmet'
import { contactShoe } from './suit/windings'
import { launchEye } from './docking'
import vertexShader from './shaders/filings.vert.glsl?raw'
import fragmentShader from './shaders/filings.frag.glsl?raw'

// Measure from the cable eye to the outer skin along its exit axis.
// The face contacts discharge right at the tip. Chest feeds stand proud of the rim.
class Contact {
  readonly surface = new T.Vector4()
  readonly light = new T.Vector3()
  private readonly eye = new T.Vector3()
  private readonly normal = new T.Vector3()
  readonly axis = new T.Vector3()
  private depth = 0
  private socket!: T.Object3D

  bind(part: T.Object3D, id: number, side: number, point: T.Vector3, guide: boolean) {
    this.socket = part
    part.worldToLocal(this.eye.copy(point))
    if (guide) {
      this.normal.set(0, 0, 1)
      this.depth = 0
    } else if (id < 2) {
      this.normal.copy(this.eye).setY(0).normalize()
      this.depth = 0.014
    } else if (id === 2 || id === 3) {
      this.normal.set(0, 0, id === 2 ? -1 : 1)
      this.depth = id === 2 ? 0.05619 : 0
    } else {
      this.normal.set(side, 0, 0)
      this.depth = id === 4 ? 0.0011 : 0.0142
    }
  }

  project(key: number, throwDistance: number) {
    this.socket.localToWorld(this.light.copy(this.eye))
    this.axis.copy(this.normal).transformDirection(this.socket.matrixWorld)
    this.light.addScaledVector(this.axis, this.depth + 0.0026)
    this.surface.set(this.light.x, this.light.y, this.light.z, key)
    this.light.addScaledVector(this.axis, throwDistance)
  }
}

// Multiple emitters can share a frame if several locks complete together.
// Fastening uses deterministic per-contact scatter, independent of draw rate.
const capacity = 768
export function filings(scene: T.Scene) {
  const mesh = new T.InstancedBufferGeometry()
  const quad = new T.PlaneGeometry(2, 2)
  mesh.setAttribute('position', quad.attributes.position)
  mesh.setIndex(quad.index)
  function field(name: string) {
    const buf = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    buf.setUsage(T.DynamicDrawUsage)
    mesh.setAttribute(name, buf)
    return buf
  }
  const seat = field('seat'),
    force = field('impulse'),
    current = field('current')
  const contacts = [new Contact(), new Contact()]
  const previous = new Contact()
  const clock = { value: 0 },
    viewport = { value: new T.Vector4() }
  const points = new T.Mesh(
    mesh,
    new T.ShaderMaterial({
      uniforms: {
        terminal: { value: contacts.map((contact) => contact.surface) },
        clock,
        viewport,
        gravity: { value: G },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  points.frustumCulled = false
  points.onBeforeRender = (renderer) => renderer.getCurrentViewport(viewport.value)
  points.visible = false
  mesh.instanceCount = 0
  scene.add(points)
  let cursor = 0,
    until = 0,
    last = -1,
    guideAt = -1,
    flashed = false,
    peak = 0,
    pair = 0,
    spread = 0,
    rebounds = 0
  const center = new T.Vector3(),
    origin = new T.Vector3(),
    velocity = new T.Vector3()
  const rebound = new T.Vector3(),
    drift = new T.Vector3()
  function spray(
    part: T.Group,
    id: number,
    n: number,
    seed: number,
    age: number,
    s?: Flight,
    support?: T.Group,
    guide = false,
  ) {
    if (clock.value >= until) cursor = 0
    const random = sequence(seed)
    const at = clock.value - age
    const compression = s ? T.MathUtils.clamp((s.parts[id].coupling!.closing / 10) ** 2, 0.34, 1.36) : 1.33
    // Several catches can be rebuilt in one draw. Keep the light on
    // the latest contact while the preceding showers continue to fly.
    const newest = at >= last
    const key = guide ? 8 : id + 1
    const load = Math.sqrt(compression)
    if (newest) {
      pair = s ? key : 0
      last = at
      const spine = id === 2 || id === 3
      // The final pin discharge lights the gold, even between two live jets.
      const arc = guide && flashed
      spread = arc ? 0.033 : spine ? 0.034 : 0.018
      peak = s ? load * (arc ? 0.154 : guide ? 0.013 : spine ? 0.069 : 0.025) : 0.137
    }
    part.getWorldPosition(center)
    drift.set(0, 0, 0)
    if (s) drift.set(s.airflow.vx - s.vx, s.v, s.vz - s.airflow.vz)
    if (newest && !s) rebound.copy(center)
    // The two higher-current contacts take the light. Share the spark
    // budget across the other sockets as the shoulder or thigh seats.
    const emitters = support ? (id >= 5 ? 4 : 3) : 2
    for (let j = 0; j < emitters; j++) {
      const mount = j >= 2 ? support : undefined
      const sign = mount && id < 5 ? (id ? -1 : 1) : j % 2 ? 1 : -1
      const pin = guide ? part.children[j].getObjectByName('visor pin') : undefined
      if (mount) mount.localToWorld(id >= 5 ? thighEye(id, j - 2, origin) : shoulderEye(id, origin))
      else if (!s) origin.copy(center)
      else if (id === 3) part.localToWorld(contactShoe(origin, sign))
      else if (pin) pin.localToWorld(origin.set(0, 0, 0.004))
      else launchEye(part, id, j, origin)
      const contact = s && !mount ? (newest ? contacts[j] : previous) : undefined
      if (contact) {
        contact.bind(pin ?? part, id, sign, origin, guide)
        // Free filings leave at the skin. The translating guides
        // discharge directly from the two sliding tips.
        if (!guide) {
          contact.project(key, 0)
          origin.copy(contact.light)
        }
      }
      for (let i = j; i < n; i += emitters) {
        const k = cursor++ % capacity
        const timing = at + random() ** 1.63 * (guide ? 0.0095 : 0.033)
        // The small sliding pins shed lighter flecks. They leave faster,
        // follow the wind sooner and cool quickly as the main seal takes load.
        const life = guide ? 0.014 + 0.191 * random() ** 3.2 : 0.049 + 0.199 * random() ** 1.91
        const tau = guide ? 0.059 + life * (0.27 + 0.89 * random()) : 0.067 + life * (0.4 + 1.16 * random())
        const speed = guide ? 2.23 * (1 - (0.34 * life) / 0.191) : 1
        const strength = speed * (1.73 + random() ** 1.53 * 7.06) * load
        velocity
          .set(sign * (0.176 + random()), random() * 1.76 - 0.74, (random() - 0.51) * 1.45)
          .transformDirection((mount ?? part).matrixWorld)
          .multiplyScalar(strength)
        if (contact && !guide) {
          const axial = velocity.dot(contact.axis)
          const exit = 0.69 * (0.32 * strength + Math.abs(axial))
          velocity.addScaledVector(contact.axis, exit - axial).multiplyScalar(1.09)
        }
        // Reserve the first sample on each power terminal for the
        // moving arc. Consume the same random values on a seek.
        if (s && i < 2) {
          const pulse = guide ? 0.034 : 0.043
          seat.setXYZW(k, origin.x, origin.y, origin.z, at)
          force.setXYZW(k, load * (guide ? 0.65 : 1), key, 0, -1 - j)
          current.setXYZW(k, drift.x, drift.y, drift.z, pulse)
          until = Math.max(until, at + pulse)
        } else {
          seat.setXYZW(k, origin.x, origin.y, origin.z, timing)
          force.setXYZW(k, velocity.x, velocity.y, velocity.z, tau)
          current.setXYZW(k, drift.x, drift.y, drift.z, life)
          until = Math.max(until, timing + life)
        }
      }
    }
    mesh.instanceCount = Math.min(capacity, cursor)
    writePrefix(seat, mesh.instanceCount)
    writePrefix(force, mesh.instanceCount)
    writePrefix(current, mesh.instanceCount)
  }
  return {
    reset() {
      points.visible = false
      clock.value = cursor = until = rebounds = mesh.instanceCount = 0
      guideAt = -1
      flashed = false
      pair = 0
      last = -1
    },
    advance(dt: number) {
      clock.value += dt
    },
    interlock(helmet: T.Group, s: Flight, density: number) {
      const age = faceAge(s)
      if (flashed || age < -0.00001 || age > 0.055) return
      flashed = true
      spray(
        helmet,
        4,
        Math.round(49 * density),
        s.run.seed ^ (s.parts[4].coupling!.at * 8 + 9),
        Math.max(0, age),
        s,
        undefined,
        true,
      )
    },
    guide(helmet: T.Group, s: Flight, density: number) {
      const hit = s.parts[4].coupling
      if (!hit || guideAt === hit.at) return
      // The pins carry current before the pressure seal bottoms out.
      // Backdate a late frame, and never retrigger on a render-only tick.
      const elapsed = (s.ticks - hit.at) * STEP
      const age = elapsed - hit.duration * guideContact
      if (age < 0 || elapsed >= hit.duration) return
      guideAt = hit.at
      spray(helmet, 4, Math.round(33 * density), s.run.seed ^ (hit.at * 8 + 7), age, s, undefined, true)
    },
    seat(part: T.Group, s: Flight, id: number, density: number, support?: T.Group) {
      const hit = s.parts[id].coupling!
      const age = Math.max(0, (s.ticks - hit.at) * STEP - hit.duration)
      spray(part, id, Math.round(74 * density), s.run.seed ^ (hit.at * 8 + id), age, s, support)
    },
    bounce(part: T.Group, id: number, density: number) {
      spray(part, id, Math.round(53 * density), 85 ^ (rebounds++ * 8 + id), 0)
    },
    expose(flash: T.PointLight, spare?: T.PointLight, viewer?: T.Vector3) {
      points.visible = until > clock.value
      const age = clock.value - last
      if (!points.visible || age >= 0.093) return
      const power = peak * Math.exp(-age * (pair ? 50 : 47))
      const [left, right] = contacts
      if (pair) {
        left.project(pair, spread)
        right.project(pair, spread)
      }
      if (flash.intensity >= power) return
      // Jets and weapons keep their light. If it is free, the second
      // contact gets a reflection too. Otherwise light the near side.
      flash.position.copy(pair ? left.light : rebound)
      flash.color.set(pair === 8 && flashed ? 0x88ebff : 0xffb66e)
      flash.intensity = power
      if (!pair) return
      if (spare && !spare.intensity) {
        spare.position.copy(right.light)
        spare.color.copy(flash.color)
        spare.intensity = power
      } else if (viewer && viewer.distanceToSquared(right.light) < viewer.distanceToSquared(left.light)) {
        flash.position.copy(right.light)
      }
    },
  }
}
