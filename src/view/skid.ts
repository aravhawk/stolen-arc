import * as T from 'three'
import { sequence } from '../sim/campaign'
import { clamp, G, SAFE } from '../sim/flight'
import type { Pilot } from './pilot'
import type { vaporBatch } from './vapor'

function excessEnergy(speed: number) {
  return clamp((speed * speed - SAFE * SAFE) / 240, 0, 1.8)
}
export function skidHeat(speed: number, time: number) {
  return speed > SAFE && time >= 0 ? excessEnergy(speed) * Math.exp(-time * 8.1) : 0
}

// Steel fragments from each sole have a short initial hot phase and
// cool as they fall. Evaluate from impact time so seeking can reconstruct
// the same trajectory without keeping a second particle history.
export function deckStrike(pilot: Pilot, vapor: ReturnType<typeof vaporBatch>) {
  const foot = [new T.Vector3(), new T.Vector3()]
  const tilt = new T.Quaternion()
  const p = new T.Vector3(),
    velocity = new T.Vector3()
  const incandescence = new T.Color()
  return function strike(
    time: number,
    impactSpeed: number,
    density: number,
    light: T.PointLight,
    emit: (p: T.Vector3, v: T.Vector3, color: T.Color, r: number, length: number) => void,
  ) {
    const energy = excessEnergy(impactSpeed)
    if (energy <= 0 || time < 0 || time > 2.4) return
    const rand = sequence(7453)
    const power = Math.sqrt(energy)
    tilt.copy(pilot.root.quaternion)
    for (let i = 0; i < 2; i++) {
      pilot.ankles[i][0].localToWorld(foot[i].set(0, -0.113, 0.025))
    }
    light.position.lerpVectors(foot[0], foot[1], 0.64)
    light.position.y += 0.21
    light.position.z -= 0.29
    light.intensity = 8.6 * skidHeat(impactSpeed, time)
    for (let i = 0; i < 58 * density; i++) {
      const age = Math.max(0, time - 0.13 * rand())
      const t = 2 * Math.PI * rand()
      const distance = (0.18 + 1.83 * age) * (0.55 + 0.7 * rand())
      p.set(distance * Math.cos(t) + age * 0.86, age * (0.15 + rand() * 0.58), distance * Math.sin(t))
        .applyQuaternion(tilt)
        .add(foot[i & 1])
      vapor.add(p.x, p.y, p.z, 0.26 + age * 1.45, Math.min(0.164, power * 0.126) * Math.exp(-age * 2.3))
    }
    if (time > 0.64) return
    for (let i = 0; i < 358 * density * Math.min(1, power); i++) {
      const angle = 2 * Math.PI * rand()
      const age = time - 0.145 * rand() ** 2
      const speed = power * (2.6 + 10.5 * rand())
      const lift = power * (0.79 + 4.8 * rand() ** 2)
      const life = 0.12 + 0.36 * rand()
      const thickness = 0.0014 + 0.0027 * rand()
      const exposure = 0.0023 + 0.008 * rand()
      const height = age * (lift - 0.5 * G * age)
      if (age < 0 || age >= life || height < 0) continue
      const dx = Math.cos(angle),
        dz = Math.sin(angle)
      const r = 0.092 + speed * age
      p.set(dx * r, height, dz * r)
        .applyQuaternion(tilt)
        .add(foot[i & 1])
      velocity.set(dx * speed, lift - G * age, dz * speed).applyQuaternion(tilt)
      const heat = 1 - age / life
      incandescence.setRGB(16 * heat, 6.2 * heat ** 2, 1.6 * heat ** 4)
      emit(p, velocity, incandescence, thickness * Math.sqrt(heat), 0.5 * speed * exposure)
    }
  }
}
