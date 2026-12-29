import { contact, suitRadius } from '../sim/shell'
import { stations } from '../sim/gunship'
import * as T from 'three'
import { expect, test } from 'vitest'
import { wreck, wreckRadius } from '../geometry/turbine'
import { aircraft } from './fleet'
import { squadron } from './squadron'
import { Yard } from './yard'
import { Pilot } from './pilot'
import { crewMember } from './crew'
import { arrestingGear, wires } from './arresting'
import { launchGear, outboard, track } from './catapult'
import { wing } from '../geometry/airframe'
import { watchStations } from './watch'
import { galleries } from './galleries'
import { waterline, plateAt, underDeck, plan } from './hull'
import { aftBridge, forwardBridge, ladderXs } from './bridge'
import { bearing, rotatingArray, signalMast, slewingRing } from './mast'
import { serviceBay } from './bay'
import { bayAngle, inspectView, inspectionFocus } from './armor'
import { insetCasting } from './insets'

function checkFaces(root: T.Object3D) {
  // A zero normal is finite on the CPU but not after normalize() in a
  // lighting shader. A single bad sample can poison the entire bloom chain.
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  let invalid = 0,
    collapsed = 0,
    faces = 0
  root.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    const g = node.geometry as T.BufferGeometry
    const { position, normal } = g.attributes
    const indices = g.index!
    for (let i = 0; i < normal.count; i++) {
      const length = a.fromBufferAttribute(normal, i).length()
      if (!Number.isFinite(length) || Math.abs(length - 1) > 1e-5) invalid++
    }
    for (let i = 0; i < indices.count; i += 3) {
      a.fromBufferAttribute(position, indices.getX(i))
      b.fromBufferAttribute(position, indices.getX(i + 1)).sub(a)
      c.fromBufferAttribute(position, indices.getX(i + 2)).sub(a)
      if (!(b.cross(c).lengthSq() > 1e-22)) collapsed++
      faces++
    }
  })
  expect(faces).toBeGreaterThan(0)
  expect({ invalid, collapsed }).toEqual({ invalid: 0, collapsed: 0 })
}

test('pilots retain unit normals and nonzero face areas through clamshell cuts', () =>
  checkFaces(new Pilot().root))
test('rescue equipment retains unit normals and nonzero face areas', () => checkFaces(crewMember()))
test('the open lens well, ribs and fasteners survive a grazing view', () =>
  checkFaces(new T.Mesh(insetCasting())))

test('every moving panel stays on the sharp side of the hangar lens', () => {
  const camera = new T.PerspectiveCamera(35, 16 / 9, 0.05, 6000)
  const pilot = new Pilot(),
    pose = new T.Matrix4(),
    bounds = new T.Box3()
  let farthest = 0
  for (const [zoom, scan] of [
    [0, 0],
    [1, 0],
    [1, 1],
  ]) {
    pilot.root.position.set(inspectView(camera, zoom, scan, 450, 1), 0.022, 0)
    for (let i = 0; i < 36; i++) {
      pilot.inspect((i * Math.PI) / 18, 2.8 * i)
      pilot.positionRails(1, 0.36, 1, 0, 12)
      pilot.root.updateMatrixWorld()
      pilot.root.traverseVisible((node) => {
        if (!(node instanceof T.Mesh)) return
        pose.multiplyMatrices(camera.matrixWorldInverse, node.matrixWorld)
        bounds.copy(node.geometry.boundingBox).applyMatrix4(pose)
        farthest = Math.max(farthest, -bounds.min.z)
      })
    }
  }
  expect(farthest).toBeGreaterThan(4.8)
  expect(farthest).toBeLessThan(inspectionFocus)
})

test('the swept helmet stays below both service toggles, even midway through zoom and release', () => {
  const camera = new T.PerspectiveCamera(35, 1, 0.05, 6000)
  const pilot = new Pilot()
  const p = new T.Vector3()
  for (const release of [0, 0.5, 1]) {
    pilot.inspect(0, 2)
    pilot.helmetStroke(0.906 - 0.218 * release)
    pilot.liners[4]!.visible = release > 0
    pilot.root.position.set(0, 0.022, 0)
    pilot.root.updateMatrixWorld(true)
    // A cylinder through the furthest hinge at crown height bounds every
    // rotation, including those between discrete turntable angles.
    let crown = 0,
      radius = 0
    pilot.head.traverseVisible((mesh) => {
      if (!(mesh instanceof T.Mesh)) return
      const { index, attributes } = mesh.geometry
      for (const id of index.array) {
        p.fromBufferAttribute(attributes.position, id).applyMatrix4(mesh.matrixWorld)
        crown = Math.max(crown, p.y)
        radius = Math.max(radius, Math.hypot(p.x, p.z))
      }
    })
    expect(crown).toBeGreaterThan(0.7)
    expect(radius).toBeGreaterThan(release === 1 ? 0.28 : 0.2)
    for (const [w, h] of [
      [800, 450],
      [960, 540],
      [1024, 768],
      [1280, 720],
      [1920, 1080],
      [2560, 1080],
    ]) {
      camera.aspect = w / h
      for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
        for (const deployed of [0, 1]) {
          const center = inspectView(camera, zoom, 0, h, deployed, release)
          for (const z of [-radius, radius]) {
            const y = p.set(center, crown, z).project(camera).y
            expect((1 - y) * h * 0.5).toBeGreaterThan(h * 0.1125 + 37)
          }
        }
      }
    }
  }
})

test('portrait inspection fits the raised visor and turntable between the controls and cabinet', () => {
  const camera = new T.PerspectiveCamera(35, 1, 0.05, 6000)
  const p = new T.Vector3()
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1080, 1920],
  ]) {
    camera.aspect = width / height
    const selector = height - T.MathUtils.clamp(height * 0.42, 294, 440) - 48
    for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
      for (const release of [0, 1]) {
        for (const rails of [0, 1]) {
          const center = inspectView(camera, zoom, 0, height, rails, release)
          const crown = p.set(center, 0.781, 0.27).project(camera)
          expect(Math.abs(crown.x)).toBeLessThan(1e-6)
          expect((1 - crown.y) * height * 0.5).toBeGreaterThan(98)
          if (!zoom) {
            const rim = p.set(center, -1.099, 0.705).project(camera)
            expect((1 - rim.y) * height * 0.5).toBeLessThan(selector)
          }
        }
      }
    }
  }
})

test('the inspection camera keeps bright service lamps outside the closed helmet silhouette', () => {
  const stand = new T.Group()
  const { fixtures } = serviceBay(stand)
  const { position } = fixtures.geometry.attributes
  const indices = fixtures.geometry.index!
  const camera = new T.PerspectiveCamera(35, 1, 0.05, 6000)
  const corner = new T.Vector3()
  const face = new T.Box3()
  // Project the fixtures onto the plane through the pivot. Reserve
  // 400 mm for the fairing, the ear bearings and a clear rim.
  const crown = new T.Box3(new T.Vector3(-0.2, 0.348, -1), new T.Vector3(0.2, 0.788, 1))
  expect(indices.count).toBeGreaterThan(0)
  for (const [width, height] of [
    [800, 450],
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 810],
  ]) {
    camera.aspect = width / height
    const center = inspectView(camera, 1, 0, height)
    stand.position.set(center, -1.099, 0)
    stand.rotation.y = bayAngle(camera, center)
    stand.updateMatrixWorld(true)
    let overlaps = 0
    for (let i = 0; i < indices.count; i += 3) {
      face.makeEmpty()
      for (let j = 0; j < 3; j++) {
        corner.fromBufferAttribute(position, indices.getX(i + j)).applyMatrix4(fixtures.matrixWorld)
        corner.lerp(camera.position, -corner.z / (camera.position.z - corner.z))
        corner.x -= center
        face.expandByPoint(corner)
      }
      if (face.intersectsBox(crown)) overlaps++
    }
    expect(overlaps).toBe(0)
  }
})

test('inspection frames the platform above the finish selector and culls only concealed water', () => {
  const stand = new T.Group()
  const { toSill, exterior } = serviceBay(stand)
  checkFaces(stand)
  const sill = toSill.clone().invert()
  const point = new T.Vector3()
  const camera = new T.PerspectiveCamera(35, 1, 0.05, 6000)
  const sizes = [
    [800, 450],
    [960, 540],
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 810],
    [1920, 1080],
  ]
  for (const [width, height] of sizes) {
    camera.aspect = width / height
    for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
      for (const scan of [0, 0.5, 1]) {
        stand.position.set(inspectView(camera, zoom, scan * zoom, height), -1.099, 0)
        if (!zoom) {
          const low = point.set(0, 0, 0.705).add(stand.position).project(camera)
          expect((low.y + 1) * height * 0.5).toBeGreaterThan(height * 0.03 + 38)
        }
        const visible = exterior(camera)
        if (zoom === 1 && width / height < 2) expect(visible).toBe(false)
        for (const x of [-2.41, 0, 2.41]) {
          for (const y of [0.1, 1.5, 2.9]) {
            point.set(x, y, 0).applyMatrix4(sill).add(stand.position).project(camera)
            if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) expect(visible).toBe(true)
          }
        }
      }
    }
  }
})

test('the drive collar stands ahead of the shutter, with a continuous hot lens in its recess', () => {
  const model = aircraft('core')
  const [hull, lamps] = model.children
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1))
  function scan(x: number) {
    ray.ray.origin.set(x, -0.68, 25)
    return ray.intersectObject(model, true)[0]
  }
  const rim = scan(1.563),
    blade = scan(0.67),
    centre = scan(0.005)
  expect(rim.object).toBe(hull)
  expect(blade.object).toBe(hull)
  expect(centre.object).toBe(lamps)
  expect(rim.point.z).toBeGreaterThan(centre.point.z + 0.1)
  expect(centre.point.z).toBeGreaterThan(blade.point.z + 0.2)
  // Two samples on the same triangle see a graded emitter rather
  // than a solid strip between consecutive radii.
  function green(x: number) {
    const hit = scan(x)
    expect(hit.object).toBe(lamps)
    const rgb = (lamps as T.Mesh).geometry.attributes.color
    const { a, b, c } = hit.face!,
      weights = hit.barycoord!
    return rgb.getY(a) * weights.x + rgb.getY(b) * weights.y + rgb.getY(c) * weights.z
  }
  expect(green(0.145)).toBeGreaterThan(green(0.182) + 0.17)
})

test('the shield contacts both parallax lenses before their retaining rings', () => {
  const h = -0.569
  for (const sign of [-1, 1]) {
    const x = sign * 2.832
    const hit = contact('core', { x, h, z: 26 }, { x, h, z: 22 })!
    const centre = 26 - 4 * hit.time
    expect(centre - suitRadius * hit.normal.z).toBeCloseTo(23.969, 2)
    expect(sign * hit.normal.x).toBeCloseTo(-0.123, 2)
    expect(hit.normal.h).toBeCloseTo(-0.089, 2)
  }
})

for (const kind of ['seeker', 'drone', 'core', 'turbine', 'turret', 'wreck'] as const)
  test(kind + ' has unit surface normals and nonzero area at every cap', () => checkFaces(aircraft(kind)))

test('parked fighters retain unit surface normals through batching', () =>
  checkFaces(squadron(new T.Group())))

test('folding a wing through a right angle preserves the full airfoil thickness', () => {
  const yard = new Yard()
  wing(
    yard,
    0xaaaaaa,
    [
      [1, 0, 1, -1, 0.13],
      [1, 2, 0, -1, 0.072],
    ],
    1,
    0x999999,
    Math.PI / 2,
  )
  const g = yard.geometry()
  g.computeBoundingBox()
  expect(g.boundingBox!.min.x).toBeCloseTo(1 - 0.13, 6)
  expect(g.boundingBox!.max.x).toBeCloseTo(1 + 0.13 * 0.85, 6)
  checkFaces(new T.Mesh(g))
})

test('the far squadron omits internal hardware and returns to the original draw range without uploads', () => {
  const group = squadron(new T.Group())
  const gear = (group.children[2] as T.InstancedMesh).geometry
  const initial = { ...gear.drawRange },
    index = gear.index
  group.setRange(126)
  expect(gear.drawRange.start).toBe(initial.count)
  expect(gear.drawRange.count).toBeLessThan(initial.count / 10)
  expect(gear.drawRange.count + gear.drawRange.start).toBe(index!.count)
  group.setRange(125)
  expect(gear.drawRange).toEqual(initial)
  expect(gear.index).toBe(index)
  expect(index!.version).toBe(0)
})

test('all four arresting wires span both sheaves outside the largest recovery circle', () => {
  const yard = new Yard()
  arrestingGear(yard)
  const g = yard.geometry()
  checkFaces(new T.Mesh(g))
  g.computeBoundingBox()
  expect(wires).toHaveLength(4)
  expect(g.boundingBox!.max.z).toBeLessThan(-10)
  for (const z of wires) {
    const pos = g.attributes.position
    const span = new T.Box3()
    for (let i = 0; i < pos.count; i++)
      if (Math.abs(pos.getZ(i) - z) < 0.042 && pos.getY(i) > 0.09)
        span.expandByPoint(new T.Vector3().fromBufferAttribute(pos, i))
    expect(span.min.x).toBeLessThan(-13.8)
    expect(span.max.x).toBeGreaterThan(13.8)
  }
})

test('a four-corner panel that ends in a point preserves only its live triangle', () => {
  const yard = new Yard()
  const o = [0, 0, 0] as const
  yard.facet(0, [...o], [...o], [1, 0, 0], [0, 1, 0])
  yard.facet(0, [...o], [1, 0, 0], [0, 1, 0], [0, 1, 0])
  const group = new T.Group()
  const mesh = yard.flush(group, new T.MeshStandardMaterial())
  expect(mesh.geometry.index!.count).toBe(6)
  checkFaces(group)
})

test('the catapult rollers sit on their tracks and the lamp housings clear both platform lifts', () => {
  const frame = new Yard()
  launchGear(frame)
  const geometry = frame.geometry()
  checkFaces(new T.Mesh(geometry))
  const points = geometry.attributes.position
  for (const side of [-1, 1]) {
    const z = side < 0 ? track.port : track.starboard
    const halfExtent = new T.Vector3()
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i)
      if (x * side <= 0) continue
      halfExtent.x = Math.max(halfExtent.x, Math.abs(x - side * track.offset))
      halfExtent.y = Math.max(halfExtent.y, points.getY(i))
      halfExtent.z = Math.max(halfExtent.z, Math.abs(points.getZ(i) - z))
    }
    expect(halfExtent.x).toBeLessThan(0.58)
    expect(halfExtent.y).toBeGreaterThan(0.3)
    expect(halfExtent.z).toBeLessThan(2.41)
    for (let k = -10; k <= 10; k++) {
      const edge = outboard(plan, side, (side < 0 ? -97 : -115) + k)
      const lift = side < 0 ? 37.3 : 31.55
      expect(side * edge - 0.225 - lift).toBeGreaterThan(0.35)
    }
  }
})

test('the watch stations, mast and signal galleries survive the wet-deck reflection pass', () => {
  const frame = new Yard(),
    glass = new Yard(),
    lamps = new Yard(),
    beacons = new Yard()
  aftBridge(frame, lamps)
  forwardBridge(frame, lamps)
  galleries(frame, lamps)
  watchStations(frame, glass, lamps, beacons)
  signalMast(frame, beacons)
  slewingRing(frame)
  for (const part of [frame, glass, lamps, beacons]) checkFaces(new T.Mesh(part.geometry()))
})

test('the radar does not strike the fixed aerials as it turns', () => {
  const array = new Yard(),
    frame = new Yard()
  rotatingArray(array)
  signalMast(frame, new Yard())
  const radar = array.geometry(),
    mast = frame.geometry()
  checkFaces(new T.Mesh(radar))
  radar.computeBoundingBox()
  const [x, base, z] = bearing
  const { min, max } = radar.boundingBox!
  const swept = Math.hypot(Math.max(-min.x, max.x), Math.max(-min.z, max.z))
  const positions = mast.attributes.position,
    indices = mast.index!
  // A box around each fixed triangle gives a conservative bound even
  // when the ends of a rail stand clear and the middle passes underneath.
  const box = new T.Box3(),
    point = new T.Vector3()
  let separation = Infinity
  for (let i = 0; i < indices.count; i += 3) {
    box.makeEmpty()
    for (let k = 0; k < 3; k++) box.expandByPoint(point.fromBufferAttribute(positions, indices.getX(i + k)))
    box.clampPoint(point.set(x, base, z), point)
    const side = Math.hypot(point.x - x, point.z - z) - swept
    const below = base + min.y - box.max.y
    const above = box.min.y - base - max.y
    separation = Math.min(separation, Math.max(side, below, above))
  }
  expect(separation).toBeGreaterThan(0.1)
  expect(Number.isFinite(separation)).toBe(true)
})

test('both ladder wells pass through the upper gallery and land on the lower one', () => {
  const frame = new Yard()
  galleries(frame, new Yard())
  const walk = new T.Mesh(frame.geometry(), new T.MeshBasicMaterial({ side: T.DoubleSide }))
  const depth = (x: number, z: number) => {
    const ray = new T.Raycaster(new T.Vector3(x, 8.8, z), new T.Vector3(0, -1, 0))
    return ray.intersectObject(walk)[0]?.point.y
  }
  for (const x of ladderXs) {
    for (const dx of [-0.415, 0, 0.415]) {
      expect(depth(x + dx, -96.271)).toBeCloseTo(3.3535, 3)
      expect(depth(x + dx, -97.074)).toBeCloseTo(8.2135, 3)
    }
    for (const dx of [-0.563, 0.563]) expect(depth(x + dx, -96.271)).toBeCloseTo(8.2135, 3)
  }
})

test('the flared stem, rolled bilge and overhanging flight deck have sound geometry', () => {
  const frame = new Yard(),
    lamps = new Yard()
  waterline(frame, lamps)
  for (const part of [frame, lamps]) checkFaces(new T.Mesh(part.geometry()))
  for (const [s, w] of [
    [0, 0.18],
    [29, 13],
    [85, 20],
    [157, 23],
    [270, 23],
    [299, 17],
  ]) {
    for (const side of [-1, 1]) {
      expect(plateAt(side, s, -14)).toEqual([side * w, -14, s - 240])
      expect(side * plateAt(side, s, -6)[0]).toBeGreaterThan(w)
      expect(side * plateAt(side, s, -24)[0]).toBeLessThan(w)
    }
  }
})

test('every hidden hull triangle projects strictly inside the convex deck mask', () => {
  const frame = new Yard(),
    lamps = new Yard()
  const outer = waterline(frame, lamps)
  const full = frame.geometry()
  const { position } = full.attributes
  const indices = full.index!
  const bounds = (start: number, end: number) => {
    const box = new T.Box3(),
      p = new T.Vector3()
    for (let i = start; i < end; i++) box.expandByPoint(p.fromBufferAttribute(position, indices.getX(i)))
    return box
  }
  // The distant index range still carries both the deck lip and the
  // submerged keel. The silhouettes must meet even below the flight deck.
  const lip = bounds(outer.start, outer.steel)
  const hull = bounds(outer.steel, outer.end)
  expect(lip.max.y).toBeGreaterThan(-0.01)
  expect(lip.min.y).toBeLessThan(hull.max.y)
  expect(hull.min.y).toBeLessThan(-25)
  expect(hull.min.z).toBeLessThan(-240)
  expect(hull.max.z).toBeGreaterThan(59)
  expect(outer.end - outer.start).toBeLessThan(indices.count / 2)
  for (const [yard, begin] of [
    [frame, outer.steel],
    [lamps, outer.lights],
  ] as const) {
    const geo = yard.geometry(),
      p = geo.attributes.position
    let outside = 0
    for (let i = begin; i < geo.index!.count; i++) {
      const k = geo.index!.getX(i)
      if (p.getY(k) >= 0 || !underDeck(p.getX(k), p.getZ(k))) outside++
    }
    expect(geo.index!.count).toBeGreaterThan(begin)
    expect(outside).toBe(0)
  }
  // At every deck edge the mask stops inboard, including the clipped
  // corners of the bow. Side flare and outboard cradles always render.
  for (let i = 0; i < plan.length; i++) {
    const [x, z] = plan[i],
      [endX, endZ] = plan[(i + 1) % plan.length]
    const steps = Math.ceil(Math.hypot(endX - x, endZ - z) * 10)
    let covered = false
    for (let k = 0; k < steps; k++)
      covered ||= underDeck(x + ((endX - x) * k) / steps, z + ((endZ - z) * k) / steps)
    expect(covered).toBe(false)
  }
  expect(underDeck(0, 0)).toBe(true)
})

test('the visor clears every rotating vane without reserving empty air around the engine', () => {
  const body = new Yard(),
    lamp = new Yard()
  wreck(body, lamp)
  const p = new T.Vector3()
  let far = 0
  for (const mesh of [body, lamp]) {
    const points = mesh.geometry().attributes.position
    for (let i = 0; i < points.count; i++) far = Math.max(far, p.fromBufferAttribute(points, i).length())
  }
  expect(far).toBeLessThanOrEqual(wreckRadius)
  expect(far).toBeGreaterThan(wreckRadius - 0.1)
})

// Shoot through the attachment plane in both directions. An edge can
// cross an aperture even when the strut endpoints are outside its rim.
test('the turbine supports clear both compressors and exhaust ducts', () => {
  const g = (aircraft('core').children[0] as T.Mesh).geometry
  const p = g.getAttribute('position'),
    indices = g.getIndex()!
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    hit = new T.Vector3()
  const { x, h } = stations.turbine
  for (const side of [-1, 1]) {
    for (const [z, direction, radius] of [
      [1.61, 1, 4.82],
      [-10.11, -1, 2.89],
    ]) {
      const axis = new T.Ray(new T.Vector3(side * x, h, z), new T.Vector3(0, 0, direction))
      let clearance = Infinity
      const edge = (u: T.Vector3, v: T.Vector3) => {
        if (direction * (u.z - z) < 0 && direction * (v.z - z) < 0) return
        clearance = Math.min(clearance, axis.distanceSqToSegment(u, v))
      }
      for (let i = 0; i < indices.count; i += 3) {
        a.fromBufferAttribute(p, indices.getX(i))
        b.fromBufferAttribute(p, indices.getX(i + 1))
        c.fromBufferAttribute(p, indices.getX(i + 2))
        if (axis.intersectTriangle(a, b, c, false, hit)) clearance = 0
        edge(a, b)
        edge(b, c)
        edge(c, a)
      }
      expect(Math.sqrt(clearance)).toBeGreaterThan(radius)
    }
  }
})
