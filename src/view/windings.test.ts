import { recordedIntercept } from '../legacy/cameraFixtures'
import * as T from 'three'
import { test, expect } from 'vitest'
import { STEP } from '../sim/flight'
import { stage } from './stage'
import { filings } from './filings'
import { Finish } from './suit/finish'
import { Pilot } from './pilot'
import { energize } from './suit/windings'

test('the chest powers up from the last compression tick and responds to the combat bus', () => {
  const output = new T.Vector4()
  const read = (tick: number) => energize(output, stage('receiver', tick)!.s, false, tick * STEP)
  expect(read(32).toArray()).toEqual([0, 0, 0, 0])
  expect(read(33).x).toBe(0)
  expect(read(40).x).toBeCloseTo(0.5, 2)
  expect(read(48).x).toBe(1)
  const s = stage('supersonic-flight')!.s
  s.mission!.charge = 36
  s.mission!.beam = s.boost = 0
  s.thrust = false
  const idle = energize(output, s, false, 1).y
  expect(output.w).toBe(0.36)
  s.thrust = true
  const burning = energize(output, s, false, 1).y
  expect(burning).toBeGreaterThan(idle)
  s.mission!.beam = 1
  s.mission!.charge = 0
  expect(energize(output, s, false, 1).y).toBeGreaterThan(burning)
  expect(output.w).toBe(0)
})

test('both palm ports go dark on inhibit and can still carry thrust with the triggers safe', () => {
  const { coating, wrists } = new Pilot()
  const shader = {
    uniforms: {},
    vertexShader: '',
    fragmentShader: '',
  } as T.WebGLProgramParametersWithUniforms
  coating.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  const spec: T.Vector4[] = shader.uniforms.finish.value
  const ports = [Finish.Throat, Finish.Injector]
  for (const [, emitter] of wrists) {
    const face = (emitter.children[0] as T.Mesh).geometry.getAttribute('coating')
    const slots = new Set(Array.from({ length: face.count }, (_, i) => face.getX(i)))
    for (const id of ports) expect(slots.has(id)).toBe(true)
    expect(slots.has(Finish.White)).toBe(false)
  }
  const light = () => ports.map((id) => spec[id].w)
  coating.palms(true, 1, 0)
  expect(light()).toEqual([0, 0])
  coating.current.x = 1
  coating.palms(true, 0, 0)
  const idle = light()
  coating.palms(true, 1, 0)
  const charged = light()
  coating.project(0)
  coating.set(5)
  expect(light()).toEqual(charged)
  coating.palms(false, 1, 0)
  expect(light()).toEqual([0, 0])
  coating.palms(false, 0, 1)
  for (const [i, power] of light().entries()) {
    expect(idle[i]).toBeGreaterThan(0)
    expect(charged[i]).toBeGreaterThan(idle[i])
    expect(power).toBeGreaterThan(charged[i])
  }
})

test('both light guides and their return path stay on the moving jaw that carries them', () => {
  const pilot = new Pilot()
  for (const [i, side] of [-1, 1].entries()) {
    const g = (pilot.parts[3].children[i] as T.Mesh).geometry
    const { coating, position } = g.attributes
    const count = [0, 0]
    let minGap = Infinity,
      ring = 0
    for (let n = 0; n < g.index!.count; n++) {
      const k = g.index!.getX(n)
      const material = coating.getX(k)
      if (material === Finish.Winding) ring++
      if (material !== Finish.Filament) continue
      minGap = Math.min(minGap, side * position.getX(k))
      count[+(position.getY(k) > 0.125)]++
    }
    expect(minGap).toBeGreaterThan(0.004)
    expect(ring).toBeGreaterThan(0)
    expect(Math.min(...count)).toBeGreaterThan(0)
  }
})

test('the two halves of the charge ring meet with the same channel width and UV direction', () => {
  const pilot = new Pilot()
  for (const [i, side] of [-1, 1].entries()) {
    const { attributes, index } = (pilot.parts[3].children[i] as T.Mesh).geometry
    const { coating, position, uv } = attributes
    const seam = new Set<number>()
    let clearance = Infinity
    for (let n = 0; n < index!.count; n++) {
      const k = index!.getX(n)
      if (coating.getX(k) !== Finish.Winding) continue
      const x = position.getX(k)
      clearance = Math.min(clearance, side * x)
      if (Math.abs(x) > 1e-7) continue
      // The shader integrates a 1 mm filament across a 3.6 mm channel.
      const y = position.getY(k) - 0.133
      const across = uv.getY(k)
      expect(Math.abs(y)).toBeCloseTo(0.0414 - 0.0036 * across, 6)
      seam.add(Math.sign(y) * (1 + across))
    }
    expect(clearance).toBeGreaterThanOrEqual(-1e-7)
    expect(seam).toEqual(new Set([-2, -1, 1, 2]))
  }
})

test('the split emitter exposes a dark centre and an unobscured circular plasma channel', () => {
  const pilot = new Pilot(),
    chest = pilot.parts[3]
  pilot.clamp(3, 1)
  pilot.root.updateMatrixWorld(true)
  const casting = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1))
  for (const side of [-1, 1]) {
    for (let i = -6; i <= 6; i++) {
      const angle = (i * Math.PI) / 16
      for (const [radius, material] of [
        [0.008, Finish.Shutter],
        [0.0275, Finish.Filament],
        [0.0396, Finish.Winding],
      ]) {
        casting.ray.origin.set(
          side * radius * Math.cos(angle),
          0.133 + radius * Math.sin(angle) + pilot.torso.position.y,
          0.395,
        )
        const first = casting.intersectObject<T.Mesh>(chest, true).find((h) => h.object.visible)!
        expect(first.object.geometry.attributes.coating.getX(first.face!.a)).toBe(material)
      }
    }
  }
})

test('advancing and seeking a contact give the same two sources, wind, impulse and exposure age', () => {
  function measure(lag: number) {
    const s = stage('receiver', 33 + lag)!.s
    s.v = 75
    const scene = new T.Scene()
    const field = filings(scene)
    const mesh = scene.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
    const flash = new T.PointLight(0xffffff, 0)
    field.seat(new T.Group(), s, 3, 1)
    field.advance((7 - lag) * STEP)
    field.expose(flash)
    expect(mesh.visible).toBe(true)
    const { seat, current, impulse } = mesh.geometry.attributes
    const points = new Set<number>()
    const ages = []
    for (let i = 0; i < mesh.geometry.instanceCount; i++) {
      points.add(Math.sign(seat.getX(i)))
      expect(current.getY(i)).toBe(75)
      ages.push(Math.round(1e6 * (mesh.material.uniforms.clock.value - seat.getW(i))))
    }
    expect(points).toEqual(new Set([-1, 1]))
    field.advance(0.29)
    field.expose(flash)
    expect(mesh.visible).toBe(false)
    return { ages, velocity: impulse.array.slice(0, mesh.geometry.instanceCount * 4) }
  }
  expect(measure(7)).toEqual(measure(0))
})

test('the two guide contacts fire once on the moving pins and reset on seek', () => {
  const pilot = new Pilot(),
    helmet = pilot.parts[4]
  const scene = new T.Scene(),
    field = filings(scene)
  const mesh = scene.children[0] as T.Mesh<T.InstancedBufferGeometry>
  const { seat } = mesh.geometry.attributes
  const tip = new T.Vector3(),
    speck = new T.Vector3()
  function visit(tick: number) {
    const { s } = stage('canopy', tick)!
    pilot.helmetStroke(tick / 34)
    field.guide(helmet, s, 1)
  }
  const count = () => mesh.geometry.instanceCount
  field.reset()
  visit(29)
  expect(count()).toBe(0)
  visit(30)
  const fired = count()
  expect(fired).toBeGreaterThan(1)
  for (let i = 0; i < fired; i++) {
    // The burst packs the port emitter first, including the odd particle.
    const pin = helmet.children[2 * i < fired ? 0 : 1].getObjectByName('visor pin')!
    pin.localToWorld(tip.set(0, 0, 0.004))
    speck.fromBufferAttribute(seat, i)
    expect(tip.distanceTo(speck)).toBeLessThan(1e-6)
  }
  const sources = seat.array.slice(0, fired * 4)
  visit(30)
  visit(31)
  expect(count()).toBe(fired)
  field.reset()
  visit(34)
  expect(count()).toBe(0)
  visit(30)
  expect(count()).toBe(fired)
  expect(seat.array.slice(0, fired * 4)).toEqual(sources)
})

test('the arc clears each finished surface and follows the sliding pin through a bank', () => {
  const pilot = new Pilot()
  const scene = new T.Scene()
  const field = filings(scene)
  const left = new T.PointLight(),
    right = new T.PointLight()
  const ray = new T.Raycaster()
  const mesh = scene.children[0] as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  const pair: T.Vector4[] = mesh.material.uniforms.terminal.value
  const { s } = recordedIntercept(3214)!
  function inspect(part: T.Group, tilt: number) {
    pilot.root.rotation.set(tilt, -0.41, 0.68)
    pilot.root.position.set(0.19, -0.08, 0.31)
    left.intensity = right.intensity = 0
    field.expose(left, right)
    expect(left.intensity).toBeGreaterThan(0)
    expect(right.intensity).toBe(left.intensity)
    part.updateWorldMatrix(true, true)
    for (const [j, light] of [left, right].entries()) {
      const { x, y, z } = pair[j]
      const origin = new T.Vector3(x, y, z)
      ray.set(origin, origin.clone().sub(light.position).normalize())
      const strike = ray.intersectObject(part, true).find((hit) => hit.object.visible)!
      expect(strike.distance).toBeGreaterThan(0.0024)
      expect(strike.distance).toBeLessThan(0.0028)
    }
  }
  for (const [id, part] of pilot.parts.entries()) {
    field.reset()
    pilot.clamp(id, 1)
    const c = s.parts[id].coupling!
    s.ticks = Math.ceil(c.at + c.duration / STEP)
    field.seat(part, s, id, 1)
    inspect(part, 0.21 * id)
  }
  field.reset()
  const helmet = pilot.parts[4]
  pilot.helmetStroke(30 / 34)
  field.guide(helmet, stage('canopy', 30)!.s, 1)
  for (let tick = 30; tick < 34; tick++) {
    pilot.helmetStroke(tick / 34)
    inspect(helmet, 0.05 * (tick - 30))
    field.advance(STEP)
  }
})

test('a busy weapon keeps its light and the closest powered socket takes the remaining one', () => {
  const field = filings(new T.Scene())
  const flash = new T.PointLight(0xffffff, 0)
  const weapon = new T.PointLight(0x00aaff, 1.4)
  weapon.position.set(0, 0.6, 0.43)
  field.seat(new T.Group(), stage('receiver', 34)!.s, 3, 1)
  for (const side of [-1, 1]) {
    flash.intensity = 0
    field.expose(flash, weapon, new T.Vector3(side, 0, 1))
    expect(Math.sign(flash.position.x)).toBe(side)
    expect(weapon.position.toArray()).toEqual([0, 0.6, 0.43])
    expect(weapon.intensity).toBe(1.4)
    expect(weapon.color.getHex()).toBe(0x00aaff)
  }
  flash.intensity = 4
  weapon.intensity = 0
  field.expose(flash, weapon)
  expect(flash.intensity).toBe(4)
  expect(weapon.intensity).toBe(0)
  field.advance(0.11)
  flash.intensity = 0
  field.expose(flash, weapon)
  expect(flash.intensity + weapon.intensity).toBe(0)
})
