import { chapterWorld } from './chapter/world'
import { jet } from './chapter/jet'
import { boatCamera, workshop } from './chapter/workshop'
import { environment } from '../sim/campaign'
import { prepareObstacles } from '../sim/structures'
import { aboard, contact as deckContact } from '../sim/footprint'
import { Steering } from './steering'
import { landingStance, turnAge, turnTime } from './transfer'
import { palmRadiusRatio } from './suit/limbs'
import { prepareBurn, stabilize } from './stabilizers'
import { coloredBatch } from './batches'
import { combiner } from './combiner'
import { core as emitter, energize } from './suit/windings'
import { prepareAirframes, suitRadius } from '../sim/shell'
import { waterHeight } from '../sim/swell'
import { fieldStrength } from '../sim/emitters'
import { ramWeight } from '../sim/ram'
import { rain } from './rain'
import { soundSpeed } from '../sim/air'
import { attackPose, muzzle, pulseFlash } from './attack'
import { electricalFlash } from '../sim/hazards'
import { latchView } from './faceLock'
import { docking } from './docking'
import { slipstream, wakeBudget } from './slipstream'
import { reflectOnDeck } from './reflection'
import { openingLevel, recoverySite } from './recovery'
import { distantStrike } from './lightning'
import { film } from './film'
import * as T from 'three'
import { budgets, detectTier, type Quality } from '../settings'
import { reaching } from '../sim/guidance'
import { bottomOut, trimDemand, suspension } from './brakes'
import { activeMission, clamp, launch, powered, roll, STEP, type Flight } from '../sim/flight'
import { sortie } from '../sim/mission'
import { bayAngle, inspectView, studio, type Turntable } from './armor'
import { replay } from './path'
import { type RecordRun } from '../sim/ghost'
import { sonicMist, vaporBatch } from './vapor'
import { accidents, recoil, incident, witness, type Fragments } from './accident'
import { waterEntry, exposure, projectJet } from './splash'
import { deckStrike } from './skid'
import { sealAge } from './iris'
import { optics } from './lens'
import { helmetCamera } from './headset'
import { SuitCamera } from './mounted'
import { flightCamera } from './flightCamera'
import { chase, type Portrait } from './camera'
import { frameArmor } from './intercept'
import { jetIds, jetLight, openJet, spill, plasma, vapor } from './plasma'
import { filings } from './filings'
import { survey, type Shot } from './stage'
import { attitude, battle } from './battle'
import { clearance, speed, deck, surface, soleHeight } from '../sim/navigation'
import { silhouette } from './markers'
import { Pilot } from './pilot'
import { recoveryLight } from './flood'
import { atmosphere, hazeMap } from './storm'

const up = new T.Vector3(0, 1, 0)
const identity = new T.Quaternion()

export type FlightScene = Awaited<ReturnType<typeof createScene>>

export async function createScene(
  canvas: HTMLCanvasElement,
  quality: Quality,
  showInstruments: () => boolean,
  portrait: Portrait,
) {
  // Build the suit on the CPU while the browser paints the opening.
  const pilot = new Pilot()
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.info.autoReset = false
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const gpuName = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''
  const detected = detectTier(gpuName, navigator.hardwareConcurrency)
  let tier = quality === 'Auto' ? detected : quality
  let budget = budgets[tier],
    samples = 0,
    slow = 0
  function select(next: Quality) {
    quality = next
    tier = next === 'Auto' ? detected : next
    budget = budgets[tier]
    slow = samples = 0
    resize()
  }
  // Ignore individual hitches, only downshift on sustained missed frames.
  function tune(dt: number) {
    if (quality !== 'Auto' || tier === 'Balanced' || dt <= 0 || document.hidden) return false
    if (dt > 0.021) slow++
    if (++samples < 120) return false
    const downshift = slow > 18
    slow = samples = 0
    if (downshift) {
      tier = tier === 'Ultra' ? 'High' : 'Balanced'
      budget = budgets[tier]
      resize()
    }
    return downshift
  }
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.05, 6000)
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, budget.dpr, budget.width / innerWidth))
    renderer.setSize(innerWidth, innerHeight, false)
  }
  resize()
  window.addEventListener('resize', resize)
  const storm = atmosphere(renderer, scene, budget)
  const chapter = chapterWorld(scene, storm.noise, storm.channel)
  const splash = waterEntry(scene, storm.noise, storm.wash)
  const lens = optics(renderer)
  let cabin: ReturnType<typeof jet> | undefined
  let bench: ReturnType<typeof workshop> | undefined
  let shelter: ReturnType<typeof boatCamera> | undefined
  let openingTime: number | undefined
  let readingTime = 0
  let focusPart: ReturnType<typeof project> | undefined
  let presented = 0
  let seal = 0
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let reduceOverride = false
  let reduced = motion.matches
  motion.addEventListener('change', () => { reduced = motion.matches || reduceOverride })
  const live = flightCamera(camera)
  let playingTape = false
  const rig = chase(camera, reduced, portrait),
    condensation = vapor(scene, storm.rim)
  const suitCamera = new SuitCamera()
  const driver = new Steering()
  pilot.coating.canopy.sky.value = storm.reflection
  const recoveryLamp = recoveryLight(storm.noise, pilot.coating.flood)
  const cameraFilm = film(renderer, recoveryLamp, lens, condensation)
  const fit = frameArmor(camera, pilot)
  // wetReflection snapshots the scene lights. Register the complete rig
  // before creating the carrier so the reflected pass reuses flight shaders.
  const sources = [new T.Vector4(), new T.Vector4()]
  const lamp = new T.PointLight(0x69cdff, 0, 10)
  const weapon = new T.PointLight(0x9cd6ff, 0, 3.3)
  const flash = new T.PointLight(0xff8635, 0, 150)
  const cell = new T.Vector4(),
    strike = new T.Vector4()
  scene.add(lamp, weapon, flash)
  // Give the decoded light probe a turn to reach the scene. Don't
  // block input setup on the network. A late map takes the normal
  // full-scene warm path once the sky is available.
  await new Promise<void>((resume) => setTimeout(resume, 0))
  // Include the spread and clenched shapes alongside the resting hand.
  pilot.flex(0, 1)
  if (scene.environment) cameraFilm.primeCoat(scene, camera, pilot.root)
  const navy = recoverySite(scene, renderer, pilot, storm.sky, storm.noise, recoveryLamp)
  const finish = pilot.coating.set,
    ghost = replay(scene),
    stand = studio(scene, navy.mirror, storm.noise)
  scene.add(pilot.root)
  const soft = hazeMap()
  const combat = battle(scene, soft, storm.noise)
  // Populate the first patrol and its exhaust sprites for the one-pixel
  // warm pass. The real mission reuses these pooled actors on contact.
  const patrol = launch(4000)
  sortie(patrol, true)
  combat(patrol, pilot, 0)
  function halo(
    g: T.Object3D,
    color: number,
    scale: number,
    x: number,
    y: number,
    z: number,
    opacity: number,
  ) {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: soft,
        color,
        transparent: true,
        opacity,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    sprite.position.set(x, y, z)
    sprite.scale.setScalar(scale)
    g.add(sprite)
    return sprite
  }
  const plume = [0x60b6ff, 0xabebff, 0x26ddff, 0xff762b, 0x9370ff].map((c) => new T.Color(c))
  const core = halo(pilot.parts[3], 0x63cfff, 0.189, 0, emitter.y, emitter.z + 0.016, 0.15)
  const jetPlane = new T.Vector4()
  const engine = (id: number, palm = false) => {
    const part = id >= 5 ? pilot.ankles[id - 5][0] : palm ? pilot.wrists[id][1] : pilot.parts[id]
    const run = plasma(part, id, palm)
    const glow = halo(part, 0x39acff, 1, 0, 0, 0, 0)
    return (time: number, active: boolean, tint: T.Color, power: number) => {
      const jet = run(time, active, tint, power, jetPlane)
      glow.visible = !!jet
      if (!jet) return
      const nozzle = jet.mesh
      cameraFilm.plume(nozzle, camera, jet.plane)
      glow.position
        .set(0, id > 4 ? -0.041 : -0.021, 0)
        .applyQuaternion(nozzle.quaternion)
        .add(nozzle.position)
      glow.material.color.copy(tint)
      glow.material.opacity = Math.min(0.185, power * 0.32)
      glow.scale.setScalar((id > 4 ? 0.67 : 0.326) * Math.min(1, power + 0.25))
      return jet
    }
  }
  const jets = jetIds.map((id) => engine(id))
  const palms = [0, 1].map((id) => engine(id, true))
  reflectOnDeck(pilot.root)
  const helmet = helmetCamera(camera, pilot, reduced)
  const assembly = docking(scene, pilot)
  const skidCount = 58
  const smoke = vaporBatch(scene, soft, wakeBudget * pilot.parts.length + skidCount)
  const wake = slipstream(pilot, smoke)
  const strikeDeck = deckStrike(pilot, smoke)
  const damage = accidents(scene, storm.noise, pilot)
  const contacts = filings(scene)
  const maxFragments = 900
  const sparks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial(), maxFragments)
  const showSparks = coloredBatch(sparks)
  scene.add(sparks)
  const axis = new T.Vector3(),
    q = new T.Quaternion(),
    size = new T.Vector3()
  const matrix = new T.Matrix4()
  let active = 0
  const emit: Fragments = (p, v, c, r, length) => {
    if (active >= maxFragments) return
    q.setFromUnitVectors(up, axis.copy(v).normalize())
    matrix.compose(p, q, size.set(r, length, r))
    sparks.setMatrixAt(active, matrix)
    sparks.setColorAt(active++, c)
  }
  const streaks = rain(scene)
  let previousSpeed: number | undefined,
    trimLoad = 0
  let railTravel = 0,
    release = 0,
    inspection = 0,
    scan = 0
  let contact = -1
  let impact = -10,
    flare = 0
  function reset({ settledAt, replay }: { settledAt?: number; replay?: boolean } = {}) {
    previousSpeed = undefined
    trimLoad = 0
    railTravel = 0
    seal = 0
    release = 0
    playingTape = !!replay
    live.reset()
    rig.reset(replay)
    helmet.reset()
    if (!replay) suitCamera.follow()
    impact = settledAt ?? -10
    contact = settledAt ?? -1
    flare = 0
    contacts.reset()
    assembly.reset()
    driver.reset()
  }
  function project(x: number, y: number, z: number) {
    const a = new T.Vector3(x, y, z).project(camera)
    return { x: ((1 + a.x) * innerWidth) / 2, y: ((1 - a.y) * innerHeight) / 2, behind: a.z > 1 || a.z < -1 }
  }
  function pose(
    s: Flight,
    menu: boolean,
    time: number,
    dt: number,
    shot?: Shot,
    lab?: Turntable,
    initialDeceleration?: number,
    historyOnly = false,
  ) {
    const elapsed = s.ticks * STEP
    const mark = lab?.mark ?? s.run.suit.mark
    const tint = plume[mark - 1]
    const kind = incident(s)
    const struck = kind === 'strike'
    if (s.status === 'impact' && impact < 0) {
      impact = shot ? elapsed - (struck ? 0.118 : 0) : time
    }
    const water = kind === 'water'
    const elapsedImpact = kind && !struck ? exposure(reduced ? 1 : time - impact) : 0
    const shock = water ? 1 - 1.4 * elapsedImpact : 0
    const landed = struck || s.lesson?.pause === 'burn' || (s.status === 'save' && s.mission?.phase === 'deck')
    if (landed && contact < 0) contact = time
    const recovery = !landed
      ? 0
      : struck
        ? time - impact
        : shot === 'touchdown'
          ? 0.091
          : shot
            ? 1.3
            : time - contact
    const burning = s.thrust && s.status !== 'impact' && !landed
    // Keep both ankles aimed at the surface through an auxiliary cutout.
    // The camera and suit respond to the command, the jets to actual power.
    const braced =
      burning || (s.status === 'fall' && (s.relighting || s.mission?.ignitionHeight !== undefined))
    flare += ((braced ? 1 : 0) - flare) * (1 - Math.exp(-12 * dt))
    const m = activeMission(s),
      flying = m?.phase === 'combat' && s.status === 'fall'
    if (shot) flare = Number(!!braced)
    else if (!menu && !m && s.status === 'fall') flare = s.brace
    const compression = struck
      ? bottomOut(recovery, Math.hypot(m!.touchdown ?? s.v, s.vx, s.vz))
      : landed
        ? suspension(recovery, m?.touchdown ?? 0)
        : 0
    const throttle = m?.phase === 'deck' ? Math.sqrt(m.twr * 0.25) : 1
    if (camera.view?.enabled) camera.clearViewOffset()
    const controlled = !playingTape && !menu && !shot && s.status === 'fall'
    if (controlled) live.update(s, dt, reduced, helmet.enabled)
    else rig.update(s, menu, time, dt, flare, shot, compression, historyOnly)
    const airspeed = speed(s)
    const deceleration = initialDeceleration ?? ((previousSpeed ?? airspeed) - airspeed) / Math.max(dt, 0.008)
    previousSpeed = airspeed
    // Wrist jets only assist deceleration. The launchers have their
    // own actuator in the hangar and track the salvo in flight.
    const target = menu ? 0 : trimDemand(airspeed, deceleration, -s.pose, flying ? 0 : flare, s.h)
    const response = target > trimLoad ? 24 : 6
    trimLoad += (target - trimLoad) * (1 - Math.exp(-dt * response))
    if (initialDeceleration !== undefined || (shot && !m) || menu) trimLoad = target
    if (lab) {
      const to = Number(lab.deploy)
      railTravel = reduced ? to : T.MathUtils.lerp(railTravel, to, 1 - Math.exp(-dt * 13))
      if (Math.abs(railTravel - to) < 0.003) railTravel = to
    } else railTravel = m?.railTravel ?? 0
    const sealed = +(!menu && s.status === 'fall' && powered(s, 4) && (!!m || !shot || shot === 'helmet-hud'))
    seal = shot ? sealed : seal + (sealed - seal) * (1 - Math.exp(-dt * 5))
    // The last probe contact stages the patrol, but the freefall
    // controls stay live until the last jaw actually seats.
    const manual = !m
    const settling = driver.active && flying && !!m.transfer && !m.transfer.armed
    const steering = !menu && (manual || settling) && s.status === 'fall'
    if (!steering && driver.active) driver.reset()
    // Replay needs the full arm path during a stroke. Otherwise only
    // the loose pieces and camera integrate between contact frames.
    if (historyOnly && (!steering || (!s.boost && !driver.active))) {
      if (!m) assembly.coast(s)
      return { elapsed, mark, tint, shock, elapsedImpact, landed, recovery, burning, throttle }
    }
    finish(mark)
    const supply = energize(pilot.coating.current, s, menu, time)
    core.scale.setScalar(0.177 + 0.019 * supply.y)
    core.material.opacity = 0.119 * supply.x * supply.y
    core.visible = supply.x > 0
    stand.visible = !!lab
    const orientation = flying ? attitude(m.axes) : undefined
    const mach = airspeed / soundSpeed(s.h)
    const returning = m?.phase === 'return'
    // Thin the wake as the pilot tucks into the strike. Use the same
    // easing as the arm so the sight line clears before contact.
    const dew = returning ? 0.31 : m ? 1 - 0.355 * ramWeight(s, m, 0.12, 0.186) : 0.39
    condensation(time, !menu && s.status === 'fall' ? sonicMist(mach) * dew : 0, mach, s)
    // Reserve the upper half of a tall screen for the helmet and
    // reactor. Anchor the crown below the mode controls as height changes.
    const portrait = camera.aspect <= 1.1
    const size = portrait
      ? Math.min(1.41 * camera.aspect, clamp(1.12 - 445 / innerHeight, 0.34, 0.65))
      : Math.min(0.969, 0.66 * camera.aspect)
    const top = 0.396 - 57 / innerHeight - 0.766 * size
    pilot.root.position.set(
      menu ? (portrait ? 0.012 : 0.243 * camera.aspect) : 0,
      menu ? (portrait ? top : -0.423) + Math.sin(time * 0.9) * 0.006 : 0,
      0,
    )
    pilot.root.scale.setScalar(menu ? size : 1)
    pilot.root.visible = (struck || kind === 'breach' || s.status !== 'impact') && !(shot && survey[shot])
    const onFinal = m?.phase === 'deck' && s.status === 'fall'
    const prep = onFinal ? prepareBurn(s.v, clearance(s)) : 0
    const landing = onFinal || returning ? landingStance(s) : 0
    const pitch = returning ? s.pose * (1 - landing) : s.pose
    const posture = landed ? 1 : returning ? 1 - clamp(pitch, 0, 1) : Math.max(prep, flare)
    const bank = s.bank * (1 - 0.76 * posture * landing)
    if (!flying) {
      pilot.pose(pitch, bank, s.yaw, posture, time, menu)
      pilot.positionRails(lab ? railTravel : 0, lab ? 0.36 : 0, 1, 0, s.run.suit.capacity)
      pilot.root.rotation.set(0, 0, menu ? 0 : roll(s.spin))
    }
    if (!menu && !flying && posture > 0) pilot.arrest(posture, bank, landed ? 1 : 0)
    if (struck) {
      const d = deck(elapsed + s.phaseOffset + recovery, s.run.site)
      pilot.brace(new T.Vector3(-d.dx, 1, d.dz).normalize(), compression, time)
    } else if (m?.phase === 'deck' && s.status !== 'impact') {
      const stance = landed ? 1 : 1 - T.MathUtils.smoothstep(clearance(s), 0.05, 7.5)
      if (stance > 0) {
        const d = deck(elapsed + s.phaseOffset + recovery, s.run.site)
        pilot.touchdown(new T.Vector3(-d.dx, 1, d.dz).normalize(), compression, time, stance)
      }
      pilot.palmShare = stabilize(pilot, m, Math.max(prep, flare), compression, stance)
    }
    if (lab) {
      const ease = reduced ? 1 : 1 - Math.exp(-dt * 13)
      release = reduced ? Number(lab.unsealed) : clamp(release + dt * (lab.unsealed ? 3.78 : -5.55), 0, 1)
      inspection += (lab.zoom - inspection) * ease
      scan += (lab.scan * lab.zoom - scan) * ease
      const center = inspectView(camera, inspection, scan, innerHeight, railTravel, release)
      pilot.root.position.set(center, 0.022, 0)
      pilot.root.scale.setScalar(1)
      pilot.inspect(lab.angle, time)
      stand.rotation.y = bayAngle(camera, center)
      stand.platter.value = lab.angle - stand.rotation.y
      stand.position.set(pilot.root.position.x, -1.099, 0)
    }
    if (shot === 'armor' || shot === 'receiver' || shot === 'canopy') {
      camera.fov = shot === 'armor' ? 24 : 26
      if (shot === 'canopy') {
        camera.position.set(0.065, 0.633, 1.055)
        camera.lookAt(-0.026, 0.518, 0.029)
      } else if (shot === 'receiver') {
        camera.position.set(-0.767, 0.281, 1.25)
        camera.lookAt(0, 0.195, 0)
      } else {
        camera.position.set(-0.296, 0.478, 1.54)
        camera.lookAt(0, 0.419, 0)
      }
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      pilot.pose(0, 0, 0, 0, time, true)
      pilot.head.rotation.set(0.165, -0.141, 0.017)
    }
    const age = turnAge(s)
    if (controlled && m && !flying) {
      const f = m.axes.forward
      pilot.root.rotation.y = -Math.atan2(f.x, f.z)
    } else if (m && age < turnTime) pilot.root.quaternion.copy(attitude(m.axes)).slerp(identity, age / turnTime)
    if (flying && orientation) attackPose(pilot, s, orientation, time)
    if (kind === 'breach') {
      const n = s.obstacle?.normal
      if (n && n.h > 0.96 && m) {
        const normal = new T.Vector3(n.x, n.h, n.z)
        pilot.brace(normal, bottomOut(elapsedImpact, airspeed), time)
        pilot.root.position.y += soleHeight
        pilot.root.position.addScaledVector(normal, -suitRadius)
      } else recoil(pilot, elapsedImpact)
    }
    const freefall = !shot || shot === 'lockon' || shot === 'freefall'
    if (!menu && !kind && freefall && !m) pilot.trim(s, time, s.pose, posture)
    assembly.kick(s)
    if (settling) driver.release(pilot, m.extension, dt)
    else if (steering) driver.update(pilot, s, posture, dt)
    if (historyOnly) {
      assembly.coast(s)
      return { elapsed, mark, tint, shock, elapsedImpact, landed, recovery, burning, throttle }
    }
    pilot.rollKnees()
    const lift = pilot.fitHelmet(s)
    // Stabilize the crown through the locking impulse. The chest
    // view stays fixed on the receiver as the pilot nods.
    if (shot === 'canopy' || shot === 'armor') {
      camera.position.y += lift
      camera.updateMatrixWorld()
    }
    pilot.root.updateMatrixWorld()
    // A quick launch or seek may begin with every part detached.
    // Seat it before resolving lights and muzzle positions in world space.
    assembly.draw(s, menu, (id) => {
      contacts.seat(pilot.parts[id], s, id, budget.particles, id >= 5 ? pilot.legs[id - 5] : pilot.arms[id])
      rig.hit()
    })
    if (supply.x > 0) pilot.parts[3].localToWorld(pilot.coating.arcLight.set(0, emitter.y, emitter.z + 0.05))
    if (!menu && !m && s.parts[4].coupling) contacts.guide(pilot.parts[4], s, budget.particles)
    if (m?.transfer) contacts.interlock(pilot.parts[4], s, budget.particles)
    if (lab && release > 0) {
      pilot.liners[4]!.visible = true
      pilot.helmetStroke(0.906 - release * 0.218)
      pilot.head.updateWorldMatrix(true, true)
    } else if (!lab) release = 0
    if (!controlled && !menu && !kind && freefall) fit(s, !shot && !reduced)
    if (playingTape && !menu && !reduced && !shot) latchView(camera, pilot, s)
    return { elapsed, mark, tint, shock, elapsedImpact, landed, recovery, burning, throttle }
  }
  function draw(
    s: Flight,
    menu: boolean,
    time: number,
    dt: number,
    best?: RecordRun,
    shot?: Shot,
    lab?: Turntable,
    initialDeceleration?: number,
  ) {
    renderer.info.reset()
    s = witness(s)
    // Advance existing particles before emitting a contact at this instant.
    // Otherwise a fresh spark jumps by the entire previous seek interval.
    contacts.advance(dt)
    const m = activeMission(s),
      flying = m?.phase === 'combat' && s.status === 'fall'
    const { elapsed, mark, tint, shock, elapsedImpact, landed, recovery, burning, throttle } = pose(
      s,
      menu,
      time,
      dt,
      shot,
      lab,
      initialDeceleration,
    )
    focusPart = undefined
    if (!menu && s.chapter && (openingTime !== undefined || (m?.range && !s.chapter.resumedPractice))) {
      let inside: T.Scene
      if (openingTime !== undefined) {
        inside = (cabin ??= jet())(camera, scene, openingTime, reduced)
      } else if (s.lesson?.pause === 'lead') {
        inside = (shelter ??= boatCamera())(camera, scene, readingTime, reduced)
      } else {
        const { scene: room, focus } = (bench ??= workshop())(scene, camera, s, readingTime, reduced)
        inside = room
        if (focus) focusPart = project(focus.x, focus.y, focus.z)
      }
      lens.update(0, 0, 0, camera)
      cameraFilm.render(inside, camera, time, false, tier, false, false, -Infinity)
      presented++
      return
    }
    chapter(menu ? undefined : s, reduced, m?.cable?.state === 'held' ? muzzle(pilot, 1) : undefined)
    const hover = !m && s.status === 'save'
    const waveTime = menu
      ? time
      : (hover ? Math.max(time, elapsed) : elapsed) + s.phaseOffset + recovery + elapsedImpact
    // Emergency arrest integrates clearance to zero at the feet. The
    // camera, rig and jets share a floating origin near the pilot's waist.
    const sea = !m && !menu && s.status !== 'impact' ? s.h + soleHeight * flare : Math.max(0, s.h)
    const overPad = m?.phase === 'deck' && (!s.run.site || aboard(deckContact(s), s.run.site))
    const ground = overPad ? Math.max(0, clearance(s) + soleHeight) : sea
    if (overPad && ground < 9) {
      const d = deck(waveTime, s.run.site)
      jetPlane.set(-d.dx, 1, d.dz, ground)
    } else if (ground < 16 && burning) jetPlane.set(0, 1, 0, ground + 0.21)
    else jetPlane.set(0, 0, 0, 1)
    if (!playingTape && !menu && !shot && s.status === 'fall') helmet.live()
    else helmet.frame(s, ground, menu || suitCamera.active || !!(shot && survey[shot]))
    const afterPose = suitCamera.active ? suitCamera.frame(camera, pilot, s, jetPlane) : undefined
    combat(s, pilot, time, budget.particles, 0.5 * canvas.height * camera.projectionMatrix.elements[5])
    afterPose?.()
    ghost(s, menu || s.status !== 'fall' ? undefined : best)
    active = 0
    if (!menu) wake(s, emit)
    // Each hand uses either the steering nozzle or its palm. Only four
    // exhaust volumes can reach the lens pass, including the two boots.
    const inhibit = reaching(s) || m?.phase === 'deck'
    const finishPower = 0.89 + mark * 0.071
    const activeThrust = flying
      ? s.boost || m.ram
        ? 1.32
        : Math.max(clamp(0.31 + speed(s) / 260, 0.34, 1.1), Math.min(0.92, 0.28 * Math.sqrt(m.twr)))
      : throttle
    // Let both boots run down while the forearms roll over, before
    // pressurizing the smaller palm openings.
    const idle = flying ? 1 - 0.83 * T.MathUtils.smoothstep(m.reverseStroke, 0.08, 0.84) : 1
    const feed = m?.transfer ? Math.sqrt(m.transfer.pressure) : 1
    const axial = feed * activeThrust * Math.sqrt(1 - pilot.palmShare) * idle
    const palmPower = (feed * activeThrust * Math.sqrt(pilot.palmShare)) / palmRadiusRatio
    const reverse = flying && pilot.palmShare > 0
    const vectored = driver.left.charge > 0 || driver.right.charge > 0
    pilot.coating.trim.set(driver.left.charge, driver.right.charge)
    const glare = flying && m.extension ? pulseFlash(s) : 0
    pilot.coating.palms(
      flying && !inhibit && !s.hot,
      flying && m.trigger ? m.extension : 0,
      Math.max(glare, burning ? Math.min(1, palmPower) : 0),
    )
    const shared = burning ? palmPower : 0
    const leftFlow = vectored ? 1.43 * driver.left.flow : shared
    const rightFlow = vectored ? 1.43 * driver.right.flow : shared
    const leftVent = palms[0](time, leftFlow > 0.001, tint, leftFlow * finishPower)
    const rightVent = palms[1](time, rightFlow > 0.001, tint, rightFlow * finishPower)
    const radiantPower = flying ? 1.4 * Math.min(1.25, axial * axial) : 5.9 * throttle
    jets.forEach((jet, i) => {
      const enabled =
        i < 2
          ? burning
          : !!m &&
            !vectored &&
            !pilot.palmShare &&
            !inhibit &&
            !(m.extension || m.ram || m.beam) &&
            (s.boost === 2 || s.boost === (i === 2 ? -1 : 1) || (flying && trimLoad > 0.16))
      const power = openJet(pilot.coating.jetFeed, i, menu ? undefined : s, enabled ? axial * finishPower : 0)
      const nozzle = jet(time, power > 0, tint, power)
      if (i < 2) {
        projectJet(
          storm.wash.tracks.value[i],
          m?.phase === 'deck' ? undefined : nozzle?.mesh.matrixWorld,
          ground,
          axial,
        )
        jetLight(sources[i], nozzle, flying ? 0.26 : 0.4, radiantPower)
      } else if (!burning) jetLight(sources[i - 2], nozzle, 0.29, 0.29 * axial * axial)
    })
    storm.wash.plasma.value.copy(tint)
    splash(s, shock > 0 ? elapsedImpact : 0, budget.particles, waveTime, ground)
    weapon.color.set(0x9cd6ff)
    weapon.distance = 3.3
    weapon.intensity = 0
    flash.color.set(0xff8635)
    flash.intensity = 0
    if (m)
      for (const b of m.blasts) {
        if (b.size < 4) continue
        const x = b.x - s.x,
          y = b.h - s.h,
          z = s.z - b.z
        const d2 = x * x + y * y + z * z
        if (d2 > flash.distance ** 2) continue
        // Limit irradiance inside the fireball. A ram can put the suit
        // within centimetres of the source as the charges ignite.
        const light = Math.min(b.size ** 2 * 5.4, d2 * 13) * Math.exp(-b.age * 4.31)
        if (light <= flash.intensity) continue
        flash.position.set(x, y, z)
        flash.intensity = light
      }
    if (flying && m.beamEnd) {
      pilot.torso.localToWorld(weapon.position.set(0, 0.132, 0.489))
      weapon.intensity = 1.95 + 0.24 * Math.sin(96 * time)
    } else if (flying && m.extension > 0) {
      weapon.position.lerpVectors(muzzle(pilot, 0), muzzle(pilot, 1), 0.5)
      weapon.intensity = 0.087 * m.extension + 3.45 * glare
    }
    if (flying && (m.shield || m.deflections.length)) {
      const hit = m.deflections.at(-1)
      const surge = hit ? Math.exp(-23 * (s.ticks - hit.tick) * STEP) : 0
      const intensity = 0.51 * fieldStrength(s) + 2.6 * surge
      if (intensity > weapon.intensity) {
        pilot.torso.localToWorld(weapon.position.set(0, 0.29, -0.63))
        weapon.intensity = intensity
      }
    }
    if ((vectored && !burning) || (reverse && leftVent && rightVent)) {
      jetLight(sources[0], leftVent, 0.28, 0.047 * leftFlow * leftFlow)
      jetLight(sources[1], rightVent, 0.28, 0.047 * rightFlow * rightFlow)
    }
    spill(lamp, weapon, sources[0], sources[1], tint)
    const wash = burning ? Math.exp(-ground / 24) : 0
    if (incident(s) === 'strike')
      strikeDeck(recovery, Math.hypot(m!.touchdown ?? s.v, s.vx, s.vz), budget.particles, flash, emit)
    damage(s, elapsedImpact, waveTime, flash, budget.particles, emit)
    smoke.flush()
    contacts.expose(flash, weapon, camera.position)
    showSparks(active)
    const wet = streaks(s, waveTime, menu, lab ? 0 : budget.particles)
    const tide =
      !lab && !menu && !landed && sea < 11
        ? waterHeight(waveTime, s.x, s.z) * (1 - T.MathUtils.smoothstep(sea, 2, 11))
        : 0
    const level = lab
      ? 9.75
      : menu
        ? openingLevel(s.run.site)
        : landed
          ? surface(waveTime, s.x, s.z, s.run.site) + soleHeight
          : sea + tide
    distantStrike(waveTime, environment(s.run), cell)
    const electrical = electricalFlash(m)
    strike.set(0, 0, 0, 0)
    if (electrical && m) {
      const source = m.hazards.find((h) => h.kind === 'lightning' && h.age >= h.impact)
      if (source) {
        strike.set(source.x, source.h, -source.z, electrical)
        const x = source.x - s.x,
          y = 5.1,
          z = s.z - source.z
        const d2 = x * x + y * y + z * z
        const power = Math.min(10300, d2 * 14) * electrical
        if (d2 < flash.distance ** 2 && power > flash.intensity) {
          flash.intensity = power
          flash.color.set(0xa4cdff)
          flash.position.set(x, y, z)
        }
      }
    }
    const illumination = cell.w + electrical
    navy.update(
      s,
      waveTime,
      level,
      menu,
      !!lab,
      illumination,
      landed ? recovery : -1,
      tint,
      budget.particles,
      camera,
    )
    recoveryLamp.update(s, navy.ship, camera, level, menu, pilot.root.visible)
    storm.update(
      camera,
      waveTime,
      level,
      wash,
      shock,
      s.x,
      s.z,
      environment(s.run),
      !!lab,
      budget,
      navy.ship,
      cell,
      strike,
      !lab || stand.exterior(camera),
      tide,
      s.run.site,
    )
    pilot.coating.canopy.wet.value = wet
    pilot.coating.canopy.blend.value =
      !helmet.active && pilot.root.visible && !lab ? storm.reflect(camera, pilot.head, budget, level) : 0
    combiner(pilot.coating.ladder, s, menu, pilot.coating.canopy.blend.value > 0)
    let overDeck = false
    if (lab) stand.reflect(camera, tier)
    else
      overDeck = navy.prepareView(
        camera,
        !menu && overPad && tier !== 'Balanced' ? ground : Infinity,
        tier === 'Ultra',
      )
    // Let the deck reject hidden water samples before the wave shader
    // runs. Outside its footprint, keep the hull last at depth ties
    // along the distant waterline. The sky resolves after both.
    storm.ocean.renderOrder = overDeck ? 1 : 0
    // The rain drops at about 7.5 m/s. Use relative displacement so it
    // reverses on the glass in a hover and seeks stay deterministic.
    const flow = (s.drop - s.h - 7.5 * elapsed) * 0.013
    lens.update(reduced ? 0 : flow, seal, wet, camera, helmet.active ? helmet.shift : undefined)
    cameraFilm.render(
      scene,
      camera,
      time,
      landed || incident(s) === 'breach' || menu || shot === 'armor',
      tier,
      !!lab,
      showInstruments(),
      reduced || !playingTape ? -Infinity : sealAge(s),
    )
    presented++
  }
  return {
    draw,
    reset,
    storyTime(seconds: number | undefined, pause: number) {
      openingTime = seconds
      readingTime = pause
    },
    get focusPart() { return focusPart },
    suitCamera,
    helmet,
    get portFlow() {
      return driver.left.flow
    },
    get starboardFlow() {
      return driver.right.flow
    },
    // Seeking rebuilds the short camera, latch and jet histories on the CPU.
    // Only the requested frame touches the GPU.
    prime(s: Flight, dt: number, historyOnly = false) {
      contacts.advance(dt)
      pose(s, false, s.ticks * STEP, dt, undefined, undefined, undefined, historyOnly)
    },
    project,
    optics: {
      get helmet() {
        return helmet.active
      },
      get ship() {
        return helmet.active && navy.ship.visible ? navy.ship.matrixWorld : undefined
      },
      matrixWorld: camera.matrixWorld,
      projectionMatrix: camera.projectionMatrix,
    },
    armor: silhouette(pilot, camera),
    ready: Promise.all([
      lens.ready,
      storm.weather,
      storm.lighting.then(() => {
        // Build the contact index while the driver links the shaders.
        const warm = cameraFilm.warm(scene, camera)
        if (tier !== 'Balanced') navy.mirror.warm(tier === 'Ultra')
        prepareAirframes()
        prepareObstacles()
        return warm.then(navy.ready)
      }),
    ]),
    setReduced(value: boolean) {
      reduceOverride = value
      reduced = motion.matches || value
    },
    get reduced() { return reduced },
    quality: select,
    autoTier: () => (quality === 'Auto' ? tier : detected),
    tune,
    stats: () => {
      const { calls, triangles, lines } = renderer.info.render
      const backend = lens.backend()
      const gpu = Number(lens.gpuPass())
      return {
        camera: { quaternion: camera.quaternion.toArray(), fov: camera.fov, reduced },
        presented,
        calls: presented ? calls + gpu : 0,
        triangles: triangles + gpu,
        lines,
        backend,
        oceanOrder: storm.ocean.renderOrder,
        format: cameraFilm.format,
        skyProbe: !!scene.environment,
        samples: cameraFilm.samples(),
        edgeFilter: cameraFilm.edgeFilter(),
        helmet: helmet.active,
        gpuName,
        tier,
        railTravel,
        palmTrim: [driver.left.flow, driver.right.flow],
        release,
      }
    },
    hit: rig.hit,
    bounce(id: number) {
      rig.hit()
      contacts.bounce(pilot.parts[id], id, budget.particles)
    },
  }
}
