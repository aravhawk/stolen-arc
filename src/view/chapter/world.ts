import * as T from 'three'
import { bridgeZ, onStrip, wallZ } from '../../sim/chapter'
import type { Flight } from '../../sim/flight'
import { hitRadius } from '../../sim/encounter'
import { attackCraft } from './aircraft'
import { fallSet } from './drop'
import { group, local } from './hardware'
import { seaDoors, waterWake } from './channel'
import { pilotRescue, wharf } from './pier'
import { spanSet, stripSet } from './span'
import { practicePlate } from './workshop'

// Keep sets in world metres and translate only the root as the pilot
// travels. No chapter meshes are built on the title or in other flights.
export function chapterWorld(scene: T.Scene, grain: T.Texture, wake: T.Vector4) {
  const chapter = group(scene)
  const descent = group(chapter)
  const surface = group(chapter)
  const pier = group(surface)
  const water = group(surface)
  const choice = group(surface)
  const strip = group(surface)
  const dogfight = group(chapter)
  let freefall: ReturnType<typeof fallSet> | undefined
  let channel: ReturnType<typeof seaDoors> | undefined
  let dock: ReturnType<typeof wharf> | undefined
  let boat: ReturnType<typeof pilotRescue> | undefined
  let fighter: ReturnType<typeof attackCraft> | undefined
  let bridge: ReturnType<typeof spanSet> | undefined
  let stand: ReturnType<typeof stripSet> | undefined
  let plate: ReturnType<typeof practicePlate> | undefined
  return (s: Flight | undefined, reduced: boolean, glove?: T.Vector3) => {
    const c = s?.chapter
    chapter.visible = !!c
    waterWake(wake, s)
    if (!s || !c) return
    descent.visible = !c.launched && !s.mission
    if (descent.visible) (freefall ??= fallSet(descent))(s)
    surface.visible = !!c.launched
    if (plate) plate.visible = false
    dogfight.visible = false
    if (!surface.visible) return
    surface.position.set(-s.x, -s.h, s.z)
    const test = onStrip(s)
    strip.visible = test && s.status === 'fall'
    if (strip.visible) stand ??= stripSet(strip)
    water.visible = !test && !c.returned && s.z < wallZ + 640
    if (water.visible) (channel ??= seaDoors(water, grain))(s, reduced)
    dogfight.visible = pier.visible = !test && Math.abs(s.z - wallZ) < 1730
    if (pier.visible) {
      ;(dock ??= wharf(pier))(s)
      ;(boat ??= pilotRescue(pier))(s, glove)
      ;(fighter ??= attackCraft(dogfight))(s)
    }
    choice.visible = !test && Math.abs(s.z - bridgeZ) < 4200
    if (choice.visible) (bridge ??= spanSet(choice))(s)
    if (c.resumedPractice && s.mission?.targets[0]) {
      const target = s.mission.targets[0]
      plate ??= practicePlate(chapter)
      plate.visible = true
      plate.position.copy(local(target, s))
      plate.scale.setScalar(hitRadius(s, target))
    }
  }
}
