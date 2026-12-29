import { aircraft } from './fleet'
import { barrel, shipFrame, train, stations } from '../sim/gunship'
import { squadron } from './squadron'
import * as T from 'three'
import { expect, test } from 'vitest'
import { launch } from '../sim/flight'
import { sortie } from '../sim/mission'
import { enemies, spawn, wave, weapons } from '../sim/encounter'
import { orient, point } from '../sim/navigation'
import { battle } from './battle'
import { Pilot } from './pilot'

function layer(root: T.Object3D, name: string) {
  const mesh = root.getObjectByName(name) as T.Mesh<T.InstancedBufferGeometry>
  expect(mesh.geometry).toBeInstanceOf(T.InstancedBufferGeometry)
  return mesh
}

test('sortie exit and restart drain combat mist, beams, sparks and flashes', () => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    draw = battle(scene, new T.Texture(), new T.DataTexture())
  const s = launch(4000),
    m = sortie(s, true)
  spawn(m, 'seeker', point(5, 1600, 10), 12)
  m.blasts.push({ ...point(0, 1700, 20), age: 0.2, size: 10 })
  m.beamEnd = point(0, 1500, 20)
  m.shield = 1
  draw(s, pilot, 1)
  const root = scene.children[0]
  const mist = root.children.find(
    (c) => c instanceof T.Mesh && c.geometry.getAttribute('centerSize'),
  ) as T.Mesh<T.InstancedBufferGeometry>
  const lines = layer(root, 'Tracers')
  const lights = layer(root, 'Light sources')
  expect(mist.geometry.instanceCount).toBeGreaterThan(38)
  expect(lines.geometry.instanceCount).toBeGreaterThan(0)
  expect(lights.geometry.instanceCount).toBeGreaterThan(8)
  const fire = root.children.find(
    (c) => c instanceof T.Mesh && c.geometry.getAttribute('sphere'),
  ) as T.Mesh<T.InstancedBufferGeometry>
  expect(fire.geometry.instanceCount).toBe(1)
  expect(lights.renderOrder).toBeLessThan(fire.renderOrder)
  expect(lines.renderOrder).toBeGreaterThan(fire.renderOrder)
  const fresh = launch(4000)
  draw(fresh, pilot, 2)
  expect(scene.children.every((c) => !c.visible)).toBe(true)
  expect(mist.geometry.instanceCount).toBe(0)
  expect(fire.geometry.instanceCount).toBe(0)
  expect(lines.geometry.instanceCount).toBe(0)
  expect(lights.geometry.instanceCount).toBe(0)
  expect(lights.visible).toBe(false)
  expect(lines.visible).toBe(false)
  sortie(fresh, true).pod = undefined
  draw(fresh, pilot, 3)
  expect(root.visible).toBe(true)
  expect(mist.visible).toBe(false)
  expect(lines.geometry.instanceCount).toBe(0)
  expect(lights.visible).toBe(true)
  expect(lights.geometry.instanceCount).toBe(8)
  const sources = lights.geometry.attributes.originSize
  for (let i = 0; i < 8; i++) expect(sources.getW(i)).toBeGreaterThan(0)
  expect(root.children.some((c) => c instanceof T.Sprite && c.visible)).toBe(false)
})

test('missing turbine trails sparks until the hardpoint returns', () => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    draw = battle(scene, new T.Texture(), new T.DataTexture())
  const s = launch(4000),
    m = sortie(s, true)
  m.targets = []
  wave(s, m, 3)
  const root = scene.children[0]
  const lines = layer(root, 'Tracers')
  draw(s, pilot, 1)
  const jets = layer(root, 'engine flow')
  expect(jets.geometry.instanceCount).toBe(4)
  const baseline = lines.geometry.instanceCount
  const turbine = m.targets.find((t) => t.kind === 'turbine')!
  m.targets = m.targets.filter((t) => t !== turbine)
  draw(s, pilot, 2)
  expect(jets.geometry.instanceCount).toBe(3)
  expect(lines.geometry.instanceCount).toBeGreaterThan(baseline)
  m.targets.push(turbine)
  draw(s, pilot, 3)
  expect(lines.geometry.instanceCount).toBe(baseline)
  expect(jets.geometry.instanceCount).toBe(4)
  draw(launch(4000), pilot, 4)
  expect(jets.geometry.instanceCount).toBe(0)
  expect(jets.visible).toBe(false)
})

test('parked aircraft share the same three draws, with tire patches at deck height', () => {
  const host = new T.Group()
  const group = squadron(host)
  expect(group.children).toHaveLength(3)
  for (const model of group.children as T.InstancedMesh[]) {
    expect(model.count).toBe(12)
    const { position, normal } = model.geometry.attributes
    expect(position.array.every(Number.isFinite)).toBe(true)
    expect(normal.array.every(Number.isFinite)).toBe(true)
    model.geometry.computeBoundingBox()
    const box = model.geometry.boundingBox!
    expect(box.min.y).toBeGreaterThanOrEqual(-0.001)
  }
  const gear = group.children[2] as T.InstancedMesh
  expect(gear.geometry.boundingBox!.min.y).toBeCloseTo(0, 2)
  const hull = group.children[0] as T.InstancedMesh
  expect(hull.geometry.boundingBox!.max.y).toBeGreaterThan(5)
})

test('the rendered hardpoints align with the hit positions through bank, damage and restored shields', () => {
  const scene = new T.Scene(),
    pilot = new Pilot(),
    draw = battle(scene, new T.Texture(), new T.DataTexture())
  const s = launch(4000, { theatre: 3 }),
    m = sortie(s, true)
  m.targets = []
  wave(s, m, 5)
  m.elapsed = 1.375
  enemies(s, m)
  const core = m.targets.find((t) => t.kind === 'core')!
  const root = scene.children[0]
  function check() {
    draw(s, pilot, m.elapsed)
    scene.updateMatrixWorld()
    const hull = root.children.find((g) => g.name === 'core' && g.visible)!
    const fans = root.children.filter((g) => g.name === 'turbine' && g.visible)
    expect(fans).toHaveLength(2)
    const jets = layer(root, 'engine flow')
    const mouths = jets.geometry.getAttribute('mouth')
    const exits = Array.from({ length: jets.geometry.instanceCount }, (_, i) =>
      hull.worldToLocal(new T.Vector3().fromBufferAttribute(mouths, i)),
    ).sort((a, b) => a.x - b.x)
    const centers = [
      [-28, 1, -13.62],
      [-9.12, 1.06, -23.16],
      [9.12, 1.06, -23.16],
      [28, 1, -13.62],
    ]
    expect(exits).toHaveLength(centers.length)
    for (let i = 0; i < exits.length; i++)
      expect(exits[i].distanceTo(new T.Vector3().fromArray(centers[i]))).toBeLessThan(0.0001)
    for (const g of fans) {
      const p = hull.worldToLocal(g.position.clone())
      expect(Math.abs(p.x)).toBeCloseTo(28, 7)
      expect(p.y).toBeCloseTo(1, 7)
      expect(p.z).toBeCloseTo(0, 7)
      const rotor = g.getObjectByName('compressor') as T.Mesh
      expect(rotor.rotation.z).not.toBe(0)
      expect(rotor.geometry.attributes.normal.array.every(Number.isFinite)).toBe(true)
      expect(rotor.geometry.attributes.state.getX(0)).toBeLessThan(0.5)
    }
    for (const g of root.children.filter((g) => g.name === 'turret' && g.visible)) {
      const t = m.targets.find((t) => t.kind === 'turret' && Math.abs(t.x - s.x - g.position.x) < 0.001)!
      const q = train(shipFrame(m), t, s).muzzle
      const actual = g.localToWorld(new T.Vector3(0, 0, barrel))
      expect(actual.distanceTo(new T.Vector3(q.x - s.x, q.h - s.h, s.z - q.z))).toBeLessThan(1e-6)
    }
  }
  check()
  m.targets = [core]
  core.hp = (core.max * 2) / 3 + 1
  m.charge = 100
  m.pod = undefined
  s.ticks = 180
  // Aim down the open centreline before testing the shield transition.
  orient(m.axes, Math.atan2(core.x - s.x, core.z - s.z),
    Math.atan2(core.h - s.h, Math.hypot(core.x - s.x, core.z - s.z)), 0)
  weapons(s, m, { beam: true })
  expect(m.shieldPhases).toBe(1)
  check()
})

test('successive catches share the fabric but keep the deployed harnesses independent', () => {
  const scene = new T.Scene()
  const draw = battle(scene, new T.Texture(), new T.DataTexture())
  const pilot = new Pilot()
  const s = launch(4000)
  const m = sortie(s, true)
  const crew = { ...m.pod!, heading: 0.44, age: 1.4 }
  m.pod = undefined
  m.chute = { ...crew, age: 0.31 }
  m.deployed.push({ ...crew, x: 23, h: s.h + 71, z: 138 })
  draw(s, pilot, 12)
  const wings: T.InstancedMesh[] = []
  scene.traverseVisible((o) => {
    if (o instanceof T.InstancedMesh && o.count === 34) wings.push(o)
  })
  expect(wings).toHaveLength(2)
  expect(wings[0].geometry).toBe(wings[1].geometry)
  expect(wings[0].instanceMatrix.array).not.toEqual(wings[1].instanceMatrix.array)
  expect(wings[1].frustumCulled).toBe(true)
  expect(wings[1].boundingSphere?.radius).toBeGreaterThan(4)
})

test('the top of the firing arc stays clear of the keel and both running turbines', () => {
  const hull = aircraft('core')
  for (const side of [-1, 1]) {
    const engine = aircraft('turbine')
    engine.position.set(stations.turbine.x * side, stations.turbine.h, 0)
    hull.add(engine)
  }
  hull.updateMatrixWorld()
  const axes = shipFrame({ bearing: 0, elapsed: 0 })
  const sight = new T.Raycaster()
  sight.near = 3.24 // start beyond the trainable receiver
  for (const side of [-1, 1]) {
    const x = stations.turret.x * side,
      h = stations.turret.h
    const mount = { x, h, z: 0, side }
    sight.ray.origin.set(x, h, 0)
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI) / 24
      const { muzzle, clear } = train(axes, mount, {
        x: x + Math.sin(a) * 100,
        h: h + 200,
        z: -Math.cos(a) * 100,
      })
      expect(clear).toBe(false)
      sight.ray.direction.set(muzzle.x - x, muzzle.h - h, -muzzle.z).normalize()
      expect(sight.intersectObject(hull, true).length).toBe(0)
    }
  }
})

test('convoy and siege aircraft stay visible, fly through the old wrap time, and clear on restart', () => {
  const scene = new T.Scene()
  const pilot = new Pilot(),
    draw = battle(scene, new T.Texture(), new T.DataTexture())
  const cargo = scene.getObjectByName('convoy') as T.InstancedMesh
  const navy = scene.getObjectByName('armada') as T.InstancedMesh
  const a = new T.Matrix4(),
    b = new T.Matrix4()
  const centre = (g: T.InstancedMesh, k: number) => {
    g.getMatrixAt(k, a)
    return new T.Vector3().setFromMatrixPosition(a)
  }
  for (const theatre of [2, 3] as const) {
    const s = launch(4000, { theatre })
    sortie(s, true)
    draw(s, pilot, 0)
    const formation = theatre === 2 ? cargo : navy
    expect(cargo.visible).toBe(theatre === 2)
    expect(navy.visible).toBe(theatre === 3)
    expect(formation.count).toBe(6)
    expect(formation.geometry.index!.count / 3).toBeLessThan(5000)
    const initial = centre(formation, 0)
    expect(initial.z).toBeLessThan(-800)
    expect(initial.y).toBeGreaterThan(100)
    s.x += 173
    s.h -= 19
    s.z += 57
    draw(s, pilot, 0)
    expect(centre(formation, 0).distanceTo(initial.add(new T.Vector3(-173, 19, 57)))).toBeLessThan(0.001)
    if (theatre === 3) {
      s.ticks = 6749
      draw(s, pilot, 6749 / 120)
      formation.getMatrixAt(0, b)
      s.ticks++
      draw(s, pilot, 6750 / 120)
      const delta = centre(formation, 0).sub(new T.Vector3().setFromMatrixPosition(b))
      expect(delta.length()).toBeGreaterThan(0.5)
      expect(delta.length()).toBeLessThan(0.52)
      const nose = new T.Vector3(0, 0, 1).transformDirection(b)
      expect(delta.normalize().dot(nose)).toBeGreaterThan(0.999)
    }
    s.ticks = 24000
    draw(s, pilot, 200)
    expect(formation.count).toBe(0)
    expect(formation.visible).toBe(false)
  }
  draw(launch(4000), pilot, 0)
  expect(navy.visible || cargo.visible).toBe(false)
})

test('a release lights the current pod vents even when the pack was just reattached', () => {
  const scene = new T.Scene()
  const pilot = new Pilot()
  const draw = battle(scene, new T.Texture(), new T.DataTexture())
  const s = launch(4000),
    m = sortie(s, true)
  m.locks = m.targets.slice(0, 2).map((o) => o.id)
  m.railTravel = 1
  weapons(s, m, {})
  const pack = pilot.parts[2]
  scene.add(pack)
  pack.position.y = 6
  pilot.positionRails(m.railTravel, 0, 0, 0, s.run.suit.capacity)
  scene.updateMatrixWorld()
  pilot.torso.add(pack)
  pack.position.setScalar(0)
  draw(s, pilot, 1)
  const light = layer(scene, 'Light sources').geometry
  const emitted = Array.from({ length: light.instanceCount }, (_, i) =>
    new T.Vector3().fromBufferAttribute(light.attributes.originSize, i),
  )
  for (const { pod } of pilot.rails) {
    const vent = pod.localToWorld(new T.Vector3(0, -0.089, 0))
    expect(Math.min(...emitted.map((p) => p.distanceTo(vent)))).toBeLessThan(1e-5)
  }
})
