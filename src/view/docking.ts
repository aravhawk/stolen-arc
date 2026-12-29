import * as T from 'three'
import { alignment, clamp, PAYOUT, PROBE, SEAT, reel, relative, STEP, type Flight } from '../sim/flight'
import { detent } from './faceLock'
import { wristEye } from './suit/limbs'
import { wristGuide, shoulderGuide } from './suit/bridle'
import { bootGuide, bootPlane, shinEye } from './suit/ankle'
import { leaders } from './leaders'
import { helmetEye, overhead, visorGuide } from './suit/guide'
import { thighEye } from './suit/thigh'
import { approachShell, shellGuide, rackEye, chestEye } from './suit/harness'
import type { Pilot } from './pilot'

const face = new T.Vector3(0, 0, 1)
const inverse = new T.Quaternion()
const identity = new T.Quaternion()

// Paired eyes on each liner and the corresponding inner jaw, in metres
// from the moving joint. Both fairleads turn with the pilot in a bank.
// The first two modules use the shaped sockets in the forearm.
const eyes = [rackEye, chestEye, helmetEye, shinEye, shinEye]

// Both the launch plume and the cable ferrule leave the translating
// half of the shell, never the unarticulated centre of its bearing.
export function launchEye(part: T.Group, id: number, jaw: number, point: T.Vector3) {
  if (id < 2) return part.children[jaw].localToWorld(wristEye(id, jaw, point))
  const bearing = eyes[id - 2]
  return part.children[jaw].localToWorld(point.set(jaw ? bearing[3] : -bearing[3], bearing[4], bearing[5]))
}

// Moving components share the pilot's rigid skin with their seated halves.
// A short pair of braided leaders trails each approaching eye. Both ends
// follow the simulated line and animated socket, including through a roll.
export function docking(scene: T.Scene, pilot: Pilot) {
  const clips = pilot.parts.map(() => ({
    fired: false,
    origin: new T.Vector3(),
    loft: new T.Vector3(),
    q: new T.Quaternion(),
  }))
  const point = new T.Vector3(),
    socket = new T.Vector3(),
    tip = new T.Vector3(),
    target = new T.Quaternion()
  const shell = shellGuide()
  const guide = visorGuide()
  const ankle = bootGuide()
  const hand = wristGuide()
  const strap = shoulderGuide()
  const cables = leaders(scene, clips.length * 2 + pilot.shoulders.length + pilot.covers.length * 2)
  function reset() {
    clips.forEach((clip, i) => {
      clip.fired = false
      pilot.clamp(i, 10)
      scene.add(pilot.parts[i])
    })
    cables.flush()
  }
  function coast(s: Flight) {
    for (const p of s.parts)
      if (!p.locked && p.h > 0) {
        pilot.parts[p.id].position.set(p.x - s.x, p.h - s.h, s.z - p.z)
      }
  }
  function kick(s: Flight) {
    for (const p of s.parts) {
      const c = p.coupling
      if (!c) continue
      const age = (s.ticks - c.at) * STEP - c.duration
      if (age < 0 || age >= 0.46) continue
      const m = s.mission
      // The back and breastplate load the whole airframe. The wrist
      // and rail servos reject the residual kick as their bores align.
      const spine = p.id === 2 || p.id === 3
      const weapon = p.id < 4 && m ? T.MathUtils.smoothstep(m.extension, 0, 0.91) : 0
      const rail = spine && m ? (m.reload ? 1 : T.MathUtils.smoothstep(m.railTravel, 0, 0.74)) : 0
      const torque = (spine ? 0.081 : 0.21) * (1 - weapon) * (1 - rail)
      pilot.bones[p.id].rotation.x += torque * Math.sin(age * 39) * Math.exp(-age * 12)
    }
  }
  function draw(s: Flight, menu: boolean, onSeat: (id: number) => void) {
    for (const p of s.parts) {
      const i = p.id,
        part = pilot.parts[i],
        joint = pilot.bones[i],
        clip = clips[i]
      const c = menu ? undefined : p.coupling
      const progress = reel(p, s.ticks)
      const hold = i === 4 && c ? detent(s) : 0
      // Only the assembled skin covers the liner. Avoid drawing thousands
      // of hidden joints and fittings throughout combat and recovery.
      const liner = pilot.liners[i]
      if (liner) liner.visible = !menu && (!p.locked || progress < 1)
      if (i === 3 && liner) liner.position.z = 0
      part.visible = menu || p.locked || p.h > 0
      if (!part.visible) continue
      if (!menu && !p.locked) {
        const r = relative(s, p)
        part.position.set(r.x, -r.y, -r.z)
        // Spin about the capture eye. Bank and precession change its
        // axis, never the phase of the spin. Fractional Euler turns
        // would jump when the simulated bearing wraps through ±π.
        const phase = p.tumble + i * 1.27
        const cant = i < 2 ? 0.85 : i >= 5 ? 2 : i === 4 ? 0.68 : 1.23
        part.rotation.set(cant + 0.47 * Math.cos(phase), Math.PI + 0.74 * Math.sin(phase), 0, 'YXZ')
        const acquire = p.cooldown ? 0 : clamp((15 - r.distance) / 8, 0, 1)
        if (acquire) {
          joint.getWorldQuaternion(target)
          target.multiply(clip.q.setFromAxisAngle(face, alignment(s, p) - p.tumble))
          part.quaternion.slerp(target, acquire)
        }
        part.rotateZ(p.tumble)
        pilot.clamp(i, 0.28 * (1 - acquire), false)
        if (!acquire) continue
      } else {
        if (part.parent !== joint) {
          joint.add(part)
          part.scale.setScalar(1)
          if (c) {
            const frame = i < 2 ? pilot.torso : joint
            frame.worldToLocal(clip.origin.set(c.x, c.y, c.z))
            if (i >= 5) clip.loft.copy(clip.origin).applyQuaternion(joint.quaternion).add(joint.position)
            clip.q.setFromAxisAngle(face, alignment(s, p))
          }
        }
        if (!c || progress >= 1) {
          if (hold) pilot.helmetStroke(1, hold)
          else pilot.clamp(i, 1)
          part.position.set(0, 0, 0)
          part.quaternion.identity()
          if (c && !clip.fired) {
            clip.fired = true
            if ((s.ticks - c.at) * STEP - c.duration < 0.16) {
              onSeat(i)
            }
          }
          continue
        }
        // The fairlead pulls each open clamp outside the body before
        // lowering it onto the bearing. Both end velocities stay intact.
        // Haul the open shell over the joint first. Leave a short dwell
        // at the end of travel for the jaws to clamp against the liner.
        const stroke = ((s.ticks - c.at) * STEP) / c.duration
        if (i >= 5) {
          approachBoot(pilot, i, clip.loft, clip.q, stroke, progress)
        } else if (i < 2) {
          approachHand(pilot, i, clip.origin, clip.q, stroke, progress)
        } else if (i === 4) {
          approachHelmet(part, clip.origin, clip.q, stroke, progress, pilot, hold)
        } else {
          approachShell(part, i, clip.origin, stroke, progress, p.winch, liner)
          part.quaternion.slerpQuaternions(
            clip.q,
            identity,
            progress + (1 - progress) * T.MathUtils.smoothstep(stroke, 0.38, 0.661),
          )
          pilot.clamp(i, 0.12 + 0.16 * clamp((stroke - 0.636) / 0.364, 0, 1))
        }
      }
      // The shin and torso winches measure capture at the pilot origin.
      // Paying out from the moving joint instead would leave a gap
      // for the free end to jump on the tick that it latches.
      part.getWorldPosition(point)
      const boot = i >= 5
      const originEye = boot || i === 2 || i === 3
      const separation = originEye ? point.length() : point.distanceTo(joint.getWorldPosition(socket))
      const reach = originEye ? PROBE + SEAT : PROBE
      const extension = c ? 1 : Math.min(1, reach / separation) * clamp((PAYOUT - separation) * 0.24, 0, 1)
      if (!extension) continue
      const stroke = c ? ((s.ticks - c.at) * STEP) / c.duration : 0
      if (i < 2 || boot) {
        const path = boot ? ankle : hand
        const origin = c ? (boot ? clip.loft : clip.origin) : undefined
        for (let j = 0; j < 2; j++) {
          const lead = path(pilot, i, j, extension, stroke, origin)
          if (lead) cables.curved(lead)
        }
        continue
      }
      if (i === 4) {
        const rear = c ? overhead(clip.origin) : undefined
        for (let j = 0; j < 2; j++) {
          const path = guide(joint, part, j, extension, rear)
          if (path) cables.curved(path)
        }
        continue
      }
      for (let j = 0; j < 2; j++) {
        const path = shell(pilot, i, j, extension, stroke, p.winch, c ? clip.origin : undefined)
        if (path) cables.curved(path)
      }
    }
    for (let i = 0; i < 2; i++) {
      const p = s.parts[i],
        part = pilot.parts[i]
      const seated = menu || (p.locked && reel(p, s.ticks) >= 1)
      shoulderPlate(pilot, i, s, seated, clips[i].origin)
      transferThigh(pilot, i, s, menu, clips[5 + i].loft)
      const id = i + 5,
        hook = s.parts[id].coupling
      if (!menu && hook && pilot.covers[i][0].visible) {
        const stroke = ((s.ticks - hook.at) * STEP) / hook.duration
        // Fire across the last gap once both eyes face the hip. The
        // shallow pockets in the sliders accept just 3 mm of ferrule.
        const extension = T.MathUtils.smoothstep(stroke, 0.615, 0.77)
        if (extension > 0)
          for (let j = 0; j < 2; j++) {
            thighEye(id, j, socket)
            pilot.covers[i][j].localToWorld(point.copy(socket))
            pilot.legs[i].localToWorld(socket)
            cables.draw(point, tip.lerpVectors(point, socket, extension), 0.003)
          }
      }
      // The shoulder line fires after the plate rolls off the outside
      // jaw. It keeps pulling while the elbow is already in the cuff.
      const latch = p.coupling
      if (seated || !part.visible || !latch) continue
      const extension = T.MathUtils.smoothstep(((s.ticks - latch.at) * STEP) / latch.duration, 0.433, 0.574)
      if (!extension) continue
      const yoke = strap(pilot, i, extension)
      if (yoke) cables.curved(yoke)
    }
    cables.flush()
  }
  return { reset, kick, draw, coast }
}

function approachBoot(
  pilot: Pilot,
  i: number,
  hip: T.Vector3,
  q: T.Quaternion,
  stroke: number,
  progress: number,
) {
  const part = pilot.parts[i]
  const smooth = T.MathUtils.smoothstep
  // The shin can pivot by more than a radian in the slipstream. Reel
  // toward the knee in thigh space to keep the boot outside the torso.
  const knee = pilot.bones[i]
  const approach = smooth(stroke, 0.25, 0.67)
  const k = progress + (1 - progress) * approach
  const front = hip.z > bootPlane
  const arc = smooth(stroke, 0.093, 0.418) * (1 - smooth(stroke, 0.464, 0.78))
  const guide = smooth(stroke, 0.267, 0.671) * (1 - smooth(stroke, 0.649, 0.833))
  // A catch across the body needs the larger orbit.
  const margin = 1 - smooth(Math.abs(hip.z), 0.32, 2.6)
  part.position
    .copy(hip)
    .sub(knee.position)
    .multiplyScalar(1 - k)
  part.position.z += (front ? 0.639 + 0.665 * margin : -1.06) * arc
  part.position.y -= (front ? 0.136 : 0.477) * arc
  // Align the gap with the shin before drawing the last stretch
  // through it. The halves close around the ankle at rest.
  part.position.applyQuaternion(inverse.copy(knee.quaternion).invert())
  part.position.z += (front ? 0.35 : -0.414) * guide
  part.position.y -= (front ? 0.094 : 0.346) * guide
  part.quaternion.slerpQuaternions(q, identity, k)
  pilot.bootStroke(i, stroke)
}

// The shell must reach the front of the neck before it can come
// back along the two ear guides. Spread the jaws past the skull for
// this pass, then take their last few millimetres under spring load.
function approachHelmet(
  part: T.Group,
  origin: T.Vector3,
  initial: T.Quaternion,
  stroke: number,
  progress: number,
  pilot: Pilot,
  hold: number,
) {
  const smooth = T.MathUtils.smoothstep
  const k = progress + (1 - progress) * smooth(stroke, 0.09, 0.515)
  const lead = smooth(stroke, 0.011, 0.382) * (1 - smooth(stroke, 0.45, 0.663))
  const rise = 0.149,
    slack = 0.547
  part.position.copy(origin).multiplyScalar(1 - k)
  part.quaternion.slerpQuaternions(initial, identity, k)
  part.rotateX(0.185 * lead)
  if (overhead(origin)) {
    // The direct line from astern crosses the arms. Swing the open
    // ring over the head in the plane of the catch, tightening its
    // radius until it meets the same axial approach as a front pickup.
    const start = Math.atan2(origin.z, origin.y)
    const passage = smooth(stroke, 0.003, 0.449)
    const angle = T.MathUtils.lerp(start, Math.atan2(slack, rise), passage)
    const haul = progress + (1 - progress) * smooth(stroke, 0, 0.33)
    const radius = T.MathUtils.lerp(Math.hypot(origin.z, origin.y), Math.hypot(rise, slack) * lead, haul)
    part.position.y = radius * Math.cos(angle)
    part.position.z = radius * Math.sin(angle)
  } else {
    // Side catches roll the nearer jaw around the glove. Remove the
    // roll before the two helmet halves reach the seal.
    const side = origin.x < 0 ? -1 : 1
    const wrap = 1 - smooth(origin.z, -1.45, 0.28)
    const outside = smooth(stroke, 0.008, 0.334) * (1 - smooth(stroke, 0.335, 0.549)) * wrap
    const lateral = smooth(Math.abs(origin.x), 0.11, 1.25) * (1 - wrap)
    const bend = smooth(stroke, 0.018, 0.367) * (1 - smooth(stroke, 0.367, 0.551)) * lateral
    part.position.x += side * (0.836 * outside + 0.68 * bend)
    part.position.y += rise * lead + 0.269 * outside + 0.07 * bend
    part.position.z += slack * lead + 0.526 * outside + 0.11 * bend
    part.rotateZ(side * 0.218 * bend)
    part.rotateY(side * 0.96 * smooth(stroke, 0.015, 0.325) * (1 - smooth(stroke, 0.325, 0.525)) * lateral)
  }
  pilot.helmetStroke(stroke, hold)
}

// Hold the side of the catch in torso space. A crossing from the far
// shoulder needs more travel around the pilot before the elbow aligns.
// The last leg runs along the forearm, with the fingers inside the gap.
function approachHand(
  pilot: Pilot,
  id: number,
  origin: T.Vector3,
  initial: T.Quaternion,
  stroke: number,
  progress: number,
) {
  const ease = T.MathUtils.smoothstep
  const side = id ? -1 : 1,
    front = origin.z < 0 ? -1 : 1
  const crossing = ease(-side * origin.x, -0.64, 2.9)
  const k = progress + (1 - progress) * ease(stroke, 0.015, 0.567 + 0.164 * crossing)
  const bend = ease(stroke, 0.021, 0.327) * (1 - ease(stroke, 0.37, 0.656))
  const outside = ease(stroke, 0.119, 0.484) * (1 - ease(stroke, 0.49, 0.713))
  const reach = ease(stroke, 0.409, 0.611) * (1 - ease(stroke, 0.632, 0.793))
  const part = pilot.parts[id],
    arm = pilot.arms[id],
    elbow = pilot.bones[id]
  part.position
    .copy(origin)
    .sub(arm.position)
    .multiplyScalar(1 - k)
  part.position.x += side * 0.445 * outside
  part.position.z += front * (1.22 - 0.54 * ease(Math.abs(origin.z), 0, 2.9)) * bend
  part.position.applyQuaternion(inverse.copy(arm.quaternion).invert())
  part.position.addScaledVector(elbow.position, k - 1)
  part.position.applyQuaternion(inverse.copy(elbow.quaternion).invert())
  part.position.y -= 0.46 * reach
  part.quaternion.slerpQuaternions(initial, identity, k)
  pilot.armStroke(id, stroke)
}

// The shoulder cover nests on the outside jaw. Resolve both bearings
// in upper-arm space so the two modules can take separate paths while
// the pilot banks, without accumulating frame-dependent transforms.
function shoulderPlate(pilot: Pilot, i: number, s: Flight, seated: boolean, origin: T.Vector3) {
  const pad = pilot.shoulders[i],
    shoulder = pilot.arms[i]
  const p = s.parts[i]
  const c = p.coupling
  if (seated) {
    if (!pad.visible) return
    pilot.seatShoulder(i, true)
    pad.visible = false
    if (pad.parent !== shoulder) shoulder.add(pad)
    pad.position.set(0, 0, 0)
    pad.quaternion.identity()
    return
  }
  if (!pad.visible) {
    pilot.seatShoulder(i, false)
    pad.visible = true
  }
  const part = pilot.parts[i],
    jaw = part.children[1 - i]
  const side = i ? -1 : 1
  pad.position.set(0.003 * side, -0.08, 0)
  pad.quaternion.identity()
  if (!p.locked || !c) {
    if (pad.parent !== jaw) jaw.add(pad)
    return
  }
  if (pad.parent !== shoulder) shoulder.add(pad)
  const elbow = pilot.bones[i]
  const stroke = ((s.ticks - c.at) * STEP) / c.duration
  const smooth = T.MathUtils.smoothstep
  const open = smooth(stroke, 0.17, 0.49)
  const lift = open * (1 - smooth(stroke, 0.72, 0.99))
  const transfer = smooth(stroke, 0.33, 0.79)
  // Pop free of the outer catch before the wrist turns under the line.
  pad.position.x += side * 0.126 * smooth(stroke, 0.055, 0.32) * (1 - smooth(stroke, 0.31, 0.522))
  pad.position
    .applyQuaternion(jaw.quaternion)
    .add(jaw.position)
    .applyQuaternion(part.quaternion)
    .add(part.position)
    .applyQuaternion(elbow.quaternion)
    .add(elbow.position)
    .multiplyScalar(1 - transfer)
  pad.position.x +=
    side * (0.184 * lift + 0.32 * smooth(stroke, 0.459, 0.61) * (1 - smooth(stroke, 0.668, 0.921)))
  const bend = open * (1 - smooth(stroke, 0.484, 0.769))
  // Round the elbow on the way up, then pass below the helmet seal.
  pad.position.y +=
    0.125 * open * (1 - smooth(stroke, 0.56, 0.691)) -
    0.073 * smooth(stroke, 0.584, 0.716) * (1 - smooth(stroke, 0.754, 0.915))
  // A catch across the chest and above the shoulder needs a wider
  // turn around the far hand. Keep the chosen side throughout the roll.
  const crossing = smooth(origin.y, 0.3, 1.56) * smooth(-side * origin.x, 0.12, 1.4)
  pad.position.z += (origin.z < 0 ? -1 : 1) * (0.593 + 0.216 * crossing) * bend
  pad.quaternion
    .copy(elbow.quaternion)
    .multiply(part.quaternion)
    .multiply(jaw.quaternion)
    .slerp(identity, transfer)
}

// While the two ankle jaws steer onto the shin, an independent pair
// of shoes sends the thigh covers around the outside of the knee.
const travel = new T.Vector3()
function transferThigh(pilot: Pilot, i: number, s: Flight, menu: boolean, origin: T.Vector3) {
  const id = i + 5
  const p = s.parts[id]
  const hip = pilot.legs[i],
    knee = pilot.bones[id],
    boot = pilot.parts[id]
  const pair = pilot.covers[i]
  const c = p.coupling
  const seated = menu || (p.locked && reel(p, s.ticks) >= 1)
  if (seated) {
    if (!pair[0].visible) return
    pilot.seatLeg(i, true)
    for (const shell of pair) {
      if (shell.parent !== hip) hip.add(shell)
      shell.position.set(0, 0, 0)
      shell.quaternion.identity()
    }
    return
  }
  if (!pair[0].visible) pilot.seatLeg(i, false)
  const side = i ? -1 : 1
  const jaw = boot.children[1 - i]
  for (let j = 0; j < 2; j++) {
    const shell = pair[j],
      sign = j ? 1 : -1
    shell.position.set(side * 0.181, -0.036, 0.014)
    shell.quaternion.identity()
    if (!p.locked || !c) {
      if (shell.parent !== jaw) jaw.add(shell)
      continue
    }
    if (shell.parent !== hip) hip.add(shell)
    const t = ((s.ticks - c.at) * STEP) / c.duration
    const ease = T.MathUtils.smoothstep
    const turn = ease(t, 0.257, 0.692)
    const rise = ease(t, 0.235, 0.482) * (1 - ease(t, 0.495, 0.834))
    const wrap = ease(t, 0.358, 0.751) * (1 - ease(t, 0.736, 1))
    shell.position.x += side * 0.13 * ease(t, 0.1, 0.34)
    shell.position
      .applyQuaternion(jaw.quaternion)
      .add(jaw.position)
      .applyQuaternion(boot.quaternion)
      .add(boot.position)
      .applyQuaternion(knee.quaternion)
      .add(knee.position)
      .multiplyScalar(1 - turn)
    shell.position.x += side * 0.421 * rise
    // A shell carried across the pilot has to pass outside both lines
    // before it turns back in. Keep the initial approach side through a roll.
    const crossing = ease(-origin.x * side, 0.51, 1.36)
    const lift = 0.214 * ease(origin.y, 0.34, 0.93) - 0.569 * ease(-origin.y, -0.11, 0.32)
    shell.position.y += lift * rise * crossing
    shell.quaternion
      .copy(knee.quaternion)
      .multiply(boot.quaternion)
      .multiply(jaw.quaternion)
      .slerp(identity, turn)
    // Split in the moving socket's plane. Separating on a fixed axis
    // makes the two lips cross during a catch above a folded knee.
    const distance = 0.339 * wrap + 0.069 * ease(t, 0.26, 0.427) * (1 - ease(t, 0.43, 0.72))
    shell.position.add(travel.set(0, 0, sign * distance).applyQuaternion(shell.quaternion))
  }
}
