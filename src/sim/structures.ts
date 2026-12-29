import * as T from 'three'
import { rigModel } from '../geometry/oceanRig'
import { roofModel } from '../geometry/rooftop'
import { skylineModel } from '../geometry/skyline'
import { type Tubes } from '../geometry/derrick'
import { STEP, type Flight } from './flight'
import { station } from './footprint'
import { deck, point, type Point } from './navigation'
import { prepareSurface, surfaceContact } from './shell'
import type { LandingSite } from './campaign'

// The aircraft solver wants ordinary triangles. Expand only positions
// and indices for the two instanced surfaces. Keep the actual steel,
// antennae, glazing and piers shared with the renderer, even at low LOD.
function repeat(shape: T.BufferGeometry, count: number, transform: (i: number, p: T.Vector3) => void) {
  const points = shape.attributes.position
  const indices = shape.index!.array
  const vertices = new Float32Array(points.count * count * 3)
  const Index = points.count * count > 65535 ? Uint32Array : Uint16Array
  const triangles = new Index(indices.length * count)
  const p = new T.Vector3()
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < points.count; j++) {
      p.fromBufferAttribute(points, j)
      transform(i, p)
      p.toArray(vertices, (i * points.count + j) * 3)
    }
    for (let j = 0; j < indices.length; j++) triangles[i * indices.length + j] = indices[j] + points.count * i
  }
  const mesh = new T.BufferGeometry()
  mesh.setAttribute('position', new T.BufferAttribute(vertices, 3))
  mesh.setIndex(new T.BufferAttribute(triangles, 1))
  return mesh
}

function tubes({ geometry, matrices, radii }: ReturnType<Tubes['stock']>) {
  const matrix = new T.Matrix4()
  return repeat(geometry, radii.length, (i, p) => p.applyMatrix4(matrix.fromArray(matrices, 16 * i)))
}

// Mirror skyline.vert.glsl. Each plot uses the same 16 corners, but
// the chamfer, taper, rotation and pitch of the roof vary independently.
function buildings(field: T.InstancedBufferGeometry) {
  const { plot, profile, style } = field.attributes
  return repeat(field, field.instanceCount, (i, p) => {
    const edge = 0.5 - profile.getW(i)
    const x = Math.sign(p.x) * (Math.abs(p.x) > 0.45 ? 0.5 : edge)
    const z = Math.sign(p.z) * (Math.abs(p.z) > 0.45 ? 0.5 : edge)
    const scale = p.y ? profile.getZ(i) : 1
    const u = x * plot.getZ(i) * scale,
      v = z * plot.getW(i) * scale
    const c = style.getX(i),
      s = style.getY(i)
    p.set(
      plot.getX(i) + c * u - s * v,
      p.y ? profile.getY(i) - x * style.getW(i) : profile.getX(i),
      plot.getY(i) + s * u + c * v,
    )
  })
}
const surfaces: T.BufferGeometry[][] = []
function meshes(site: 1 | 2) {
  if (surfaces[site]) return surfaces[site]
  if (site === 1) {
    const city = skylineModel().parts
    const roof = roofModel().parts
    return (surfaces[site] = [
      roof.platform,
      roof.cap,
      roof.details,
      roof.lamps,
      city.shore,
      city.masts,
      city.lamps,
      buildings(city.crowns),
      buildings(city.below),
    ])
  }
  const { cap, lower, upper } = rigModel().parts
  return (surfaces[site] = [
    cap,
    ...[lower, upper].flatMap(({ steel, glass, fittings, stock }) => [steel, glass, fittings, tubes(stock)]),
  ])
}

// Undo the shortest rotation from world up to the pad normal, including
// the displacement of a point above the plane. Take the two bearings at
// their own times so the moving rig can strike a stationary suit.
function local(p: Point, time: number, site: LandingSite) {
  const d = deck(time, site)
  const foot = station(p.x, p.z, d)
  const height = (p.h - d.h - d.dx * p.x - d.dz * p.z) / Math.hypot(1, d.dx, d.dz)
  return point(foot.x + height * d.dx, height, foot.aft - height * d.dz)
}

const pose = new T.Matrix4()
const testPoint = new T.Vector3()
function moving(p: Point, matrix: T.Matrix4) {
  testPoint.set(p.x, p.h, p.z).applyMatrix4(matrix.invert())
  return point(testPoint.x, testPoint.y, testPoint.z)
}

export function prepareObstacles() {
  prepareSurface(meshes(1))
  prepareSurface(meshes(2))
  prepareSurface([rigModel().parts.hoist.hook])
}
export function structureHit(s: Flight, from: Point) {
  const site = s.run.site
  if (!site || Math.min(from.h, s.h) > (site === 1 ? 485 : 135)) return
  const t = s.ticks * STEP + s.phaseOffset,
    t0 = (s.ticks - 1) * STEP + s.phaseOffset
  const a = local(from, t0, site),
    b = local(s, t, site)
  let hit = surfaceContact(a, b, meshes(site))
  let part = site === 1 ? 'Building' : 'Rig'
  if (site === 2) {
    const { hook, suspend } = rigModel().parts.hoist
    for (let i = 0; i < 2; i++) {
      const start = moving(a, suspend(i, t0, pose))
      const end = moving(b, suspend(i, t, pose))
      const strike = surfaceContact(start, end, [hook])
      if (!strike || (hit && hit.time <= strike.time)) continue
      const n = strike.normal
      testPoint.set(n.x, n.h, n.z).transformDirection(suspend(i, t, pose))
      hit = { ...strike, normal: point(testPoint.x, testPoint.y, testPoint.z) }
      part = 'Crane'
    }
  }
  if (!hit) return
  s.x = from.x + (s.x - from.x) * hit.time
  s.h = from.h + (s.h - from.h) * hit.time
  s.z = from.z + (s.z - from.z) * hit.time
  s.status = 'impact'
  // Convert the contact normal back into the camera's world basis
  // (+Z aft). The rig can pitch under an otherwise level approach.
  const { dx, dz } = deck(t0 + hit.time * STEP, site)
  const attitude = new T.Quaternion().setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    new T.Vector3(-dx, 1, dz).normalize(),
  )
  const n = hit.normal
  testPoint.set(n.x, n.h, n.z).applyQuaternion(attitude)
  s.obstacle = { reason: part + ' strike', normal: point(testPoint.x, testPoint.y, testPoint.z) }
  if (s.mission) s.mission.reason = s.obstacle.reason
  return true
}
