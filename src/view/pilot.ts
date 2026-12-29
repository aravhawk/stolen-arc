import { bankSize } from '../sim/rails'
import { cassette, carriage, deployRail, slide, type Rail } from './suit/cassette'
import { gripRail, handSurfaces, knuckles } from './suit/glove'
import * as T from 'three'
import { STEP, clamp, harness, type Flight } from '../sim/flight'
import { aim } from './joint'
import { trace } from './trace'
import { coatings } from './suit/finish'
import { clamshell } from './suit/clamshell'
import { opposite, Panels, section } from './suit/surface'
import {
  bearingY,
  bearingZ,
  guideCam,
  guideContact,
  helmet,
  liner,
  pin,
  ram,
  ramLength,
  studEnd,
  studAxis,
  pistonSeat,
  pistonEnd,
  stay,
  stayLength,
  visor,
} from './suit/helmet'
import { helmetEye } from './suit/guide'
import { receiver } from './suit/receiver'
import { collar } from './suit/neck'
import { cuirass, underArmor, rack } from './suit/torso'
import { pack } from './suit/dorsal'
import { arm, gauntlet, upperArm, emitter, wristLength } from './suit/limbs'
import { coupler, pauldron } from './suit/shoulder'
import { boot, greave, kneeShield, shoeRails } from './suit/legs'
import { thighArmor } from './suit/thigh'
import { linerSole, poweredSole, shinLength, treadDrop } from './suit/sole'

function joint(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

const meshes = new Map<string, T.BufferGeometry>()
// Each rigid member is indexed and batched once. A replay references the same
// buffers as the flight suit, without reconstructing any of the control surfaces.
function build(name: string, part: (m: Panels, side: number) => void, side: number) {
  const key = name + side
  let geometry = meshes.get(key)
  if (!geometry) {
    const panels = new Panels()
    part(panels, side)
    geometry = panels.mesh()
    meshes.set(key, geometry)
  }
  return geometry
}

// Place both contact faces at the ends of the strip. In flight
// a single range draws the sleeve and plate, skipping both fittings.
function armature(side: number) {
  const m = new Panels(side > 0 ? 1 : 2)
  const start = m.end
  coupler(m, side, false)
  const sleeve = m.end
  upperArm(m, side)
  const plate = m.end
  pauldron(m, side)
  const lining = m.end
  coupler(m, side, true)
  const joined = m.mesh()
  joined.setDrawRange(sleeve.indices, lining.indices - sleeve.indices)
  return { joined, open: section(joined, start, plate), plate: section(joined, plate, m.end) }
}
type Armature = ReturnType<typeof armature>
const armatures = new Map<number, Armature>()

function formLegs() {
  const shin = greave()
  const left = thighArmor(1)
  const [joined, open, ...halves] = opposite([left.joined, left.open, ...left.halves])
  return [
    { ...left, shin },
    { joined, open, halves, shin },
  ]
}
type LegArmor = ReturnType<typeof formLegs>[number]
let legs: LegArmor[] | undefined

// The palm nozzle and knuckle shield ride opposite halves of each
// gauntlet. Once seated they share the same wrist frame and draw.
function palms() {
  const m = new Panels()
  const start = m.end
  emitter(m, 1)
  gripRail(m, 1, -1)
  const split = m.end
  knuckles(m, 1)
  const skin = m.mesh()
  const pair = [skin, section(skin, start, split), section(skin, split, m.end)]
  return [pair, opposite(pair)].map(([joined, port, guard]) => ({ joined, port, guard }))
}
type Palm = { plate: T.Mesh; nozzle: T.Mesh; skin: ReturnType<typeof palms>[number] }

type Clamp = { left: T.Mesh; right: T.Mesh; tracks?: T.Mesh[]; palm?: Palm }
// Cut once, keeping only the two moving indices and their shared skin.
// The boot mirrors across X, so the outside jaw changes sides as well.
function formClamps() {
  function cut(shape: (m: Panels, side: number) => void, side = 1) {
    const m = new Panels()
    shape(m, side)
    return clamshell(m.mesh())
  }
  const left = cut(boot)
  return {
    shells: [
      cut(gauntlet),
      cut(gauntlet, -1),
      cut(pack, -1),
      cut(cuirass, -1),
      cut(helmet, -1),
      left,
      opposite(left).reverse(),
    ],
    glass: cut(visor, 0),
    hands: palms(),
    soles: cut(poweredSole),
    rails: cut(shoeRails),
  }
}
let hardware: ReturnType<typeof formClamps> | undefined
let handSkins: ReturnType<typeof handSurfaces> | undefined
const ghost = trace(true)
const forward = new T.Vector3(0, 0, 1),
  span = new T.Vector3()
export class Pilot {
  readonly root = new T.Group()
  readonly torso = joint(this.root, 0, harness.height)
  readonly frame: T.Mesh
  readonly collar: T.Mesh
  readonly head = joint(this.torso, 0, 0.425, 0.031)
  readonly arms: T.Group[] = []
  readonly shoulders: T.Mesh[] = []
  readonly covers: T.Mesh[][] = []
  readonly kneeShields: T.Mesh[] = []
  private readonly cuisses: { mesh: T.Mesh; shin: T.Mesh; skin: LegArmor }[] = []
  readonly legs: T.Group[] = []
  readonly wrists: T.Group[][] = [[], []]
  palmShare = 0
  readonly gloves: T.Mesh[] = []
  private readonly fingers = (handSkins ??= handSurfaces())
  private readonly handShapes: { normal: T.Mesh; loaded: T.Mesh }[] = []
  readonly ankles: T.Group[][] = [[], []]
  readonly bones: T.Group[] = []
  readonly parts: T.Group[] = []
  readonly liners: (T.Mesh | undefined)[] = []
  readonly coating = coatings()
  private readonly sleeves: { mesh: T.Mesh; skin: Armature }[] = []
  private readonly clamps: Clamp[] = []
  private readonly shutters: { pivot: T.Group; push: T.Mesh; spar: T.Mesh }[] = []
  readonly rails: Rail[] = []
  private rackSize = 8

  private skin(g: T.Object3D, name: string, part: (m: Panels, side: number) => void, side = 0) {
    return this.mount(g, name, build(name, part, side))
  }
  private mount(g: T.Object3D, name: string, geometry: T.BufferGeometry) {
    const mesh = new T.Mesh(geometry, this.coating.material)
    mesh.name = name
    g.add(mesh)
    return mesh
  }
  private wrist(parent: T.Object3D, i: number, name: string, skin: T.BufferGeometry) {
    const pivot = joint(parent, 0, -wristLength)
    this.wrists[i].push(pivot)
    const mesh = this.mount(pivot, name, skin)
    mesh.position.y = wristLength
    return mesh
  }
  private glove(elbow: T.Object3D, i: number) {
    const normal = this.wrist(elbow, i, 'glove', this.fingers.flex)
    const loaded = this.mount(normal.parent!, 'hauling glove', this.fingers.hold)
    normal.geometry = this.fingers.rest
    normal.scale.x = loaded.scale.x = i ? -1 : 1
    loaded.position.y = wristLength
    loaded.visible = false
    this.gloves[i] = normal
    this.handShapes[i] = { normal, loaded }
  }
  seatShoulder(i: number, seated: boolean) {
    const { mesh, skin } = this.sleeves[i]
    mesh.geometry = seated ? skin.joined : skin.open
  }
  // Roll the poleyn up over the joint during compression. It stays
  // aligned with the flexion axis even while the foot is yawed.
  rollKnees() {
    for (let i = 0; i < 2; i++) {
      this.kneeShields[i].rotation.x = -0.423 * this.bones[i + 5].rotation.x
    }
  }
  seatLeg(i: number, seated: boolean) {
    const { mesh, shin, skin } = this.cuisses[i]
    shin.geometry = seated ? skin.shin.seated : skin.shin.open
    mesh.geometry = seated ? skin.joined : skin.open
    for (const shell of this.covers[i]) shell.visible = !seated
  }
  flex(i: number, weight: number, gripping = false, loose = 0) {
    const { normal, loaded } = this.handShapes[i]
    loaded.visible = gripping
    normal.visible = !gripping
    normal.geometry = weight && !gripping ? this.fingers.flex : this.fingers.rest
    this.gloves[i] = gripping ? loaded : normal
    const hand = this.gloves[i].morphTargetInfluences!
    hand[0] = Math.max(0, weight)
    hand[1] = gripping ? loose : Math.max(0, -weight)
  }
  private shoe(parent: T.Object3D, geometry: T.BufferGeometry, i: number) {
    const ankle = joint(parent, 0, -shinLength, 0)
    this.ankles[i].push(ankle)
    const part = new T.Mesh(geometry, this.coating.material)
    part.name = 'sole'
    part.scale.x = i ? -1 : 1
    part.position.y = shinLength
    ankle.add(part)
    return part
  }
  constructor() {
    this.frame = this.skin(this.torso, 'under armor', underArmor)
    this.collar = this.skin(this.torso, 'locking ring', collar)
    this.liners[2] = this.skin(this.torso, 'dorsal receiver', rack)
    this.liners[3] = this.skin(this.torso, 'power receiver', receiver)
    this.liners[4] = this.skin(this.head, 'inner mask', liner)
    // The inner mask remains visible until the two cheek plates take load.
    this.liners[4].scale.set(0.92, 0.93, 0.93)
    this.bones[2] = this.bones[3] = this.torso
    this.bones[4] = this.head
    for (const [i, side] of [1, -1].entries()) {
      const shoulder = joint(this.torso, 0.266 * side, 0.216, -0.006)
      this.arms.push(shoulder)
      let skin = armatures.get(side)
      if (!skin) {
        skin = armature(side)
        armatures.set(side, skin)
      }
      this.sleeves.push({ mesh: this.mount(shoulder, 'upper arm', skin.joined), skin })
      const pad = this.mount(shoulder, 'pauldron', skin.plate)
      pad.visible = false
      this.shoulders.push(pad)
      const elbow = joint(shoulder, 0, -0.319, -0.013)
      this.bones[i] = elbow
      this.skin(elbow, 'forearm', arm, 1).scale.x = side
      this.glove(elbow, i)
      const hip = joint(this.torso, 0.097 * side, -0.307, -0.009)
      this.legs.push(hip)
      const legskin = (legs ??= formLegs())[i]
      const mesh = this.mount(hip, 'cuisses', legskin.joined)
      this.covers.push(
        legskin.halves.map((half) => {
          const shell = this.mount(hip, 'thigh cover', half)
          shell.visible = false
          return shell
        }),
      )
      const knee = joint(hip, 0, -0.43, -0.007)
      this.bones[i + 5] = knee
      const shin = this.mount(knee, 'greave', legskin.shin.seated)
      shin.scale.x = side
      const shield = this.skin(knee, 'knee shield', kneeShield, 1)
      shield.scale.x = side
      this.kneeShields.push(shield)
      this.cuisses.push({ mesh, shin, skin: legskin })
      this.liners[i + 5] = this.shoe(knee, build('liner sole', linerSole, 1), i)
    }
    for (const layer of this.liners) if (layer) layer.visible = false
    const { shells, glass, soles, hands, rails } = (hardware ??= formClamps())
    shells.forEach((pair, i) => {
      const g = joint(this.bones[i])
      this.parts.push(g)
      const [left, right] = pair.map((half) => new T.Mesh(half, this.coating.material))
      g.add(left, right)
      this.clamps.push({ left, right })
      if (i === 4) {
        for (const [j, jaw] of [left, right].entries()) {
          const pivot = joint(jaw, 0, bearingY, bearingZ)
          const leaf = new T.Mesh(glass[j], this.coating.material)
          leaf.name = 'visor'
          leaf.position.set(0, -bearingY, -bearingZ)
          pivot.add(leaf)
          const side = j ? 1 : -1
          const guide = this.skin(leaf, 'visor pin', pin)
          guide.quaternion.setFromUnitVectors(forward, span.copy(studAxis).setX(studAxis.x * side))
          guide.position
            .copy(studEnd)
            .setX(studEnd.x * side)
            .addScaledVector(span, -0.004)
          const push = this.skin(jaw, 'faceplate piston', ram)
          push.position.copy(pistonSeat).setX(pistonSeat.x * side)
          const spar = this.skin(this.head, 'visor stay', stay)
          spar.position.set((j ? 1 : -1) * (helmetEye[0] - 0.0045), bearingY, helmetEye[2])
          spar.visible = false
          this.shutters.push({ pivot, push, spar })
        }
      }
      if (i < 2) {
        const skin = hands[i]
        const nozzle = this.wrist(i ? right : left, i, 'palm emitter', skin.joined)
        const plate = this.wrist(i ? left : right, i, 'knuckle shield', skin.joined)
        plate.visible = false
        this.clamps[i].palm = { nozzle, plate, skin }
      }
      if (i >= 5) {
        const tracks = [
          this.mount(left, 'boot tracks', rails[i - 5]),
          this.mount(right, 'boot tracks', rails[6 - i]),
        ]
        for (const t of tracks) {
          t.visible = false
          if (i === 6) t.scale.x = -1
        }
        this.clamps[i].tracks = tracks
        const [a, b] = soles
        this.shoe(left, i === 5 ? a : b, i - 5)
        this.shoe(right, i === 5 ? b : a, i - 5)
      }
    })
    for (const side of [1, -1]) {
      // Bolt the whole launch carriage to its moving half of the back.
      const outboard = side > 0 ? 'right' : 'left'
      const pivot = joint(this.clamps[2][outboard])
      const track = this.skin(pivot, 'launch carriage', carriage)
      const slider = this.skin(pivot, 'launch slide', slide, side)
      const pod = this.mount(pivot, 'launcher', cassette(4))
      const rail = { side, pivot, pod, track, slider }
      deployRail(rail)
      this.rails.push(rail)
    }
  }
  positionRails(travel: number, dive: number, elapsed: number, load: number, capacity: number) {
    if (capacity !== this.rackSize) {
      this.rackSize = capacity
      for (const [i, rail] of this.rails.entries()) rail.pod.geometry = cassette(bankSize(capacity, i))
    }
    for (const rail of this.rails)
      if (travel || rail.track.visible) deployRail(rail, travel, dive, elapsed, load)
  }
  clamp(id: number, age: number, connected = true) {
    const open = 1 - T.MathUtils.smoothstep(age, 0.12, 0.28)
    this.close(id, open)
    if (id === 4) this.shield(open, connected && open === 0 ? 1 : 0)
  }
  // Clear the thumb at full extension before retracting the slides.
  armStroke(id: number, stroke: number) {
    const spread = T.MathUtils.smoothstep(stroke, 0.12, 0.49)
    this.close(id, 1 - T.MathUtils.smoothstep(stroke, 0.772, 1), spread)
  }
  bootStroke(id: number, stroke: number) {
    const spread = T.MathUtils.smoothstep(stroke, 0.103, 0.49)
    this.close(id, 1 - T.MathUtils.smoothstep(stroke, 0.815, 1), spread)
  }
  // The shell closes around the inner mask. The final tenth
  // of the stroke compresses the seal after the outer cams bottom out.
  helmetStroke(stroke: number, hold = 0) {
    const spread =
      T.MathUtils.smoothstep(stroke, 0.3, 0.495) * (1 - T.MathUtils.smoothstep(stroke, 0.657, 0.811))
    const cam = clamp((stroke - 0.66) / 0.246, 0, 1)
    this.close(4, 1 - T.MathUtils.smoothstep(cam * cam, 0, 1), spread)
    const angle = clamp((guideCam.seated - stroke) / guideCam.travel, 0, 1)
    // Fan the leaves clear of the inner sight, then cross the last
    // section of the guide together once the other plates carry load.
    const stop = 0.697 * hold
    this.shield(
      stop + (1 - stop) * angle,
      clamp((stroke - guideContact) / (1 - guideContact), 0, 1) *
        (1 - T.MathUtils.smoothstep(stop, 0, guideCam.lift)),
      T.MathUtils.smoothstep(stroke, 0.609, 0.688),
      hold * T.MathUtils.smoothstep(stroke, 0.645, 0.823),
    )
  }
  private close(id: number, open: number, spread = 0) {
    const { left, right, tracks, palm } = this.clamps[id]
    if (palm && palm.plate.visible !== open > 0) {
      const { plate, nozzle, skin } = palm
      plate.visible = open > 0
      plate.geometry = plate.visible ? skin.guard : skin.joined
      nozzle.geometry = plate.visible ? skin.port : skin.joined
    }
    if (tracks) for (const t of tracks) t.visible = open > 0
    // At full spread the helmet clears the liner and
    // stays inside the raised upper arm on the leeward side.
    const gap =
      open * (id === 3 ? 0.14 : id === 2 ? 0.081 : id === 4 ? 0.064 + 0.076 * spread : 0.045 + 0.057 * spread)
    left.position.x = -gap
    right.position.x = gap
    const cant = open * (id === 4 ? 0.044 : 0.13 - 0.086 * spread)
    left.rotation.z = -cant
    right.rotation.z = cant
  }
  private shield(angle: number, power: number, takeup = 0, spread = 0) {
    const clearance = T.MathUtils.smoothstep(angle, 0, guideCam.lift)
    const tilt = T.MathUtils.smoothstep(angle, 0.142, 1)
    // Charge the guides when the pins touch. The light reaches full
    // output as the last fraction of the cam travel compresses the seal.
    this.coating.project(1 - (1 - power) ** 3)
    for (let i = 0; i < 2; i++) {
      const { pivot, push, spar } = this.shutters[i]
      const side = i ? 1 : -1
      pivot.rotation.set(
        T.MathUtils.lerp(0, -0.695, tilt) * (1 - 0.976 * spread),
        side * 0.176 * spread,
        side * 0.087 * spread,
      )
      pivot.position.x = side * (0.008 * clearance + 0.0035 * spread)
      pivot.position.z = bearingZ + (0.038 - 0.013 * spread) * clearance
      push.visible = angle > 0
      if (push.visible) {
        span.copy(pistonEnd).setX(pistonEnd.x * side)
        span.y -= bearingY
        span.z -= bearingZ
        span.applyQuaternion(pivot.quaternion).add(pivot.position).sub(push.position)
        push.scale.z = span.length() / ramLength
        push.quaternion.setFromUnitVectors(forward, span.normalize())
      }
      spar.visible = takeup > 0 && angle > 0
      if (!spar.visible) continue
      const part = this.parts[4],
        jaw = part.children[i]
      span
        .set((i ? 1 : -1) * helmetEye[3], bearingY, bearingZ)
        .applyQuaternion(jaw.quaternion)
        .add(jaw.position)
        .applyQuaternion(part.quaternion)
        .add(part.position)
        .sub(spar.position)
      spar.scale.z = (span.length() * takeup) / stayLength
      spar.quaternion.setFromUnitVectors(forward, span.normalize())
    }
  }
  pose(pose: number, bank: number, yaw: number, flare: number, time: number, showcase = false) {
    this.palmShare = 0
    for (const ankle of this.ankles) for (const g of ankle) g.quaternion.identity()
    for (let i = 0; i < 2; i++) {
      for (const g of this.wrists[i]) g.quaternion.identity()
      this.flex(i, 0)
    }
    const t = this.torso,
      spread = 1 - pose
    const wind = 1 - flare,
      float = Math.sin(time * 2.3)
    t.rotation.set(harness.pitch(pose) * wind, pi + yaw, harness.roll(bank), 'YXZ')
    this.head.rotation.set(-0.55 * wind, -bank * 0.32, -bank * 0.12)
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      const arm = this.arms[i],
        leg = this.legs[i]
      arm.position.set(0.266 * side, 0.216, -0.006)
      arm.rotation.set(
        0.19 + wind * bank * side * 0.39,
        -side * (0.14 + 0.22 * wind),
        side * (0.138 + spread * 0.961 * (1 - flare * 0.78) + 0.014 * float),
      )
      this.bones[i].rotation.set(-0.34 - spread * wind * 0.35 - 0.026 * float, side * 0.08, 0)
      leg.rotation.set(
        -0.113 + 0.098 * flare + side * 0.091 * wind,
        side * 0.06,
        side * (0.078 + 0.191 * spread),
      )
      this.bones[i + 5].rotation.set((0.12 + spread * 0.67) * wind + 0.081 * flare, 0, 0)
    }
    if (showcase) {
      const breath = Math.sin(time * 1.48)
      t.rotation.set(0.048 + 0.005 * breath, -0.505, 0.025, 'YXZ')
      this.head.rotation.set(0.061 - 0.013 * breath, -0.083 + 0.035 * Math.sin(time * 0.49), -0.042)
      for (let i = 0; i < 2; i++) {
        const side = i ? -1 : 1
        this.arms[i].rotation.set(0.19 + side * 0.115, -side * 0.21, side * (0.163 + 0.009 * breath))
        this.bones[i].rotation.set(-0.36 - side * 0.114, 0.095 * side, 0)
        this.legs[i].rotation.set(-0.024 + 0.095 * side, side * 0.14, 0.121 * side)
        this.bones[i + 5].rotation.set(0.061, 0, 0)
      }
    }
  }
  // As the chin or nape reaches the collar the sliding race follows
  // the nod. A turned or rolled helmet runs out of room sooner.
  fitHelmet(s?: Flight) {
    const { x: pitch, y: yaw, z: roll } = this.head.rotation
    const oblique = Math.abs(yaw) * 0.12 + Math.abs(roll) * 0.23
    const chin = (pitch - 0.137 + oblique) * 0.128
    const nape = (-pitch - 0.663 + oblique) * 0.083
    const travel = clamp(Math.max(chin, nape), 0, 0.044)
    // Raise the pilot and inner liner together while the open jaws
    // pass over the two locking dogs on the shoulder of the seal.
    const c = s?.parts[4].coupling
    let lift = 0
    if (s && c) {
      const k = ((s.ticks - c.at) * STEP) / c.duration
      if (k < 0.941) {
        // The open heel swings 55 mm outside the slide. Add its
        // vertical drop on the low side before drawing the jaws in.
        const rise = 0.016 + 0.055 * Math.abs(roll)
        lift = rise * T.MathUtils.smoothstep(k, 0.42, 0.65) * (1 - T.MathUtils.smoothstep(k, 0.795, 0.941))
      }
    }
    this.head.position.set(0, 0.425 + travel + lift, 0.031 + travel * 0.23)
    return travel + lift
  }
  // The chest and root are solved by the flight computer. Blend the
  // other joints locally, including each skin on a shared bearing.
  private posture?: { joint: T.Group; rotation: T.Quaternion; position: T.Vector3 }[]
  holdPosture() {
    this.posture ??= [
      this.head,
      ...this.arms,
      ...this.legs,
      this.bones[0],
      this.bones[1],
      this.bones[5],
      this.bones[6],
      ...this.wrists.flat(),
      ...this.ankles.flat(),
    ].map((joint) => ({ joint, rotation: new T.Quaternion(), position: new T.Vector3() }))
    for (const { joint, rotation, position } of this.posture) {
      rotation.copy(joint.quaternion)
      position.copy(joint.position)
    }
  }
  mixPosture(weight: number) {
    for (const { joint, rotation, position } of this.posture!) {
      joint.quaternion.slerp(rotation, weight)
      joint.position.lerp(position, weight)
    }
  }
  trim(s: Flight, time: number, pose = s.pose, brace = 0) {
    if (brace >= 1) return
    if (brace) this.holdPosture()
    // Wind loads reach the shoulders and ankles out of phase. Let each
    // bearing unload as the capture line transfers force to the pilot.
    const swing = Math.sin(time * 3.1 + 0.5 * Math.sin(time * 1.7))
    const spread = 1 - T.MathUtils.smoothstep(pose, 0.08, 0.965)
    const slip = clamp(s.vx / 27, -1, 1)
    const glide = clamp(s.vz / 26, -1, 1)
    const roll = s.bank - 0.39 * slip
    // Reach across the slipstream as the hips turn out of the drop.
    // A deliberate tuck takes the load off the trailing leg early.
    const release = spread * (1 - T.MathUtils.smoothstep(s.ticks * STEP, 0.037, 1.303))
    this.torso.rotation.y += 0.068 * release
    this.torso.rotation.z -= 0.376 * release
    this.head.rotation.y -= 0.37 * release
    this.head.rotation.x -= 0.164 * release
    this.head.rotation.y += 0.097 * swing + 0.26 * s.bank + 0.112 * slip
    this.head.rotation.x += 0.066 * Math.sin(time * 4.7) - 0.116 * glide
    // Lift the chin toward the catches as the two cheeks converge.
    // Let the wind take it again once the ring carries the load.
    const helmet = s.parts[4].coupling
    if (helmet) {
      const stroke = ((s.ticks - helmet.at) * STEP) / helmet.duration
      if (stroke < 1.82)
        this.head.rotation.x -=
          0.09 * T.MathUtils.smoothstep(stroke, 0, 0.82) * (1 - T.MathUtils.smoothstep(stroke, 1, 1.82))
    }
    this.torso.rotation.z += (1 - brace) * harness.buffet(time)
    this.torso.rotation.y += (1 - brace) * harness.slip(s)
    // Roll the shoulders clear of the wide lip, releasing the load after the latch closes.
    let retract = 0
    for (let id = 2; id <= 3; id++) {
      const hook = s.parts[id].coupling
      if (!hook) continue
      const stroke = ((s.ticks - hook.at) * STEP) / hook.duration
      retract +=
        (id === 2 ? 1 : -1) *
        T.MathUtils.smoothstep(stroke, 0.32, 0.872) *
        (1 - T.MathUtils.smoothstep(stroke, 1.025, 1.56))
    }
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      const pulse = Math.sin(time * 3.88 + side * 0.813)
      const hand = s.parts[i].coupling,
        ankle = s.parts[5 + i].coupling
      const age = hand ? (s.ticks - hand.at) * STEP : 0
      const reach = hand ? T.MathUtils.smoothstep(age, 0, 0.145) * clamp(1 - (age - 0.145) * 1.91, 0, 1) : 0
      const drive = ankle
        ? T.MathUtils.smoothstep((s.ticks - ankle.at) * STEP, 0, 0.148) *
          clamp(1 - ((s.ticks - ankle.at) * STEP - 0.148) * 1.81, 0, 1)
        : 0
      // A bank spills air from one arm and cups the other. Rotate about
      // the humerus so the elbows fold forward in a belly-to-earth fall.
      const load = spread * (1 - 0.77 * reach)
      const balance = side * (0.18 - roll * 0.35 + swing * 0.13)
      this.arms[i].rotation.x += 0.068 * swing * side + 0.062 * pulse + 0.187 * reach + load * balance
      // In a tuck the elbow needs more room to receive the inside jaw
      // without sweeping the cuff through the hip.
      const sweep =
        this.arms[i].rotation.z * side +
        0.095 * pulse +
        (0.23 + 0.198 * pose ** 3) * reach +
        release * (-0.201 * side - 0.128) +
        load * (0.231 + balance - glide * 0.26)
      // As the arm passes shoulder height, float the shoulder blade
      // up and out on the rib cage to clear the dorsal hinges.
      const shrug = T.MathUtils.smoothstep(sweep, 1.334, 2.07)
      this.arms[i].position.x += side * (0.014 * shrug + 0.019 * Math.abs(retract))
      this.arms[i].position.z += 0.041 * retract
      this.arms[i].position.y += 0.024 * shrug
      // Stop the humerus before the forearm folds over the canopy.
      this.arms[i].rotation.z = side * clamp(sweep, 0.109, 2.08)
      this.arms[i].rotateY(side * load * (0.91 + 0.164 * pulse))
      this.bones[i].rotation.x +=
        0.114 * swing * side + 0.17 * reach - load * (0.231 - balance) + release * (-0.021 * side - 0.017)
      // Square the palm with the rails before the emitter slides
      // past the thumb. Release the wrist after the jaws have seated.
      const free = hand
        ? 1 -
          T.MathUtils.smoothstep(age / hand.duration, 0.46, 0.831) *
            (1 - T.MathUtils.smoothstep(age - hand.duration, 0, 0.15))
        : 1
      for (const wrist of this.wrists[i])
        wrist.rotation.set(
          0.181 * load * free,
          -side * load * (0.62 + pulse * 0.079) * free,
          side * (0.164 * load - 0.2 * reach) * free,
        )
      this.legs[i].rotation.x +=
        0.139 * swing * side +
        s.bank * 0.139 * side +
        0.321 * side * release +
        spread * (0.217 - 0.124 * side)
      this.legs[i].rotation.z += side * (0.034 * pulse + 0.163 * drive + 0.094 * release)
      if (release) this.legs[i].rotateY((i ? 0.614 : 0.097) * release)
      this.bones[5 + i].rotation.x +=
        0.176 * pulse -
        0.37 * drive +
        (0.288 - 0.642 * side) * release +
        spread * (0.17 * side - 0.22 * glide)
      // The ankle can reach forward in a tuck without folding the
      // knee backwards. Blend into the extension stop with unit slope,
      // sharing the lost reach between the hip and the shin.
      const hinge = this.bones[5 + i]
      const reachLimit = Math.max(0, 0.2 - hinge.rotation.x)
      let stop = (reachLimit * reachLimit) / (0.14 + reachLimit)
      // Unfold a tucked leg as the brake comes around the back of the
      // knee. The foot can take its weight again after the pins latch.
      let pitch = 0.314 - 0.138 * spread + 0.061 * pulse - 0.17 * drive
      if (ankle) {
        const t = ((s.ticks - ankle.at) * STEP) / ankle.duration
        const flex = Math.max(0, hinge.rotation.x - 0.5)
        // Heel against the seat while the split nozzle crosses the tread.
        // Release the bearing only after the shin contacts are covered.
        pitch *= 1 - T.MathUtils.smoothstep(t, 0.39, 0.781) * (1 - T.MathUtils.smoothstep(t, 1, 1.62))
        const unload = T.MathUtils.smoothstep(t, 0.102, 0.636) * (1 - T.MathUtils.smoothstep(t, 1, 1.68))
        stop -= (unload * flex * flex) / (0.18 + flex)
      }
      hinge.rotation.x += stop
      this.legs[i].rotation.x -= 0.47 * stop
      for (const ankle of this.ankles[i]) ankle.rotation.x = pitch
    }
    if (brace) this.mixPosture(brace)
  }
  arrest(load: number, bank: number, squat: number) {
    const lean = 0.209 + 0.27 * squat
    this.root.position.y -= load * (0.053 + 0.178 * squat)
    this.torso.rotation.x += load * lean
    this.head.rotation.x += load * (0.12 - lean * 0.68)
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1
      const knee = 0.714 + 0.244 * side + 0.52 * squat
      const arm = this.arms[i],
        leg = this.legs[i]
      leg.rotation.x += load * (-knee * 0.87 - 0.07)
      leg.rotation.y += load * side * 0.09
      leg.rotation.z += load * (side * 0.17 - leg.rotation.z + bank * 0.12)
      this.bones[i + 5].rotation.x += load * (knee * 0.95 - lean + 0.053)
      this.bones[i + 5].rotation.z -= load * side * 0.103
      arm.rotation.x += load * (0.062 * side - 0.21 - 0.26 * squat)
      arm.rotation.z += load * side * (0.163 + 0.128 * side + 0.26 * squat)
      this.bones[i].rotation.x -= load * (0.319 - 0.173 * side + 0.41 * squat)
    }
  }
  // Both sole halves share the same contact plane. Solve each leg
  // from the actual hip rather than letting the toes rotate into the floor.
  private plant(i: number, target: T.Vector3, yaw: number, amount = 1) {
    const knee = this.bones[i + 5]
    aim(this.legs[i], knee, this.root.localToWorld(target), shinLength, amount, true)
    const boot = knee
      .getWorldQuaternion(new T.Quaternion())
      .invert()
      .multiply(this.root.quaternion)
      .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw))
    for (const ankle of this.ankles[i]) ankle.quaternion.slerp(boot, amount)
  }
  inspect(angle: number, time: number) {
    this.pose(0.7, 0, 0, 1, time)
    this.root.rotation.set(0, angle, 0)
    this.torso.rotation.set(0.055, 0, 0.012)
    this.head.rotation.set(0.045, -0.04, 0)
    this.arms[0].rotation.x += 0.09
    for (const [i, side] of [1, -1].entries())
      this.plant(i, new T.Vector3(0.19 * side, -0.999, 0.076 * side - 0.013), 0.13 * side)
  }
  touchdown(normal: T.Vector3, compression: number, time: number, amount = 1) {
    // Work in deck coordinates so neither set of flat soles can cut the
    // pitch plane. Rotate the bearings once for both clamshell halves.
    const y = new T.Vector3(0, 1, 0)
    const floor = new T.Quaternion().setFromUnitVectors(y, normal)
    this.root.quaternion.slerp(floor, amount)
    const orient = (member: T.Object3D, x: number, y: number, z: number) => {
      member.quaternion.slerp(
        new T.Quaternion().setFromEuler(new T.Euler(x, y, z, member.rotation.order)),
        amount,
      )
    }
    const height = 1.055 - 0.172 * compression
    const hip = new T.Vector3(0.026, height, -0.038)
    this.root.position.lerp(hip.clone().applyQuaternion(floor).addScaledVector(y, -1.16), amount)
    const breath = 0.009 * Math.sin(time * 2.1)
    orient(this.torso, 0.109 + breath + 0.49 * compression, pi + 0.185, -0.035)
    orient(this.head, 0.081 - 0.31 * compression, 0.168 + breath * 3, -0.031)
    for (const [i, side] of [1, -1].entries()) {
      orient(
        this.arms[i],
        0.25 + side * 0.167 - 0.46 * compression,
        -0.19 * side,
        (0.236 + compression * 0.21) * side,
      )
      orient(this.bones[i], -0.46 - side * 0.18 - 0.17 * compression, 0.131 * side, 0.02 * side)
      const target = new T.Vector3(-0.244 * side, treadDrop, -0.173 * side + 0.02).sub(hip)
      this.plant(i, target, pi + 0.149 * side, amount)
    }
  }
  // With the struts bottomed out the load goes into both knees. Hands
  // hang in front of the shins while the sole bearings stay on the deck.
  brace(normal: T.Vector3, compression: number, time: number) {
    const floor = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), normal)
    const dip = clamp(compression, 0, 1)
    const hip = new T.Vector3(-0.045, 1.005 - 0.327 * dip, 0.106)
    this.root.quaternion.copy(floor)
    this.root.position.copy(hip).applyQuaternion(floor).y -= 1.16
    const breath = 0.015 * Math.sin(time * 3.8)
    this.torso.rotation.set(0.32 + 0.61 * dip + breath, pi + 0.11, -0.08, 'YXZ')
    this.head.rotation.set(0.215 - 0.174 * dip + breath, -0.19, -0.127)
    for (const [i, side] of [1, -1].entries()) {
      const sole = new T.Vector3(-0.344 * side, treadDrop, 0.082 - 0.203 * side)
      this.plant(i, sole.sub(hip), pi + 0.24 * side)
      const palm = new T.Vector3(-0.49 * side, 0.778 - 0.207 * dip + 0.084 * side, -0.369 - 0.104 * side)
      aim(this.arms[i], this.bones[i], this.root.localToWorld(palm.sub(hip)), wristLength, 1)
    }
  }
  ghost() {
    this.root.traverse((m) => {
      if (m instanceof T.Mesh) m.material = ghost
    })
  }
}
const pi = Math.PI
