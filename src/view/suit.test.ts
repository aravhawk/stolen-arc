import { bottomOut } from './brakes'
import * as T from 'three'
import { expect, test } from 'vitest'
import { Pilot } from './pilot'
import { crewMember, poseCrew } from './crew'
import { reachCrew } from './grip'
import { Finish } from './suit/finish'
import { clamshell } from './suit/clamshell'
import { Panels, type Skin } from './suit/surface'
import { underArmor, cuirass, rack } from './suit/torso'
import { pack } from './suit/dorsal'
import { arm, emitter, gauntlet, steeringPort, upperArm } from './suit/limbs'
import { coupler, pauldron } from './suit/shoulder'
import { launch } from '../sim/flight'
import { glove, gripRail, knuckles, hookGrip, releaseGrip } from './suit/glove'
import { boot, shoeRails, leg, kneeShield } from './suit/legs'
import { thigh } from './suit/thigh'
import { linerSole, poweredSole } from './suit/sole'
import { helmet, liner, pin, ram, stay, visor } from './suit/helmet'
import { receiver } from './suit/receiver'

test('tapered armor edges keep the winding of the panel centre, including mirrored panels', () => {
  // Panels chooses winding at the centre. A reversed corner folds through
  // the trim even when all triangle areas are nonzero.
  class Winding extends Panels {
    override panel(skin: Skin, finish: Finish, lift: number) {
      const d = 0.0005
      function orientation(u: number, v: number) {
        const p = skin(u, v, lift)
        const du = skin(u + d, v, lift).sub(p)
        const dv = skin(u, v + d, lift).sub(p)
        return Math.sign(du.cross(dv).dot(skin(u, v, lift + d).sub(p)))
      }
      const front = orientation(0.51, 0.51)
      for (const u of [d, 0.25, 0.5, 0.75, 1 - d])
        for (const v of [d, 0.25, 0.5, 0.75, 1 - d]) {
          if (!front || orientation(u, v) !== front)
            throw new Error(`${Finish[finish]} panel folds at ${u}, ${v}`)
        }
    }
  }
  const jig = new Winding()
  for (const form of [
    underArmor,
    shoeRails,
    cuirass,
    pack,
    rack,
    helmet,
    liner,
    receiver,
    visor,
    pin,
    stay,
    ram,
  ])
    form(jig)
  for (const side of [-1, 1]) {
    coupler(jig, side, false)
    coupler(jig, side, true)
    gripRail(jig, side, -1)
    knuckles(jig, side)
    for (const grip of [-1, 1, hookGrip, releaseGrip]) glove(jig, side, false, grip)
    for (const form of [
      arm,
      emitter,
      gauntlet,
      glove,
      upperArm,
      pauldron,
      boot,
      leg,
      kneeShield,
      thigh,
      linerSole,
      poweredSole,
    ])
      form(jig, side)
  }
})

test('curved returns close along every chamfer edge, including the thin return lips', () => {
  // Use the handle's gauge on a compound curve. Hard normals split
  // the vertices at each corner, so compare their actual positions.
  const plate = new Panels()
  const skin: Skin = (u, v, h) => new T.Vector3(0.05 * u, 0.021 * v, 0.009 * (u * u + v * v) + h)
  plate.foil(skin, Finish.Paint, Finish.Steel, 0.0014, -0.0012, 10, 3)
  const mesh = plate.mesh()
  const { position, coating, uv } = mesh.attributes
  let lip = Infinity
  const points = Array.from({ length: position.count }, (_, i) => {
    const p = new T.Vector3().fromBufferAttribute(position, i)
    if (coating.getX(i) === Finish.Paint) lip = Math.min(lip, p.z - skin(uv.getX(i), uv.getY(i), -0.0012).z)
    return p.toArray().join(',')
  })
  const triangles = mesh.index!.array
  const edges = new Set<string>()
  let joined = 0
  for (let i = 0; i < triangles.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = points[triangles[i + j]],
        b = points[triangles[i + ((j + 1) % 3)]]
      if (edges.has(b + ':' + a)) joined++
      edges.add(a + ':' + b)
    }
  expect(lip).toBeGreaterThan(0)
  expect(edges.size).toBe(triangles.length)
  expect(joined * 2).toBe(triangles.length)
})

test('a dense skin promotes its indices before the restart sentinel and keeps area-weighted normals', () => {
  const panels = new Panels()
  panels.panel((u, v, lift) => new T.Vector3(u, v, 0.32 * u * v + lift), Finish.Paint, 0, 255, 255, 0)
  const mesh = panels.mesh()
  const index = mesh.getIndex()!
  expect(mesh.attributes.position.count).toBe(65536)
  expect(index.array).toBeInstanceOf(Uint32Array)
  expect(index.count).toBe(255 * 255 * 6)
  expect(index.getX(index.count - 2)).toBe(65535)
  const normals = mesh.attributes.normal.array.slice()
  mesh.computeVertexNormals()
  expect(normals.every((v, i) => v === mesh.attributes.normal.array[i])).toBe(true)
})

test('camera bounds are ready before the first lock and match the complete skin including seams', () => {
  const pilot = new Pilot()
  const checked = new Set<T.BufferAttribute>()
  pilot.root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const g: T.BufferGeometry = mesh.geometry
    const position = g.getAttribute('position') as T.BufferAttribute
    expect(g.boundingBox).not.toBeNull()
    expect(g.boundingSphere).not.toBeNull()
    if (checked.has(position)) return
    checked.add(position)
    const reference = new T.BufferGeometry().setAttribute('position', position)
    reference.computeBoundingSphere()
    reference.computeBoundingBox()
    expect(g.boundingSphere).toEqual(reference.boundingSphere)
    expect(g.boundingBox).toEqual(reference.boundingBox)
  })
  expect(checked.size).toBeGreaterThan(20)
})

test('service stencils read left to right on the outside of both jaws and the launcher wells', () => {
  const seen = new Set<number>()
  new Pilot().root.traverse((object) => {
    if (!(object instanceof T.Mesh)) return
    const { coating, uv } = object.geometry.attributes
    const face = object.geometry.index.array
    for (let i = 0; i < face.length; i += 3) {
      const a = face[i],
        b = face[i + 1],
        c = face[i + 2]
      const mark = coating.getW(a)
      if (mark < 0) continue
      const area =
        (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) -
        (uv.getX(c) - uv.getX(a)) * (uv.getY(b) - uv.getY(a))
      if (!(area > 0)) throw new Error(`Reversed stencil ${mark} on ${object.name}`)
      seen.add(mark)
    }
  })
  expect(seen).toEqual(new Set([0, 1, 2, 4, 5, 6, 7]))
})

test('a replay shares the shaped skin buffers and animates its own seven hardpoints', () => {
  const pilot = new Pilot(),
    replay = new Pilot()
  const surfaces = new Set<T.BufferGeometry>()
  pilot.root.traverse((object) => {
    if (object instanceof T.Mesh) surfaces.add(object.geometry)
  })
  const finishes = new Set<number>()
  for (const geometry of surfaces) {
    const { position, normal, coating } = geometry.attributes
    expect(geometry.index).toBeDefined()
    expect(position.count).toBe(coating.count)
    expect(position.array.every(Number.isFinite)).toBe(true)
    expect(normal.array.every(Number.isFinite)).toBe(true)
    for (let i = 0; i < coating.count; i++) finishes.add(coating.getX(i))
  }
  for (const slot of [Finish.Paint, Finish.Silver, Finish.Glass, Finish.Optic, Finish.Trim])
    expect(finishes.has(slot)).toBe(true)
  replay.ghost()
  replay.root.traverse((object) => {
    if (object instanceof T.Mesh) expect(surfaces.has(object.geometry)).toBe(true)
  })
  expect(pilot.parts).toHaveLength(7)
  for (const [i, part] of pilot.parts.entries()) {
    expect(part.parent).toBe(pilot.bones[i])
    pilot.clamp(i, 0)
    const [left, right] = part.children
    expect(left.position.x).toBeLessThan(0)
    expect(right.position.x).toBe(-left.position.x)
    expect(replay.parts[i].children[0].position.x).toBe(0)
    pilot.clamp(i, 0.3)
    expect(left.position.x - right.position.x).toBeCloseTo(0)
  }
})

test('the nozzle and shield approach from opposite jaws and share one draw after seating', () => {
  const pilot = new Pilot()
  for (const [i, side] of [1, -1].entries()) {
    const [hand, port, shield] = pilot.wrists[i]
    const nozzle = port.children[0] as T.Mesh
    const plate = shield.children[0] as T.Mesh
    const joined = nozzle.geometry
    for (let pass = 0; pass < 2; pass++) {
      pilot.armStroke(i, 0.6)
      expect(plate.visible).toBe(true)
      expect(port.parent!.position.x * side).toBeLessThan(0)
      expect(shield.parent!.position.x * side).toBeGreaterThan(0)
      for (const half of [nozzle.geometry, plate.geometry]) {
        expect(half.index).toBe(joined.index)
        expect(half.attributes.position).toBe(joined.attributes.position)
      }
      const a = nozzle.geometry.drawRange,
        b = plate.geometry.drawRange
      expect(a.start).toBe(0)
      expect(a.count).toBe(b.start)
      expect(b.start + b.count).toBe(joined.index!.count)
      pilot.armStroke(i, 1)
      expect(plate.visible).toBe(false)
      expect(nozzle.geometry).toBe(joined)
      for (const wrist of [port, shield]) {
        expect(
          wrist.getWorldPosition(new T.Vector3()).distanceTo(hand.getWorldPosition(new T.Vector3())),
        ).toBeLessThan(1e-6)
      }
    }
  }
})

test('the sliding helmet clears both shoulders of the collar under pitch, yaw and bank', () => {
  const pilot = new Pilot()
  const helmet = pilot.parts[4],
    chest = pilot.parts[3]
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0))
  // Pitch, yaw and roll, then x and z through the chin, left and
  // right slide, and the rear locking ring in torso space.
  for (const [pitch, yaw, roll, x, z] of [
    [0.08, -0.6, 0, -0.081, 0.067],
    [-0.6, -0.5, 0.15, -0.082, -0.023],
    [-0.69, 0.52, -0.14, 0.082, -0.019],
    [-0.84, 0, 0, 0.012, -0.077],
    [0.165, -0.141, 0.017, -0.016, 0.12],
    [0.35, 0.24, 0, 0.044, 0.087],
  ]) {
    pilot.head.rotation.set(pitch, yaw, roll)
    pilot.fitHelmet()
    pilot.root.updateMatrixWorld()
    ray.ray.origin.set(x, pilot.torso.position.y + 0.7, z)
    // The load ring stays on the under armor while the two plates
    // close. Check the highest obstruction on either surface.
    const seal = ray.intersectObjects([chest, pilot.collar])[0]
    const jaw = ray.intersectObject(helmet).at(-1)!
    expect(jaw.point.y - seal.point.y).toBeGreaterThan(0.003)
  }
  pilot.head.rotation.set(0, 0, 0)
  pilot.fitHelmet()
  expect(pilot.head.position.toArray()).toEqual([0, 0.425, 0.031])
})

test('all three abdominal bridges open with the chest and seat flush along the split', () => {
  const suit = new Pilot()
  const chest = suit.parts[3]
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1))
  for (const stroke of [0, 0.22, 0.3]) {
    suit.clamp(3, stroke)
    suit.root.updateMatrixWorld(true)
    for (const y of [-0.18, -0.123, -0.066]) {
      const hits = [-0.0005, 0.0005].map((x) => {
        ray.ray.origin.set(x, y + suit.torso.position.y, 0.55)
        return ray.intersectObject(chest, true)[0]
      })
      if (stroke < 0.3) expect(hits).toEqual([undefined, undefined])
      else {
        expect(hits[0].object).not.toBe(hits[1].object)
        expect(hits[0].point.z).toBeGreaterThan(0.12)
        expect(Math.abs(hits[0].distance - hits[1].distance)).toBeLessThan(0.00001)
      }
    }
  }
})

test('clipping keeps the coating in four bytes and rounds both bevel masks symmetrically', () => {
  const panels = new Panels(2)
  panels.panel((u, v, h) => new T.Vector3(u - 0.5, v, h), Finish.Paint, 0.04, 1, 1, 0.02)
  const original = panels.mesh()
  const [left, right] = clamshell(original)
  const { position, coating } = left.attributes
  expect(right.attributes.coating).toBe(coating)
  for (const g of [original, left, right]) {
    const field = g.attributes.coating
    expect(field.array).toBeInstanceOf(Int8Array)
    expect(field.array.byteLength).toBe(4 * g.attributes.position.count)
  }
  const cut: number[][] = []
  for (let i = 0; i < position.count; i++) {
    if (position.getX(i) || coating.getX(i) !== Finish.Paint) continue
    expect(coating.getW(i)).toBe(-3)
    cut.push([position.getY(i), coating.getY(i), coating.getZ(i)])
  }
  const masks = cut.sort(([a], [b]) => a - b).map(([, shade, wear]) => [shade, wear])
  const bevel = [
    [32, 0],
    [58, 50],
    [83, 100],
    [92, 50],
    [100, 0],
  ]
  expect(masks).toEqual([...bevel, [100, 0], ...[...bevel].reverse()])
})

test('every jaw ends exactly on the bearing plane, with coincident opposite edges', () => {
  const pilot = new Pilot()
  for (const part of pilot.parts) {
    const [left, right] = part.children as T.Mesh[]
    expect(left.geometry.attributes.position).toBe(right.geometry.attributes.position)
    for (const [i, half] of [left, right].entries()) {
      const pos = half.geometry.attributes.position
      let onEdge = 0,
        overhang = 0
      const indices = half.geometry.getIndex()!
      for (let j = 0; j < indices.count; j++) {
        const x = pos.getX(indices.getX(j))
        if (x === 0) onEdge++
        overhang = Math.max(overhang, i ? -x : x)
      }
      expect(overhang).toBe(0)
      expect(onEdge).toBeGreaterThan(5)
    }
  }
})

test('both rescue approaches join the gloves, then let go as the chute fills', () => {
  const pilot = new Pilot(),
    crew = crewMember()
  const palm = (o: T.Object3D) => o.localToWorld(new T.Vector3(0, -0.406, 0))
  for (const side of [-1, 1]) {
    crew.position.set(side * 1.015, 0.03, -1.124)
    crew.lookAt(0, 0.03, 0)
    pilot.pose(0.7, 0, 0, 1, 0)
    poseCrew(crew, 0)
    const { hand, glove } = reachCrew(pilot, crew)!
    expect(hand).toBe(pilot.bones[side < 0 ? 0 : 1])
    expect(palm(hand).distanceTo(palm(glove))).toBeLessThan(0.02)
    pilot.pose(0.7, 0, 0, 1, 1)
    const angle = hand.quaternion.clone()
    expect(reachCrew(pilot, crew, 0.55)).toBeUndefined()
    crew.position.z = -9
    expect(reachCrew(pilot, crew)).toBeUndefined()
    expect(hand.quaternion.equals(angle)).toBe(true)
  }
})

test('steering jets clear the wrist plates and fingers across the full brake stroke', () => {
  const pilot = new Pilot()
  const s = launch(4000)
  const ray = new T.Raycaster()
  for (const [i, side] of [1, -1].entries()) {
    pilot.clamp(i, 1)
    const { center, normal } = steeringPort(side)
    const across = new T.Vector3(-normal.y, normal.x, 0)
    const jet = pilot.parts[i]
    for (const pose of [0, 0.5, 1]) {
      s.pose = pose
      const t = (Math.PI / 2 - 0.813 * side) / 3.88
      pilot.pose(pose, 0, 0, 0, t)
      pilot.trim(s, t)
      pilot.root.updateMatrixWorld(true)
      ray.ray.direction.copy(normal).transformDirection(jet.matrixWorld)
      // Probe the 38 mm bore just ahead of its recessed throat.
      for (let j = -1; j < 12; j++) {
        const a = (j * Math.PI) / 6
        const p = center.clone().addScaledVector(normal, -0.0049)
        if (j >= 0) {
          p.addScaledVector(across, 0.019 * Math.sin(a))
          p.z += 0.019 * Math.cos(a)
        }
        ray.ray.origin.copy(jet.localToWorld(p))
        expect(ray.intersectObject(pilot.bones[i])).toHaveLength(0)
      }
    }
  }
})

test('the split boot rests on its tread, with an unobstructed throat above the contact plane', () => {
  const pilot = new Pilot()
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 1, 0))
  for (const [ankle, left, right] of pilot.ankles) {
    // The liner stops drawing at full closure. Check it before
    // seating can hide a tread projecting through the hot face.
    const liner = ankle.children[0] as T.Mesh
    const insole = liner.geometry.boundingBox!.min.y + liner.position.y
    // Inspect the two actual jaws in their common ankle frame.
    const shoes = [left, right].map((pivot) => {
      const mesh = (pivot.children[0] as T.Mesh).clone()
      mesh.updateMatrixWorld()
      const low = mesh.geometry.boundingBox!.min.y + mesh.position.y
      expect(low).toBeCloseTo(-0.122, 6)
      return mesh
    })
    function sample(x: number, z: number) {
      ray.ray.origin.set(x, -0.2, z)
      const { object, face, point } = ray.intersectObjects(shoes)[0]
      const faceType = (object as T.Mesh).geometry.attributes.coating.getX(face!.a)
      return { clearance: point.y + 0.122, faceType, gap: insole - point.y }
    }
    for (const x of [-0.015, 0.015]) {
      for (const z of [-0.056, 0.131, 0.161]) {
        const tread = sample(x, z)
        expect(tread.faceType).toBe(Finish.Rubber)
        expect(tread.clearance).toBeCloseTo(0, 6)
      }
    }
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) * Math.PI) / 8
      const throat = sample(0.032 * Math.sin(a), 0.012 + 0.032 * Math.cos(a))
      expect(throat.faceType).toBe(Finish.White)
      expect(throat.clearance).toBeCloseTo(0.019, 5)
      expect(throat.gap).toBeGreaterThan(0.007)
    }
  }
})

test('both sole bearings stay flush to the pitching deck as the legs take up the landing impulse', () => {
  const p = new Pilot()
  for (const compression of [0, 0.2, 0.52, 0.86, 1]) {
    const normal = new T.Vector3(0.063, 1, -0.097).normalize()
    p.touchdown(normal, compression, 0.5)
    const up = new T.Vector3(0, 1, 0)
    for (const covers of p.ankles) {
      for (const pivot of covers) {
        const foot = pivot.localToWorld(new T.Vector3(0, -0.122, 0))
        expect(
          foot
            .clone()
            .add(new T.Vector3(0, 1.16, 0))
            .dot(normal),
        ).toBeCloseTo(0, 4)
        expect(
          up.clone().applyQuaternion(pivot.getWorldQuaternion(new T.Quaternion())).dot(normal),
        ).toBeCloseTo(1, 5)
      }
    }
  }
  p.pose(0.82, 0.09, 0, 0, 1)
  for (const pivot of p.ankles.flat()) expect(pivot.quaternion.angleTo(new T.Quaternion())).toBeCloseTo(0)
})

test('a failed arrest keeps both powered boots flush to the rolling deck throughout the rebound', () => {
  const p = new Pilot()
  const up = new T.Vector3(0, 1, 0)
  for (const sign of [-1, 1]) {
    const normal = new T.Vector3(sign * 0.073, 1, -0.093).normalize()
    for (let i = 0; i <= 120; i++) {
      const t = i / 120
      p.pose(0, 0, 0, 1, t)
      p.brace(normal, bottomOut(t, 17), t)
      for (const pivot of p.ankles.flat()) {
        const foot = pivot.localToWorld(new T.Vector3(0, -0.122, 0))
        expect(foot.addScaledVector(up, 1.16).dot(normal)).toBeCloseTo(0, 5)
        const localUp = up.clone().applyQuaternion(pivot.getWorldQuaternion(new T.Quaternion()))
        expect(normal.dot(localUp)).toBeCloseTo(1, 6)
      }
    }
  }
})

test('split risers stay attached to the tumbling crew and do not scale with the deploying canopy', () => {
  const crew = crewMember(),
    other = crewMember()
  const [body, canopy] = crew.children
  const [cloth, cords] = canopy.children as [T.Mesh, T.InstancedMesh]
  const normal = cloth.geometry.getAttribute('normal')
  // A degenerate surface can turn an entire bloom tile black.
  let shortest = Infinity
  for (let i = 0; i < normal.count; i++)
    shortest = Math.min(shortest, new T.Vector3().fromBufferAttribute(normal, i).length())
  expect(shortest).toBeCloseTo(1, 5)
  expect(cords.instanceMatrix).not.toBe((other.children[1].children[1] as T.InstancedMesh).instanceMatrix)
  poseCrew(crew, 1, 0.12)
  expect(canopy.visible).toBe(false)
  const matrix = new T.Matrix4()
  const end = (i: number, k: number) => {
    cords.getMatrixAt(i, matrix)
    return new T.Vector3(0, k, 0).applyMatrix4(matrix)
  }
  let reach = 0
  for (const age of [0.131, 0.19, 0.4, 0.79, 1.4]) {
    poseCrew(crew, 2 + age, age)
    expect(canopy.visible).toBe(true)
    expect(cords.instanceMatrix.array.every(Number.isFinite)).toBe(true)
    for (const side of [-1, 1]) {
      const offset = side < 0 ? 0 : 2
      const start = new T.Vector3(0.174 * side, 0.218, 0.064).applyMatrix4(body.matrix)
      expect(start.distanceTo(end(offset, -0.5))).toBeLessThan(1e-6)
      for (let i = 0; i < 15; i++) {
        const line = 4 + (offset / 2) * 15 + i
        expect(end(line, -0.5).distanceTo(end(offset + (i % 3 ? 1 : 0), 0.5))).toBeLessThan(1e-6)
      }
    }
    const width = end(4, 0.5).distanceTo(end(31, 0.5))
    expect(width).toBeGreaterThan(reach)
    reach = width
  }
  expect(reach).toBeCloseTo(7.1, 5)
})

test('rotation in the hangar leaves both rigid soles level on the inspection floor', () => {
  const p = new Pilot()
  p.root.position.set(1.12, 0.022, 0)
  for (const angle of [0, 0.82, -0.16, Math.PI, 5.56]) {
    p.inspect(angle, 1)
    for (const ankle of p.ankles.flat()) {
      const heel = ankle.localToWorld(new T.Vector3(0, -0.122, -0.037))
      const toe = ankle.localToWorld(new T.Vector3(0, -0.122, 0.167))
      expect(heel.y).toBeCloseTo(-1.099, 5)
      expect(toe.y).toBeCloseTo(heel.y, 5)
    }
  }
})
