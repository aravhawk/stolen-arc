import * as T from 'three'
import { expect, test } from 'vitest'
import { theatres } from '../sim/campaign'
import { launch, neutral, releaseZ, roll, STEP } from '../sim/flight'
import { command, solution } from '../sim/guidance'
import { FlightRecorder } from '../sim/recorder'
import { docking, launchEye } from './docking'
import { Pilot } from './pilot'
import { Finish } from './suit/finish'
import { chestEye, rackEye, shellGuide } from './suit/harness'

test('four haul lines leave the machined wells on the moving plates', () => {
  const pilot = new Pilot()
  const sample = new T.Raycaster()
  for (const id of [2, 3]) {
    pilot.clamp(id, 0)
    const shell = pilot.parts[id]
    shell.rotation.set(-0.57, 0.36, 1.6)
    shell.position.set(-0.86, 0.34, 1.7)
    pilot.root.updateMatrixWorld(true)
    for (let j = 0; j < 2; j++) {
      const jaw = shell.children[j] as T.Mesh,
        well = launchEye(shell, id, j, new T.Vector3())
      const normal = new T.Vector3(0, 0, id === 2 ? 1 : -1).transformDirection(jaw.matrixWorld)
      sample.ray.origin.copy(well).addScaledVector(normal, 0.02)
      sample.ray.direction.copy(normal).negate()
      const hit = sample.intersectObject(jaw, false)[0]
      expect(hit.point.distanceTo(well)).toBeLessThan(0.0001)
      expect(jaw.geometry.attributes.coating.getX(hit.face!.a)).toBe(Finish.Rubber)
    }
  }
})

test('both drums take up the loose loop when the open jaws square up over the pilot', () => {
  const pilot = new Pilot(),
    guide = shellGuide()
  for (const [id, x, y, z] of [
    [2, 0.247, -0.285, -0.745],
    [3, -0.142, -0.332, 0.764],
  ]) {
    const shell = pilot.parts[id]
    pilot.clamp(id, 0)
    shell.position.set(x, y, z)
    pilot.root.updateMatrixWorld(true)
    for (let j = 0; j < 2; j++) {
      const path = guide(pilot, id, j, 1, 0.61, undefined)!
      let length = 0
      for (let i = 2; i <= 15; i++) length += path[i].distanceTo(path[i - 1])
      // The short swages still leave the sockets along their axes.
      expect(length - path[1].distanceTo(path[15])).toBeLessThan(0.011)
      for (let i = 3; i <= 10; i++) {
        const a = path[i].clone().sub(path[i - 1]),
          b = path[i + 1].clone().sub(path[i])
        expect(a.angleTo(b)).toBeLessThan(0.018)
      }
    }
  }
})

test('side, head-on and low pickups wind through a roll without cutting a glove, shin or clamp', () => {
  const pilot = new Pilot(),
    scene = new T.Scene(),
    rig = docking(scene, pilot),
    guide = shellGuide()
  scene.add(pilot.root)
  const ray = new T.Raycaster(),
    origin = new T.Vector3(),
    eye = new T.Vector3()
  // A sight line passing through the roll axis, a strike across a raised
  // palm, and a back plate travelling under a trailing heel.
  for (const [seed, theatre, formation, lag, id] of [
    [1752961255, 1, 0, 46, 2],
    [1302427180, 2, 1, 62, 3],
    [1798229804, 1, 2, 59, 2],
  ] as const) {
    const s = launch(theatres[theatre].altitude, { seed, theatre, formation }, releaseZ)
    const tape = new FlightRecorder(),
      plate = s.parts[id],
      shell = pilot.parts[id]
    let controls = neutral,
      last: typeof plate.winch,
      travel = 0,
      outlet = 0
    const turn = (delta: number) => Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)))
    function fly() {
      if (s.ticks % lag === 0) {
        const aim = solution(s)
        controls = aim ? { ...neutral, ...command(s, aim) } : neutral
      }
      tape.step(s, controls)
      s.events.length = 0
    }
    while (!plate.coupling && s.status === 'fall' && s.ticks < 4000) {
      fly()
      if (last && plate.winch) {
        travel = Math.max(travel, turn(plate.winch.turn - last.turn))
        outlet = Math.max(outlet, turn(plate.winch.exit - last.exit))
      }
      last = plate.winch && { ...plate.winch }
    }
    const c = plate.coupling!
    expect(plate.winch).toBeDefined()
    expect(travel).toBeGreaterThan(0)
    expect(travel).toBeLessThanOrEqual(8.2 * STEP + 1e-10)
    expect(outlet).toBeGreaterThan(0)
    expect(outlet).toBeLessThanOrEqual(7.5 * STEP + 1e-10)
    const tapeView = tape.open()!
    expect(tapeView.seek(c.at).parts[id].winch).toEqual(plate.winch)
    tapeView.seek(c.at - 12)
    expect(tapeView.seek(c.at).parts[id].winch).toEqual(plate.winch)
    rig.reset()
    for (let age = 0; age <= 14; age++) {
      if (age) fly()
      const t = s.ticks * STEP
      pilot.pose(s.pose, s.bank, s.yaw, 0, t)
      pilot.root.rotation.set(0, 0, roll(s.spin))
      pilot.trim(s, t)
      rig.kick(s)
      pilot.fitHelmet(s)
      rig.draw(s, false, () => {})
      pilot.root.updateMatrixWorld(true)
      if (!age) origin.copy(shell.position)
      if (age !== 0 && age < 10) continue
      const stroke = (age * STEP) / c.duration
      const meshes: T.Mesh[] = []
      pilot.root.traverseVisible((o) => {
        if (o instanceof T.Mesh) meshes.push(o)
      })
      for (let j = 0; j < 2; j++) {
        const path = guide(pilot, id, j, 1, stroke, plate.winch, origin)!
        const [x, y, z] = id === 2 ? rackEye : chestEye
        eye.set(j ? x : -x, y, z).applyMatrix4(pilot.torso.matrixWorld)
        expect(path[1].distanceTo(eye)).toBeLessThan(0.00001)
        expect(path[15].distanceTo(launchEye(shell, id, j, eye))).toBeLessThan(0.00001)
        // The free span runs between the short swages at either end.
        for (let k = 3; k < 12; k++) {
          ray.ray.origin.copy(path[k])
          ray.ray.direction.subVectors(path[k + 1], path[k])
          ray.far = ray.ray.direction.length()
          ray.ray.direction.normalize()
          expect(ray.intersectObjects(meshes, false), [id, age, j, k].join(' ')).toHaveLength(0)
        }
      }
    }
  }
})

test('the dorsal receivers clear both stowed magazines', () => {
  const pilot = new Pilot()
  pilot.root.updateMatrixWorld(true)
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide })
  const rack = new T.Mesh(pilot.liners[2]!.geometry, material)
  const toChest = new T.Vector3(0, 0, 1)
  const ray = new T.Raycaster(new T.Vector3(), toChest)
  for (const { side, pod } of pilot.rails) {
    const magazine = new T.Mesh(pod.geometry, material)
    magazine.matrixWorld.copy(pilot.torso.matrixWorld).invert().multiply(pod.matrixWorld)
    let gap = Infinity,
      samples = 0
    // Measure both skins in the same plane, from aft of the pilot.
    for (let x = 0.096; x < 0.19; x += 0.01)
      for (let y = 0.092; y < 0.224; y += 0.012) {
        ray.ray.origin.set(side * x, y, -0.32)
        const receiver = ray.intersectObject(rack, false)[0]
        const face = ray.intersectObject(magazine, false).at(-1)
        if (!receiver || !face) continue
        samples++
        gap = Math.min(gap, receiver.distance - face.distance)
      }
    expect(samples).toBeGreaterThan(40)
    expect(gap).toBeGreaterThan(0.003)
  }
})
