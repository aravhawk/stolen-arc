import * as T from 'three'
import type { LandingSite } from '../sim/campaign'
import { radius, sites } from '../sim/sites'
import { footprints, station } from '../sim/footprint'
import { deck, clearance } from '../sim/navigation'
import type { Flight } from '../sim/flight'
import { aerialPerspective } from './aerial'
import { carrier } from './carrier'
import { landingDeck } from './deck'
import type { RecoveryLight } from './flood'
import { insets } from './insets'
import { nonSkid } from './nonskid'
import { oceanRig, paintRig } from './oceanRig'
import type { Pilot } from './pilot'
import { reflectOnDeck, wetReflection } from './reflection'
import { rooftop, paintRoof } from './rooftop'
import { deckSignals } from './signals'
import { lights } from './yard'

// Rotate the landing site around its own pad for the opening view.
// Each view leaves the sun clear of the helmet and the tower in profile.
const opening = [
  { x: 15, z: -1570, yaw: 1.071, height: 29 },
  { x: 68, z: -1410, yaw: 0.64, height: 32 },
  { x: 23, z: -866, yaw: 0.52, height: 15 },
] as const
export function openingLevel(site: LandingSite = 0) {
  return sites[site].datum + opening[site].height
}

// The pad plane, reflections and optical display all share one transform.
// Submit all three sets of meshes in the one-pixel preflight pass. A player
// can change sites and press Enter before another title frame is drawn.
export function recoverySite(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  pilot: Pilot,
  sky: T.Texture,
  weather: T.DataTexture,
  projector: RecoveryLight,
) {
  const ship = new T.Group()
  scene.add(ship)
  const mirror = wetReflection(renderer, scene, ship)
  const grain = nonSkid()
  const axis = new T.Vector3(),
    vertical = new T.Vector3(0, 1, 0)
  const eye = new T.Vector3(),
    inverse = new T.Quaternion()

  function prepare(site: LandingSite) {
    const group = new T.Group()
    const signals = deckSignals(site === 0)
    const hull = site === 0 ? carrier(group, signals, projector) : undefined
    const animate =
      site === 1 ? rooftop(group, signals) : site === 2 ? oceanRig(group, signals, weather) : undefined
    const stencil = site === 1 ? paintRoof : site === 2 ? paintRig : undefined
    const lenses = signals.mount(group)
    const strobes = signals.warning.flush(group, lights(0xffffff, 6.1))
    reflectOnDeck(lenses)
    reflectOnDeck(strobes)
    const draw = landingDeck(
      group,
      footprints[site],
      mirror,
      pilot,
      projector,
      signals.shared,
      grain,
      stencil,
    )
    const fittings = insets(group, grain, signals.shared.zone, site === 0)
    const visibility = aerialPerspective(group, sky)
    return { site, group, hull, animate, draw, fittings, signals, lenses, strobes, visibility }
  }

  const models = [prepare(0), prepare(1), prepare(2)]
  let active = models[0]
  ship.add(...models.map((m) => m.group))
  return {
    ship,
    mirror,
    ready() {
      // Only the selected site participates in scene traversal after warm-up.
      for (const m of models) if (active !== m) ship.remove(m.group)
    },
    prepareView(camera: T.PerspectiveCamera, height: number, ultra: boolean) {
      eye.subVectors(camera.position, ship.position).applyQuaternion(inverse.copy(ship.quaternion).invert())
      active.fittings(eye)
      const focalPixels = renderer.domElement.height * 0.5 * camera.projectionMatrix.elements[5]
      const masked = active.hull?.prepare(eye, focalPixels, height) ?? false
      mirror.capture(camera, height, ultra)
      active.hull?.restore()
      return masked
    },
    update(
      s: Flight,
      time: number,
      level: number,
      menu: boolean,
      lab: boolean,
      flash: number,
      age: number,
      tint: T.Color,
      density: number,
      camera: T.PerspectiveCamera,
    ) {
      const site = s.run.site ?? 0
      ship.visible = !lab && (menu || level < 5300)
      if (!ship.visible) return
      if (site !== active.site) {
        ship.remove(active.group)
        active = models[site]
        ship.add(active.group)
      }
      const { hull, signals, lenses, strobes, animate } = active
      const d = deck(time, site)
      const height = level - d.h
      const position = opening[site]
      ship.position.set(menu ? position.x : -s.x, -height, menu ? position.z : s.z)
      ship.quaternion.setFromUnitVectors(vertical, axis.set(-d.dx, 1, d.dz).normalize())
      if (menu) ship.rotateY(position.yaw)
      const range = menu ? Infinity : Math.hypot(s.x, height, site ? s.z : Math.max(0, -s.z, s.z - 194))
      const air = site ? height : level
      active.visibility(air)
      hull?.update(time, level, menu, range)
      // Match the 54° descent lens by apparent size. Through the long
      // title lens even the rig's lifting blocks resolve, so they and
      // the flare stack reach the GPU before we leave the menu.
      const rangeForDetail = menu
        ? ship.position.distanceTo(camera.position) /
          (camera.projectionMatrix.elements[5] * Math.tan((27 * Math.PI) / 180))
        : height
      animate?.(time, rangeForDetail, flash, !!s.obstacle)
      strobes.visible = time % 1.62 < 0.19 || Math.abs((time % 1.62) - 0.4) < 0.071
      signals.transmission.value = 1 - T.MathUtils.smoothstep(air, 285, 454)
      lenses.visible = !menu && signals.transmission.value > 0 && range < 1600
      signals.flash.value = +strobes.visible
      active.draw(
        time,
        station(s.x, s.z, d),
        menu ? level : clearance(s),
        radius(s.run),
        !menu && s.mission?.phase === 'deck' && s.thrust && s.status !== 'impact' ? s.mission.twr * 0.25 : 0,
        flash,
        age,
        tint,
        density,
        s.status === 'impact' && s.mission?.touchdown !== undefined
          ? Math.hypot(s.mission.touchdown, s.vx, s.vz)
          : 0,
      )
    },
  }
}
