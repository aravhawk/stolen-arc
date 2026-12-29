import * as T from 'three'
import { expect, test } from 'vitest'
import { launch, STEP } from '../sim/flight'
import { shipFrame } from '../sim/gunship'
import { fragment, hazards } from '../sim/hazards'
import { sortie } from '../sim/mission'
import { point } from '../sim/navigation'
import { attitude, battle } from './battle'
import { combustion } from './combustion'
import { Pilot } from './pilot'

test('a separated turbine inherits the wing attitude and spins independently across patrol changes', () => {
  const s = launch(4000),
    m = sortie(s, true)
  const scene = new T.Scene(),
    pilot = new Pilot()
  const draw = battle(scene, new T.Texture(), new T.DataTexture())
  m.targets = []
  m.elapsed = 2.73
  m.bearing = -1.14
  const parent = attitude(shipFrame(m))
  m.elapsed += STEP
  fragment(s, m, { ...point(40, s.h, 72), side: -1 })
  fragment(s, m, { ...point(-40, s.h, 72), side: 1 })
  const at = (age: number) => {
    for (const h of m.hazards) h.age = age
    draw(s, pilot, age)
    const engines = scene.children[0].children.filter((g) => g.name === 'wreck' && g.visible)
    expect(engines).toHaveLength(2)
    return engines.map((g) => parent.clone().invert().multiply(g.quaternion))
  }
  for (const q of at(0)) expect(q.angleTo(new T.Quaternion())).toBeLessThan(1e-6)
  const [port, starboard] = at(0.315)
  expect(port.angleTo(new T.Quaternion())).toBeGreaterThan(1)
  expect(port.x).toBeCloseTo(starboard.x, 7)
  expect(port.y).toBeCloseTo(-starboard.y, 7)
  expect(port.z).toBeCloseTo(-starboard.z, 7)
  m.elapsed = 0.17
  m.bearing = 1.83
  at(0.5)
  expect(at(0.315)[0].angleTo(port)).toBeLessThan(1e-6)
})

test('a shed puff follows buoyancy instead of the falling engine, including after a seek', () => {
  const s = launch(4000),
    m = sortie(s, true)
  const root = new T.Group()
  const draw = combustion(root, new T.DataTexture())
  const mesh = root.children[0] as T.Mesh<T.InstancedBufferGeometry>
  const gas = mesh.geometry.getAttribute('sphere')
  fragment(s, m, point(56, s.h - 86, 124), point(11, 22, -9))
  const flight = (ticks: number) => {
    for (let j = 0; j < ticks; j++)
      hazards(
        s,
        m,
        () => {
          throw Error('unexpected impact')
        },
        () => {},
      )
  }
  const render = () => {
    draw(s, [], 1, [], m.hazards)
    return [...gas.array.slice(0, 4 * mesh.geometry.instanceCount)]
  }
  flight(2)
  expect(render().length).toBe(4)
  flight(55)
  const tape = structuredClone(m.hazards)
  const before = render()
  expect(before).toHaveLength(32)
  const p = new T.Vector3().fromBufferAttribute(gas, 1)
  flight(3)
  render()
  const d = new T.Vector3().fromBufferAttribute(gas, 1).sub(p)
  expect(d.x).toBeCloseTo(1.83 * 3 * STEP, 4)
  expect(d.y).toBeCloseTo(6.91 * 3 * STEP, 4)
  expect(d.z).toBeCloseTo(0, 4)
  m.hazards = tape
  expect(render()).toEqual(before)
  m.hazards = []
  expect(render()).toEqual([])
  expect(mesh.visible).toBe(false)
})
