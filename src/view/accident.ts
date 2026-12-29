import { siteName, sites } from '../sim/sites'
import * as T from 'three'
import { sequence } from '../sim/campaign'
import { G, clamp, type Flight } from '../sim/flight'
import { deck } from '../sim/swell'
import type { Blast } from '../sim/encounter'
import { combustion, type Fire } from './combustion'
import type { Pilot } from './pilot'
import { aim } from './joint'
import { wristLength } from './suit/limbs'

export function incident(s: Flight) {
  if (s.status !== 'impact') return
  const m = s.mission
  if (s.h <= 0) return 'water'
  if (m?.touchdown !== undefined || m?.reason === 'Deck collision') return 'strike'
  return m?.reason === siteName(s.run.site) + ' lost' ? 'hull' : 'breach'
}

// A camera near the stern keeps the strike site inside the resolved patch
// of ocean. Never change the final pilot position in the tape or telemetry.
export function witness(s: Flight): Flight {
  if (incident(s) !== 'hull') return s
  return { ...s, x: 0, h: sites[s.run.site ?? 0].datum, z: 0, vx: 0, vz: 0, v: 0 }
}

// A pressure hit throws the left shoulder back, then the limbs stream
// out into the relative wind. The plate remains seated on its carrier.
const forwardBend = new T.Vector3(0.38, -0.54, 0.88)
export function recoil(pilot: Pilot, age: number) {
  const kick = Math.sin(age * 12.7) * Math.exp(-age * 5)
  const trail = 1 - Math.exp(-age * 8.4)
  pilot.root.rotation.set(-0.08 + 0.22 * kick, 0, 0.22 + age * 1.12)
  pilot.torso.rotation.set(0.159 - 0.42 * kick, Math.PI + 0.074 + 0.211 * trail, -0.04, 'YXZ')
  pilot.head.rotation.set(0.055 + 0.215 * trail + 0.079 * kick, -0.11 + 0.25 * trail, -0.15)
  pilot.arms[0].rotation.set(-0.173 + 0.72 * kick, -0.42, 0.46 + trail * 0.57)
  pilot.bones[0].rotation.set(-0.81 + 0.26 * trail, 0.19, 0)
  pilot.arms[1].rotation.set(-0.47 - 0.29 * trail, 0.27, -0.53 - 0.31 * kick)
  pilot.bones[1].rotation.set(-0.32 - 0.49 * kick, -0.09, 0)
  pilot.legs[0].rotation.set(-0.375 - 0.92 * trail, 0.08, 0.26)
  pilot.legs[1].rotation.set(0.055 + 0.225 * trail, -0.16, -0.18)
  pilot.bones[5].rotation.set(0.67 + 1.22 * trail, 0, 0)
  pilot.bones[6].rotation.set(0.41 + 0.42 * kick, 0, 0)
  // The pilot reaches across to contain the blown regulator.
  const reach = T.MathUtils.smoothstep(age, 0.052, 0.34)
  const grip = pilot.torso.localToWorld(new T.Vector3(-0.129, 0.172, 0.242))
  aim(pilot.arms[0], pilot.bones[0], grip, wristLength, reach, false, forwardBend)
  const valve = pilot.torso.localToWorld(new T.Vector3(-0.259, 0.251, 0.138))
  const bend = pilot.bones[0].worldToLocal(valve).add(new T.Vector3(0, wristLength, 0))
  const orientation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, -1, 0), bend.normalize())
  for (const hand of pilot.wrists[0]) hand.quaternion.identity().slerp(orientation, reach)
}

export type Fragments = (
  position: T.Vector3,
  velocity: T.Vector3,
  color: T.Color,
  r: number,
  length: number,
) => void

// Hot insulation and splinters tear away from the damaged thruster.
// Integrate airflow drag analytically so pause, seek and live play agree.
export function accidents(scene: T.Scene, noise: T.DataTexture, pilot: Pilot) {
  const group = new T.Group()
  scene.add(group)
  const fire = combustion(group, noise)
  const source = new T.Vector3()
  const stream = new T.Vector3()
  const exhaust = new T.Vector3()
  const velocity = new T.Vector3()
  const p = new T.Vector3()
  const color = new T.Color()
  const fires: Fire[] = []
  const blasts: Blast[] = []
  function fragment(age: number, r: number, shutter: number, heat: number, emit: Fragments) {
    const drag = 3.3
    const decay = Math.exp(-age * drag)
    const integral = (1 - decay) / drag
    const fall = (age - integral) / drag
    p.copy(source)
      .addScaledVector(velocity, integral)
      .addScaledVector(stream, age - integral)
    p.y -= G * fall
    velocity.lerp(stream, 1 - decay)
    velocity.y -= G * integral
    color.setRGB(16 * heat, 5.13 * heat ** 2.5, 1.35 * heat ** 4)
    emit(p, velocity, color, r, r + velocity.length() * shutter)
  }
  return function damage(
    s: Flight,
    age: number,
    time: number,
    light: T.PointLight,
    density: number,
    emit: Fragments,
  ) {
    const kind = incident(s)
    group.visible = kind === 'breach' || kind === 'hull'
    if (!group.visible) return
    const rand = sequence(581)
    fires.length = blasts.length = 0
    if (kind === 'hull') {
      const heave = deck(time, s.run.site).h
      const at = age * 1.61
      const blast = (x: number, z: number, size: number, delay: number) => {
        if (at > delay) blasts.push({ x, h: heave + 4, z, size, age: at - delay })
      }
      blast(-3, 4, 34, 0)
      blast(9, 18, 24, 0.09)
      blast(-11, -10, 28, 0.168)
      blast(-18, 22, 18, 0.314)
      source.set(-6, heave - s.h + 3, -1)
      fires.push({ at: source, scale: 3.51, age: at })
      light.position.copy(source).add(p.set(-8, 6, 0))
      light.intensity = 2800 + 18300 * Math.exp(-2.8 * at)
      stream.set(6, 0, -2)
      for (let i = 0; i < 530 * density; i++) {
        const t = at - 0.446 * rand() ** 2,
          az = rand() * Math.PI * 2,
          lift = 94 * rand(),
          speed = 13 + rand() * 105
        const size = 0.047 + 0.094 * rand(),
          shutter = 0.006 + 0.023 * rand(),
          life = 0.32 + 0.52 * rand()
        if (t < 0 || t >= life) continue
        velocity.set(Math.cos(az) * speed, lift, Math.sin(az) * speed)
        fragment(t, size, shutter, 1 - t / life, emit)
      }
    } else {
      pilot.torso.localToWorld(source.set(-0.211, 0.27, -0.086))
      const speed = Math.hypot(s.v, s.vx, s.vz)
      stream.set(10.9, clamp(4 + s.v * 0.04, 0, 10), clamp(3 + speed * 0.07, 4, 19))
      fires.push({ at: source, scale: 0.068, velocity: exhaust.copy(stream).multiplyScalar(-0.37), age })
      light.position.copy(source).add(velocity.set(0.086, 0.123, -0.22))
      light.intensity = 0.6 + 4.5 * Math.exp(-10 * age) + 0.157 * Math.sin(119 * age)
      for (let i = 0; i < 390 * density; i++) {
        const t = age - 0.449 * rand(),
          az = rand() * Math.PI * 2,
          speed = 1.5 + rand() * 9,
          lift = rand() * 12.8
        const size = 0.00092 + 0.00201 * rand(),
          shutter = 0.0011 + 0.0034 * rand(),
          life = 0.139 + 0.39 * rand()
        if (t < 0 || t >= life) continue
        velocity.set(0.74 + Math.cos(az) * speed, lift - 3.14, Math.sin(az) * speed)
        fragment(t, size, shutter, 1 - t / life, emit)
      }
    }
    fire(s, blasts, density, fires)
  }
}
