import * as T from 'three'
import { soundSpeed } from '../sim/air'
import { clamp, DRIFT_DAMPING, STEP, trimJets, type Flight } from '../sim/flight'
import type { Fragments } from './accident'
import { launchEye } from './docking'
import type { Pilot } from './pilot'
import { sonicMist, type vaporBatch } from './vapor'

const cuts = 16
export const wakeBudget = 2 * (cuts + 1)
const smooth = T.MathUtils.smoothstep
const strand = Array.from({ length: cuts }, (_, k) => {
  const u = (k + 1) / cuts
  const t = u * (0.39 + 0.61 * u)
  return {
    t,
    flare: smooth(t, 0.032, 0.104) * (1 - smooth(t, 0.12, 0.355)),
    radius: 0.21 * t + 0.188 * (1 - Math.exp(-12 * t)),
  }
})

// The two half-shells shed counter-rotating wakes. Trace each strand
// backwards in the air mass so a seek or a missed frame never leaves a
// gap. The streamers thin out as the stabilisers unload and jaws open.
export function slipstream(pilot: Pilot, mist: Pick<ReturnType<typeof vaporBatch>, 'segment'>) {
  const mouth = new T.Vector3(),
    origin = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3()
  const span = new T.Vector3(),
    cross = new T.Vector3()
  const axis = new T.Vector3(),
    glint = new T.Color(5.1, 2.27, 0.46)
  return (s: Flight, emit: Fragments) => {
    const time = s.ticks * STEP
    for (const p of s.parts) {
      if (p.locked || p.h <= 0 || p.v < 1) continue
      const part = pilot.parts[p.id]
      const d = part.position.length()
      const lift = smooth(d, 4.8, 10.4) * (1 - smooth(d, 110, 198))
      if (!lift) continue
      const jets = trimJets(s, p)
      const length = clamp(p.v * 0.207, 5, 19)
      const compression = sonicMist(Math.hypot(p.vx, p.v, p.vz) / soundSpeed(p.h))
      span.set(1, 0, 0).applyQuaternion(part.quaternion)
      cross.set(0, 1, 0).applyQuaternion(part.quaternion)
      for (let j = 0; j < 2; j++) {
        launchEye(part, p.id, j, mouth)
        origin.subVectors(mouth, part.position)
        a.copy(mouth)
        const side = j ? 1 : -1
        if (jets) {
          // Opposed jets supply a couple, with zero net force.
          axis.copy(cross).multiplyScalar(-side * jets.spin * 0.147)
          const power = lift * Math.min(1, axis.length() / 13)
          if (power > 0.06) {
            axis.normalize()
            const half = 0.057 * power
            emit(b.copy(mouth).addScaledVector(axis, half), axis, glint, 0.019 * Math.sqrt(power), half)
            mist.segment(mouth, b.copy(mouth).addScaledVector(axis, 4.3 * half), 0.143, 0.16 * power)
          }
        }
        for (const { t, flare, radius } of strand) {
          const rise = t * length,
            age = rise / p.v
          const oscillation = 8.8 * t + 2.1 * p.id - time * 4.6
          const eddy = Math.sin(17.45 * t + side * 0.91 - time * 8.1 + p.id)
          const theta = -p.angularRate * age + side * (0.23 * eddy + 1.5 * t)
          // Condensation blooms clear of the eye. Keep the two roots
          // distinct so an approaching pilot can see the latches.
          const ice = compression * flare
          const spread = side * (radius + 0.129 * ice)
          const drift = Math.expm1(DRIFT_DAMPING * age) / DRIFT_DAMPING
          b.copy(mouth).addScaledVector(origin, -t * t)
          b.addScaledVector(span, spread * Math.cos(theta)).addScaledVector(cross, spread * Math.sin(theta))
          b.x += (0.36 * Math.sin(oscillation) + 0.27 * t * eddy) * t - p.vx * drift
          b.y += rise
          b.z +=
            (0.33 * Math.cos(oscillation) + 0.27 * t * Math.cos(oscillation * 1.91 + side)) * t + p.vz * drift
          const width = 0.144 + 0.83 * t + (2.26 + 0.84 * eddy) * t * t
          const strength = lift * (0.257 + 0.073 * eddy + 0.031 * Math.sin(oscillation)) * (1 - t) ** 2
          mist.segment(a, b, width + 0.166 * ice, strength * (1 + 0.38 * ice))
          a.copy(b)
        }
      }
    }
  }
}
