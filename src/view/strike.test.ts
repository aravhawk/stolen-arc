import * as T from 'three'
import { expect, test, vi } from 'vitest'
import { neutral, STEP } from '../sim/flight'
import { FlightRecorder } from '../sim/recorder'
import { feedback } from '../feedback'
import { attackPose } from './attack'
import { attitude } from './battle'
import { chase } from './camera'
import { aircraft } from './fleet'
import { Pilot } from './pilot'
import { stage } from './stage'
import { breach } from './strike'

test('both intake openings lead to the compressor without a spar or fairing obstructing them', () => {
  const body = aircraft('drone').children[0]
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 0, -1))
  for (const side of [-1, 1])
    for (let j = 0; j < 36; j++)
      for (let k = 1; k <= 5; k++) {
        const angle = (j * Math.PI) / 18
        ray.ray.origin.set(2.47 * side + 0.091 * k * Math.cos(angle), 0.125 + 0.091 * k * Math.sin(angle), 4)
        const [hit] = ray.intersectObject(body)
        expect(hit.point.z).toBeGreaterThan(0.2)
        expect(hit.point.z).toBeLessThan(0.65)
      }
})

test('each separating panel reuses a disjoint span of the intact mesh on a seek', () => {
  const rig = new T.Group(),
    pilot = new Pilot()
  const drone = aircraft('drone'),
    seeker = aircraft('seeker')
  const scatter = breach(
    rig,
    drone,
    seeker,
    () => {},
    () => {},
  )
  for (const [kind, shot] of [
    [drone, 'ram'],
    [seeker, 'ram-crossing'],
  ] as const) {
    const { s } = stage(shot, 33)!
    scatter(s, pilot, 1)
    const sections = rig.children[0].children.filter((p) => p.visible) as T.Mesh[]
    const intact = (kind.children[0] as T.Mesh).geometry
    expect(sections.length).toBeGreaterThan(2)
    let count = 0
    for (const p of sections) {
      expect(p.geometry.attributes.position).toBe(intact.attributes.position)
      expect(p.geometry.index).toBe(intact.index)
      expect(p.geometry.drawRange.start).toBe(count)
      count += p.geometry.drawRange.count
    }
    expect(count).toBe(intact.index!.count)
  }
  scatter(stage('ram')!.s, pilot, 1)
  expect(rig.children[0].visible).toBe(false)
})

test('the impact marker replays the camera kick and poses the loaded hand in front of the visor', () => {
  const { s } = stage('ram')!
  const recorder = new FlightRecorder()
  for (let i = 0; i < 64; i++) {
    recorder.step(s, { ...neutral, ram: i === 0 })
    s.mission!.cues.length = 0
  }
  const tape = recorder.open()!
  const hit = tape.moments.find((m) => m.name === 'Ram')!
  expect(hit.tick).toBe(s.mission!.strike!.tick)
  const scene = { hit: vi.fn(), bounce: vi.fn() }
  const sound = { latch: vi.fn(), speak: vi.fn(), combat: vi.fn() }
  const live = tape.seek(hit.tick, (state) => feedback(state, scene, sound))
  expect(sound.combat).toHaveBeenCalledWith(
    'strike',
    expect.objectContaining({ level: expect.any(Number), pan: expect.any(Number) }),
  )
  const impulse = scene.hit.mock.calls.at(-1)
  expect(impulse![0]).toBeGreaterThan(1)
  tape.seek(tape.first)
  scene.hit.mockClear()
  const replay = tape.seek(hit.tick, (state) => feedback(state, scene))
  expect(replay.mission!.strike).toEqual(live.mission!.strike)
  expect(scene.hit.mock.calls.at(-1)).toEqual(impulse)
  const m = replay.mission!,
    pilot = new Pilot(),
    camera = new T.PerspectiveCamera(52, 16 / 9, 0.035, 6000)
  attackPose(pilot, replay, attitude(m.axes), replay.ticks * STEP)
  const head = pilot.head.getWorldPosition(new T.Vector3())
  const fist = pilot.gloves[1].localToWorld(new T.Vector3(0, -0.398, 0))
  expect(pilot.gloves[1].morphTargetInfluences![0]).toBe(1)
  expect(head.z - fist.z).toBeGreaterThan(0.4)
  chase(camera, false).update(replay, false, replay.ticks * STEP, 2 * STEP, 0)
  expect(fist.project(camera).x - head.project(camera).x).toBeGreaterThan(0.12)
})
