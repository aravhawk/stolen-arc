import { ramWeight } from '../sim/ram'
import { recoveryRise, recoveryView, turnAge, turnTime } from './transfer'
import { releasing } from '../sim/rescue'
import { incident } from './accident'
import { sprayScale, waterEye } from './splash'
import { soundSpeed } from '../sim/air'
import * as T from 'three'
import { STEP, clamp, handoff, relative, type Flight } from '../sim/flight'
import { focusOnLatch, interceptView, trackEye } from './intercept'
import { attitude } from './battle'
import { clearance } from '../sim/navigation'
import { survey, type Shot } from './stage'

export type Portrait = () => { top: number; bottom: number } | undefined

export function chase(
  camera: T.PerspectiveCamera,
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches,
  portrait?: Portrait,
) {
  let kick = 0,
    lead = 0,
    zoom = 0,
    replay = false
  const intercept = interceptView()
  const frame = trackEye(camera)
  const previous = new T.Vector3()
  const velocity = new T.Vector3()
  const aim = new T.Vector3()
  const look = new T.Matrix4()
  const gripSide = new T.Vector3()
  return {
    reset(centerPortrait = false) {
      kick = lead = zoom = 0
      replay = centerPortrait
      intercept.reset()
      frame.reset()
      gripSide.set(0, 0, 0)
      previous.set(0, 75, 0)
    },
    hit(amount = 1) {
      if (!reduced) kick = Math.max(kick, amount)
    },
    update(
      s: Flight,
      menu: boolean,
      time: number,
      dt: number,
      flare: number,
      shot?: Shot,
      compression = 0,
      historyOnly = false,
    ) {
      const speed = Math.hypot(s.v, s.vx, s.vz)
      velocity.set(s.vx, s.v, s.vz)
      const acceleration = velocity.distanceTo(previous) / Math.max(dt, 0.008)
      previous.copy(velocity)
      const warp = reduced || shot ? 0 : Math.min(8, acceleration * 0.055)
      const near = clamp(1 - s.h / 115, 0, 1)
      let closest = Infinity,
        target = 0
      for (const p of s.parts) {
        if (p.locked || p.h <= 0) continue
        const r = relative(s, p)
        if (r.distance < closest) {
          closest = r.distance
          target = clamp(r.x * 0.033, -0.48, 0.48)
        }
      }
      lead += (target - lead) * (1 - Math.exp(-dt * 4))
      zoom +=
        (warp + (s.boost ? 5 : 0) + flare * 9 + clamp((speed - 75) * 0.24, -6, 12) - zoom) *
        (1 - Math.exp(-dt * 7))
      kick *= Math.exp(-dt * 9)
      // Overhead, lateral vibration turns into yaw about the sight.
      // Isolate the high-frequency component on the stabilized mount.
      const vibration = s.mission?.phase === 'deck' ? 0.00055 : 0.0034
      const shake = reduced || menu ? 0 : Math.min(0.014, vibration * (speed / 75) ** 2) + kick * 0.033
      // The deck is 1.57 km behind the title portrait. A five-centimetre
      // near plane quantizes its hardware into roughly three-metre layers.
      camera.near = menu ? 1.75 : 0.05
      camera.fov = menu ? 17.4 : 54 + zoom + kick * 3
      const m = s.mission
      // A seek needs the integrators and the grip side. Skip matrices
      // for frames that never reach the renderer.
      if (historyOnly && m && handoff(s) === 1 && !m.pod && !releasing(m)) {
        gripSide.set(0, 0, 0)
        return
      }
      const narrow = 1 - T.MathUtils.smoothstep(camera.aspect, 0.5, 1.2)
      const kind = incident(s)
      const positionReport = (angle: number) => {
        if (replay) return
        if (camera.aspect > 1.1) camera.rotateY(Math.atan(angle * camera.aspect))
        else {
          const braced = kind === 'strike'
          const area = (braced || (s.status === 'save' && m?.phase === 'deck')) && portrait?.()
          if (!area) return camera.setViewOffset(camera.aspect, 1, 0, 0.012, camera.aspect, 1)
          // Fit the standing or braced pose between the export controls
          // and the score. Preserve the lens position and the suit's aspect.
          const center = (area.top + area.bottom) / 2
          const scale = (area.bottom - area.top) * (braced ? 0.89 : 1.12)
          const width = camera.aspect / scale
          const aim = braced ? 0.555 : 0.53
          camera.setViewOffset(
            camera.aspect,
            1,
            (camera.aspect - width) / 2,
            aim - center / scale,
            width,
            1 / scale,
          )
        }
      }
      if (kind === 'strike') {
        const pitch = reduced ? 0 : compression
        camera.fov = 36
        camera.position.set(-1.83, -0.61 + pitch * 0.04, -2.26)
        camera.lookAt(aim.set(0, -0.42 + (1 - pitch) * 0.14, -0.115))
        positionReport(0.161)
        camera.rotateZ(-0.045 - pitch * 0.038)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        return
      }
      if (s.status === 'save' && m?.phase === 'deck') {
        const angle = 0.61 + (reduced ? 0 : Math.sin(time * 0.36) * 0.093)
        const impulse = reduced ? 0 : compression
        camera.fov = 39 + 1.35 * impulse
        camera.position.set(-Math.sin(angle) * 3.36, -0.68 - 0.079 * impulse, -Math.cos(angle) * 3.36)
        camera.lookAt(aim.set(0, -0.254 - 0.065 * impulse, 0))
        positionReport(0.16)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        return
      }
      if (kind === 'breach' || kind === 'hull') {
        if (kind === 'hull') {
          camera.fov = 39
          camera.position.set(-108, 22, 143)
          camera.lookAt(aim.set(0, 6, -41))
          camera.rotateZ(0.05)
        } else {
          camera.fov = 38
          const normal = s.obstacle?.normal
          const grounded = !!m && normal && normal.h > 0.96
          if (grounded) {
            camera.position.set(-1.48, 0.25, -3.19)
          } else if (normal) {
            camera.position.set(normal.x, normal.h, normal.z).multiplyScalar(3.46)
            camera.position.x += 0.91
            camera.position.y += 0.52
            camera.position.z -= 1.62
            camera.position.setLength(3.84)
          } else camera.position.set(-1.31, -0.52, -3.03)
          camera.position.multiplyScalar(Math.max(1, 1.49 / camera.aspect))
          camera.lookAt(aim.set(0, grounded ? 0.285 : -0.145, 0))
          camera.rotateZ(-0.063)
        }
        if (!replay) {
          const offset =
            kind === 'hull' ? 0.132 : 0.169 + 0.017 * (1 - T.MathUtils.smoothstep(camera.aspect, 1.34, 1.64))
          positionReport(offset)
        }
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        return
      }
      if (s.status === 'save' && !m) {
        const azimuth = 0.488 - s.yaw + (reduced ? 0 : Math.sin(time * 0.32) * 0.079)
        const extra = Math.min(1.1, Math.max(0, s.h - 0.47))
        const range = (5.14 + extra * 1.09) * Math.max(1, 1.41 / camera.aspect)
        camera.fov = 40
        camera.position.set(Math.sin(azimuth) * range, 0.055, -Math.cos(azimuth) * range)
        camera.lookAt(aim.set(0, -0.48 - 0.336 * extra, 0))
        positionReport(0.17)
        camera.rotateZ(-0.036)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        return
      }
      if (kind === 'water') {
        const scale = sprayScale(s)
        camera.fov = 38
        waterEye(camera.position, s, scale)
        camera.lookAt(aim.set(0, 2.32 * scale, 0))
        positionReport(0.165)
        camera.rotateZ(0.032)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        return
      }
      // Draw closer behind the shoulders as the body streams out.
      // Leave the sight axis unchanged. The same camera position is the
      // start point of the turn home if combat ends during a boost.
      const rush = !m || reduced ? 0 : T.MathUtils.smoothstep(speed / soundSpeed(s.h), 0.53, 1.19)
      // Keep the opening wing between the tapes during a steep handover.
      // Continue restoring shoulder offset on the turn home, including
      // a final rescue that completes as the last target breaks up.
      const rise = reduced ? 0 : recoveryRise(m?.chute)
      const chaseX = (1.28 - 0.219 * rush) * (1 - 0.73 * rise) * (1 - 0.68 * narrow)
      const chaseY = (0.53 + 0.065 * rush + 0.53 * narrow) * (1 - 0.58 * rise)
      const overhead = rise * (1.74 + 1.85 * T.MathUtils.smoothstep(16 / 9 - camera.aspect, 0, 4 / 9))
      const chaseZ = 3.9 + overhead - 1.209 * rush
      const flightFov =
        56 + clamp(speed / 20, 0, 22) + narrow * (14 - 5 * rush) + Math.min(5, zoom * 0.23) + kick * 3
      if (m?.phase === 'combat') {
        const q = attitude(m.axes)
        camera.fov = flightFov
        camera.position.set(chaseX, chaseY, chaseZ + kick * 0.15).applyQuaternion(q)
        camera.quaternion.copy(q)
        if (shot === 'supersonic-flight') {
          camera.position.set(3.11, 1.827, 1.59).applyQuaternion(q)
          camera.lookAt(new T.Vector3(0.15, 0.02, -0.19 + 0.42 * narrow).applyQuaternion(q))
          camera.rotateZ(0.337)
          camera.fov = 42 + 31 * narrow
        }
        const strike = reduced ? 0 : ramWeight(s, m, 0.191, 0.244)
        if (strike) {
          const boom = new T.Vector3(2.93, 0.68, 2.75)
          const center = new T.Vector3(0, 0.084, -1.96 + 1.15 * narrow)
          const angle = new T.Quaternion().setFromRotationMatrix(
            new T.Matrix4().lookAt(boom, center, camera.up),
          )
          camera.position.lerp(boom.applyQuaternion(q), strike)
          camera.quaternion.slerp(q.clone().multiply(angle), strike)
          camera.rotateZ(-0.225 * strike)
          camera.fov += (54 + 20 * narrow - camera.fov) * strike
        }
        if (!reduced) recoveryView(camera, s, q, gripSide, dt, chaseZ, overhead)
        const blend = handoff(s)
        const following = blend < 1 && !shot && !reduced
        const focus = following ? focusOnLatch(s) : undefined
        if (blend < 1) {
          // A pilot already arresting on one boot has a lower camera
          // station. Keep that origin when the last probe connects.
          const range = 3.86 + speed * 0.004 - 0.69 + s.brace * 0.62
          const pitch = 1.19 - 0.69 * s.brace
          const pos = new T.Vector3(-s.bank * 0.33, Math.sin(pitch) * range, Math.cos(pitch) * range)
          aim.set(lead, -0.16, 0)
          const angle = 54 + zoom + kick * 3
          const fov = shot || reduced ? angle : intercept.frame(s, dt, s.bank, aim, pos, angle, focus)
          const old = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(pos, aim, camera.up))
          camera.position.lerp(pos, 1 - blend)
          camera.quaternion.slerp(old, 1 - blend)
          camera.fov += (fov - camera.fov) * (1 - blend)
        }
        camera.rotateZ(-s.bank * 0.095)
        if (following) frame.follow(s, dt, focus, blend)
        if (historyOnly) return
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        return
      }
      const following = !shot && !m && !menu && !reduced
      // Depart just behind the port shoulder and unwind onto the
      // steering axes. Re-entry has a wider lens at the same range.
      const launch = following ? 1 - T.MathUtils.smoothstep(s.ticks * STEP, 0.017, 1.28) : 0
      const pitch = 1.19 - 0.69 * flare - 0.24 * near - launch * 0.363
      const approach = 1 - clamp(closest / 20, 0, 1)
      const range = 3.86 + speed * 0.004 + flare * 0.62 - approach * 0.69
      if (launch) {
        const orbit = launch * -0.471 * (1 - 0.5 * narrow)
        const radius =
          range - launch * (1.347 - 0.27 * narrow + T.MathUtils.smoothstep(speed, 135, 365) * 1.036)
        const arm = radius * Math.cos(pitch)
        camera.position.set(
          arm * Math.sin(orbit) - s.bank * 0.33,
          Math.sin(pitch) * radius,
          arm * Math.cos(orbit),
        )
        camera.fov += launch * 8
      } else camera.position.set(-s.bank * 0.33, Math.sin(pitch) * range, Math.cos(pitch) * range)
      aim.set(lead, -0.16 - 0.058 * launch, 0)
      // Swing out only after the landing burn is committed, keeping the
      // steering axes screen-aligned throughout the intercept phase.
      if (flare > 0 && !reduced) {
        const swing = near * near * flare
        camera.position.x += swing * 2.8
        camera.position.y -= swing * 0.91
        camera.position.z -= swing * 1.48
        aim.y -= 0.22 * swing
      }
      const station = shot && survey[shot]
      if (station) {
        camera.position.set(...station.eye)
        aim.set(...station.aim)
        camera.fov = station.fov
      } else if (m) {
        const altitude = clearance(s)
        // Ease the last part of the camera rise into the overhead
        // station. A hard stop here causes a visible kick through 40 m.
        const high =
          m.phase !== 'deck' || reduced || altitude <= 22
            ? clamp(altitude / 40, 0, 1)
            : 1 - Math.max(0, 58 - altitude) ** 2 / (4 * 18 * 40)
        const track = T.MathUtils.smoothstep(altitude, 186, 517)
        const pull = m.phase === 'deck' && !reduced ? 1 - T.MathUtils.smoothstep(altitude, 0.08, 15) : 0
        const sweep =
          m.phase === 'deck' && !reduced
            ? T.MathUtils.smoothstep(altitude, 18, 74) * (1 - T.MathUtils.smoothstep(altitude, 93, 171))
            : 0
        camera.fov = 63 - 9 * pull
        camera.position.set(
          1.83 - high * 1.27 - 0.79 * pull + 1.48 * track + 0.42 * sweep,
          1.1 + high * 4.03 - 0.59 * pull - 0.57 * sweep,
          4.35 - high * 2.8 - 0.91 * pull + 1.12 * track + 0.92 * sweep,
        )
        aim.set(
          0.16 * (1 - high) + 0.23 * pull + 1.39 * track,
          0.36 - high * 2.12 - 0.57 * pull,
          -1.6 + high * 0.8 + 1.1 * pull + 0.696 * track + 1.19 * sweep,
        )
      } else if (menu) {
        camera.position.set(0, 0, 2.65)
        aim.set(0, -0.019, 0)
      } else if (shot === 'freefall') {
        camera.position.set(-0.88, 1.61, 2.84)
        aim.set(0.09, 0.06, -0.18)
        camera.fov = 63
      } else if (shot === 'lockon') {
        camera.position.set(0.286, -0.622, -1.792)
        aim.set(0, 0.099, -0.124)
        camera.fov = 41.4
      } else if (shot === 'hoverslam') {
        camera.position.set(2.12, -0.79, -4.7)
        aim.set(0, -0.982, 0)
        camera.fov = 48
      }
      const focus = following ? focusOnLatch(s) : undefined
      if (following) camera.fov = intercept.frame(s, dt, s.bank, aim, camera.position, camera.fov, focus)
      if (narrow && !menu && !station) {
        if (m) {
          aim.x = T.MathUtils.lerp(aim.x, (camera.position.x * aim.z) / camera.position.z, narrow)
          camera.fov += 18 * narrow
        } else {
          const ease = narrow * (1 - (focus?.amount ?? 0))
          aim.x *= 1 - 0.75 * ease
          camera.fov += (shot === 'lockon' ? 38 : 16) * ease
        }
      }
      camera.position.x += shake * Math.sin(time * 103)
      camera.position.y += shake * Math.sin(time * 83)
      if (historyOnly) camera.quaternion.setFromRotationMatrix(look.lookAt(camera.position, aim, camera.up))
      else camera.lookAt(aim)
      let bankAngle = -s.bank * 0.068 - launch * 0.051
      if (shot === 'lockon') bankAngle -= 0.248
      const age = turnAge(s)
      if (m && age < turnTime) {
        const q = attitude(m.axes)
        const a = T.MathUtils.smoothstep(age, 0, turnTime)
        // Orbit around the suit. A straight line from an inverted
        // pursuit to the overhead view can pass through the pilot.
        const center = new T.Vector3(chaseX, chaseY, 0).applyQuaternion(q).lerp(aim, a)
        const range = T.MathUtils.lerp(chaseZ + kick * 0.15, camera.position.distanceTo(aim), a)
        camera.quaternion.slerpQuaternions(q, camera.quaternion.clone(), a)
        camera.position.set(0, 0, range).applyQuaternion(camera.quaternion).add(center)
        camera.fov = T.MathUtils.lerp(flightFov, camera.fov + kick * 2, a)
        bankAngle = T.MathUtils.lerp(-s.bank * 0.095, bankAngle, a)
      }
      camera.rotateZ((menu ? 0 : bankAngle) + shake * 0.28 * Math.cos(time * 71))
      if (following) frame.follow(s, dt, focus)
      if (historyOnly) return
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    },
  }
}
