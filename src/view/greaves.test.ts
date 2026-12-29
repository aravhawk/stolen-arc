import * as T from 'three'
import { expect, test } from 'vitest'
import { theatres } from '../sim/campaign'
import { launch, neutral, PROBE, releaseZ, roll, STEP } from '../sim/flight'
import { command, solution } from '../sim/guidance'
import { missionTick } from '../sim/mission'
import { bootGuide } from './suit/ankle'
import { docking, launchEye } from './docking'
import { Finish } from './suit/finish'
import { thighEye } from './suit/thigh'
import { filings } from './filings'
import { Pilot } from './pilot'

test('each boot rounds the torso, straddles the moving shin and closes outside the ankle', () => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    rig = docking(scene, pilot)
  scene.add(pilot.root)
  const local = new T.Matrix4(),
    v = new T.Vector3()
  // Both jaws share the positions. Only the indexed vertices travel with each one.
  const used = new Map<T.BufferGeometry, number[]>()
  function gap(mesh: T.Mesh, joint: T.Group, low: number, high: number, radius: number) {
    local.copy(joint.matrixWorld).invert().multiply(mesh.matrixWorld)
    const g = mesh.geometry
    const sphere = g.boundingSphere!
    v.copy(sphere.center).applyMatrix4(local)
    v.y -= T.MathUtils.clamp(v.y, low, high)
    const margin = v.length() - sphere.radius - radius
    if (margin > 0) return margin
    let indices = used.get(g)
    if (!indices) {
      indices = [...new Set(g.index!.array)]
      used.set(g, indices)
    }
    const vertices = g.attributes.position
    let d = Infinity
    for (const index of indices) {
      v.fromBufferAttribute(vertices, index).applyMatrix4(local)
      v.y -= T.MathUtils.clamp(v.y, low, high)
      d = Math.min(d, v.lengthSq())
    }
    return Math.sqrt(d) - radius
  }
  let closest = Infinity,
    where = ''
  // A catch above the head, one across the far leg a flexed knee and a high rear catch.
  for (const [seed, theatre, formation, lag] of [
    [0, 3, 2, 24],
    [0, 0, 2, 36],
    [79733276, 1, 2, 54],
    [59799957, 1, 0, 55],
  ] as const) {
    const s = launch(theatres[theatre].altitude, { theatre, formation, seed }, releaseZ)
    rig.reset()
    const closed = [false, false]
    let controls = neutral
    while (s.status === 'fall' && s.ticks < 8000 && !closed.every(Boolean)) {
      if (s.ticks % lag === 0) {
        const cue = solution(s)
        controls = cue ? { ...neutral, ...command(s, cue) } : neutral
      }
      missionTick(s, controls)
      s.events.length = 0
      for (let i = 0; i < 2; i++) {
        const id = 5 + i,
          c = s.parts[id].coupling
        if (!c || closed[i]) continue
        const t = s.ticks * STEP
        pilot.pose(s.pose, s.bank, s.yaw, 0, t)
        pilot.root.rotation.set(0, 0, roll(s.spin))
        pilot.trim(s, t)
        rig.kick(s)
        rig.draw(s, false, () => {})
        pilot.root.updateMatrixWorld(true)
        const knee = pilot.bones[id],
          ankle = pilot.ankles[i][0]
        expect(knee.rotation.x).toBeGreaterThan(0)
        // A folded knee blocks the rear shell as the calf passes it.
        const stroke = ((s.ticks - c.at) * STEP) / c.duration
        if (stroke >= 0.7 && stroke < 1) expect(knee.rotation.x).toBeLessThan(0.68)
        if (stroke >= 0.815 && stroke < 1)
          for (const pivot of pilot.ankles[i]) expect(pivot.rotation.x).toBeCloseTo(0, 7)
        const halves = pilot.parts[id].children.slice(0, 2)
        const soles = pilot.ankles[i].slice(1).map((pivot) => pivot.children[0])
        for (const half of [...halves, ...soles]) {
          const boot = half as T.Mesh
          const d = Math.min(
            gap(boot, pilot.head, 0.002, 0.06, 0.123),
            gap(boot, pilot.torso, -0.275, 0.25, 0.122),
            gap(boot, pilot.bones[6 - i], -0.409, -0.04, 0.08),
            gap(boot, knee, -0.383, -0.127, 0.042),
            gap(boot, knee, -0.217, -0.114, 0.06),
            gap(boot, ankle, -0.055, -0.039, 0.044),
          )
          if (d < closest) {
            closest = d
            where = [seed, theatre, formation, lag, i, s.ticks - c.at].join('/')
          }
        }
        if ((s.ticks - c.at) * STEP >= c.duration) {
          expect(halves[0].position.distanceTo(halves[1].position)).toBe(0)
          closed[i] = true
        }
      }
    }
    expect(closed).toEqual([true, true])
  }
  expect(closest, where).toBeGreaterThan(0)
})

test('the two upper shells split across the thigh and seat on independent cable stops', () => {
  const scene = new T.Scene(),
    pilot = new Pilot()
  scene.add(pilot.root)
  const rig = docking(scene, pilot),
    cable = scene.getObjectByName('Capture lines') as T.Mesh
  const effects = new T.Scene(),
    field = filings(effects)
  const sparks = (effects.children[0] as T.Mesh<T.InstancedBufferGeometry>).geometry
  const point = new T.Vector3()
  function gap(target: T.Vector3) {
    let d = Infinity
    const g = cable.geometry
    for (let k = 0; k < g.drawRange.count; k++) {
      point.fromBufferAttribute(g.attributes.position, g.index!.getX(k))
      d = Math.min(d, point.distanceTo(target))
    }
    return d
  }
  for (const i of [0, 1]) {
    const id = 5 + i,
      flight = launch(4000),
      module = flight.parts[id],
      boot = pilot.parts[id],
      hip = pilot.legs[i],
      covers = pilot.covers[i],
      skin = hip.getObjectByName('cuisses') as T.Mesh
    for (const p of flight.parts) p.locked = p !== module
    Object.assign(module, { x: 0, z: 0, h: flight.h - PROBE })
    const strikes: number[] = []
    function draw(tick: number) {
      flight.ticks = tick
      pilot.pose(0.4, -0.25, 0.19, 0, tick * STEP)
      rig.draw(flight, false, (index) => {
        strikes.push(index)
        field.seat(boot, flight, index, 1, hip)
      })
    }
    rig.reset()
    field.reset()
    draw(0)
    const open = skin.geometry
    for (const shell of covers) {
      expect(shell.parent).toBe(boot.children[1 - i])
      expect(shell.visible).toBe(true)
    }
    module.locked = true
    module.coupling = { at: 0, duration: 40 * STEP, x: 0, y: -PROBE, z: 0, closing: 11 }
    draw(32)
    expect(cable.visible).toBe(true)
    expect(strikes).toEqual([])
    for (const [j, shell] of covers.entries()) {
      const eye = thighEye(id, j, new T.Vector3())
      expect(shell.parent).toBe(hip)
      expect((j ? 1 : -1) * shell.position.z).toBeGreaterThan(0.2)
      const moving = shell.localToWorld(eye.clone())
      const fixed = hip.localToWorld(eye)
      expect(gap(moving)).toBeLessThan(0.014)
      expect(gap(fixed)).toBeLessThan(0.014)
      const g = shell.geometry
      expect(g.attributes.position).toBe(open.attributes.position)
      let depth = Infinity
      for (const k of g.index!.array) {
        const z = g.attributes.position.getZ(k) - Math.fround(-0.012)
        depth = Math.min(depth, (j ? 1 : -1) * z)
      }
      expect(depth).toBeCloseTo(0, 7)
    }
    draw(40)
    draw(40)
    expect(strikes).toEqual([id])
    expect(skin.geometry).not.toBe(open)
    expect(skin.geometry.attributes.position).toBe(open.attributes.position)
    expect(cable.visible).toBe(false)
    expect(sparks.instanceCount).toBe(74)
    for (const [j, shell] of covers.entries()) {
      expect(shell.visible).toBe(false)
      expect(shell.position.lengthSq()).toBe(0)
      expect(shell.quaternion.w).toBe(1)
      const eye = hip.localToWorld(thighEye(id, j, new T.Vector3()))
      let count = 0
      for (let k = 0; k < sparks.instanceCount; k++)
        if (point.fromBufferAttribute(sparks.attributes.seat, k).distanceTo(eye) < 1e-5) count++
      expect(count).toBe(18)
    }
    module.locked = false
    module.coupling = undefined
    rig.reset()
    draw(0)
    expect(skin.geometry).toBe(open)
    for (const shell of covers) expect(shell.parent).toBe(boot.children[1 - i])
  }
})

test('the knee shields follow the bend and keep the rotating joint enclosed', () => {
  const p = new Pilot()
  const ray = new T.Raycaster()
  for (const k of [0, 0.25, 0.5, 1]) {
    p.bones[5].rotation.x = 2.4 * k
    p.bones[6].rotation.x = 2.4 * (1 - k)
    p.rollKnees()
    p.root.updateMatrixWorld(true)
    for (const i of [0, 1]) {
      const knee = p.bones[5 + i],
        plate = p.kneeShields[i]
      const leg = knee.getObjectByName('greave')!
      const thigh = p.legs[i].getObjectByName('cuisses')!
      // Keep the shield roughly on the bisector, slightly biased to the shin.
      const bend = knee.rotation.x
      expect(-plate.rotation.x).toBeGreaterThanOrEqual(0.38 * bend)
      expect(-plate.rotation.x).toBeLessThanOrEqual(0.48 * bend)
      // Probe both ends of the plate. There must be a sliding gap but
      // no line of sight through the knee at full compression.
      for (const a of [-0.49, 0.12])
        for (const x of [-0.029, 0.012]) {
          ray.ray.origin.set(x, 0.16 * Math.sin(a), 0.16 * Math.cos(a)).applyMatrix4(plate.matrixWorld)
          ray.ray.direction.set(0, -Math.sin(a), -Math.cos(a)).transformDirection(plate.matrixWorld)
          const inside = ray.intersectObject(plate, false).at(-1)!
          const next = ray.intersectObjects([leg, thigh], false)[0]
          const gap = next.distance - inside.distance
          expect(gap).toBeGreaterThan(0.002)
          expect(gap).toBeLessThan(0.031)
        }
    }
  }
})

test('opposite boots retain independent hinges and share only the unprinted surface data', () => {
  const pilot = new Pilot()
  const uniform = (i: number) => pilot.legs[i].getObjectByName('greave') as T.Mesh
  expect(uniform(0).geometry).toBe(uniform(1).geometry)
  expect(uniform(0).parent).not.toBe(uniform(1).parent)
  const pairs = [
    [pilot.covers[0][0], pilot.covers[1][0]],
    [pilot.covers[0][1], pilot.covers[1][1]],
    [pilot.parts[5].children[0], pilot.parts[6].children[1]],
    [pilot.parts[5].children[1], pilot.parts[6].children[0]],
  ] as T.Mesh[][]
  for (const [source, other] of pairs) {
    const a = source.geometry,
      b = other.geometry
    expect(b.attributes.coating).toBe(a.attributes.coating)
    expect(b.attributes.uv).toBe(a.attributes.uv)
    expect(b.drawRange).toEqual(a.drawRange)
    for (const name of ['position', 'normal']) {
      const original = a.attributes[name].array,
        flipped = b.attributes[name].array
      expect(flipped).not.toBe(original)
      expect(flipped.length).toBe(original.length)
      expect(flipped.every((v, i) => v === (i % 3 === 0 ? -original[i] : original[i]))).toBe(true)
    }
    const faces = a.index!.array,
      mirrored = b.index!.array
    expect(mirrored.length).toBe(faces.length)
    let wound = true
    for (let i = 0; i < faces.length; i += 3)
      if (mirrored[i] !== faces[i] || mirrored[i + 1] !== faces[i + 2] || mirrored[i + 2] !== faces[i + 1])
        wound = false
    expect(wound).toBe(true)
  }
})

test('each shin loads the rubber shoes on both jaws and hides the contact bed once seated', () => {
  const pilot = new Pilot()
  const ray = new T.Raycaster(),
    centre = new T.Vector3(),
    vertex = new T.Vector3()
  for (const i of [0, 1]) {
    const shin = pilot.legs[i].getObjectByName('greave') as T.Mesh<T.BufferGeometry>
    const sealed = shin.geometry
    pilot.seatLeg(i, false)
    pilot.root.updateMatrixWorld(true)
    const open = shin.geometry
    expect(open.attributes.position).toBe(sealed.attributes.position)
    expect(open.index).toBe(sealed.index)
    const shoes = pilot.parts[i + 5].children
      .slice(0, 2)
      .map((jaw) => jaw.getObjectByName('boot tracks') as T.Mesh)
    const stops: T.Vector3[] = []
    // Shoot through the centre of every face on each brass stop.
    for (let j = sealed.drawRange.count; j < open.index!.count; j += 3) {
      if (open.attributes.coating.getX(open.index!.getX(j)) !== Finish.Brass) continue
      centre.set(0, 0, 0)
      for (let k = 0; k < 3; k++)
        centre.add(vertex.fromBufferAttribute(open.attributes.position, open.index!.getX(j + k)))
      centre.multiplyScalar(1 / 3)
      if (!stops.some((p) => p.distanceTo(centre) < 0.024)) stops.push(centre.clone())
      shin.localToWorld(ray.ray.origin.set(0, centre.y, 0))
      shin.localToWorld(centre)
      ray.ray.direction.subVectors(centre, ray.ray.origin).normalize()
      const hit = ray.intersectObjects(shoes, false)[0]
      expect((hit.object as T.Mesh).geometry.attributes.coating.getX(hit.face!.a)).toBe(Finish.Rubber)
      const compression = centre.distanceTo(ray.ray.origin) - hit.distance
      expect(compression).toBeGreaterThan(0)
      expect(compression).toBeLessThan(0.0004)
    }
    expect(stops).toHaveLength(8)
    pilot.seatLeg(i, true)
    expect(shin.geometry).toBe(sealed)
  }
})

test('a near-side leader can change its approach under the foot without cutting the heel', () => {
  // Seed 1535779344, formation 3 approach vector at tick 2581, expressed
  // in the knee frame so this exercises the actual hardware without a replay.
  const pilot = new Pilot(),
    guide = bootGuide(),
    point = new T.Vector3()
  const ray = new T.Raycaster()
  for (const i of [0, 1]) {
    const id = 5 + i,
      knee = pilot.bones[id],
      boot = pilot.parts[id],
      side = i ? -1 : 1
    pilot.seatLeg(i, false)
    knee.rotation.x = 1.059847
    pilot.ankles[i][0].rotation.x = 0.208282
    pilot.bootStroke(id, 0)
    boot.position.set(side * 2.243796, -1.100565, 1.096638)
    boot.rotation.z = side * -0.000253
    pilot.root.updateMatrixWorld(true)
    for (const j of [0, 1]) {
      const route = guide(pilot, id, j, 0.983635, 0)!
      expect(route[15].distanceTo(launchEye(boot, id, j, point))).toBeLessThan(0.00001)
      const shoe = pilot.liners[id]!
      for (let k = 1; k < 15; k++) {
        const a = route[k],
          b = route[k + 1]
        ray.far = a.distanceTo(b)
        if (ray.far < 1e-6) continue
        ray.set(a, point.subVectors(b, a).normalize())
        expect(ray.intersectObject(shoe, false)).toHaveLength(0)
      }
    }
  }
})

test('both boot tracks carry live contacts until the split heel is seated', () => {
  const pilot = new Pilot()
  for (const id of [5, 6]) {
    const part = pilot.parts[id]
    pilot.bootStroke(id, 0.63)
    const tracks = part.children.slice(0, 2).map((j) => j.getObjectByName('boot tracks') as T.Mesh)
    for (const [j, rail] of tracks.entries()) {
      expect(rail.visible).toBe(true)
      let light = false
      const g = rail.geometry
      let min = Infinity
      for (const k of g.index!.array) {
        light ||= g.attributes.coating.getX(k) === Finish.Amber
        min = Math.min(min, g.attributes.position.getX(k) * rail.scale.x * (j ? 1 : -1))
      }
      expect(light).toBe(true)
      expect(min).toBeCloseTo(0, 7)
    }
    pilot.bootStroke(id, 1)
    expect(tracks.every((t) => !t.visible)).toBe(true)
    pilot.bootStroke(id, 0.62)
    expect(tracks.every((t) => t.visible)).toBe(true)
  }
})
