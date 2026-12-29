import * as T from 'three'
import { Yard, type Vec } from './yard'
import ripstop from './shaders/ripstop.glsl?raw'
import vertexShader from './shaders/risers.vert.glsl?raw'
import fragmentShader from './shaders/risers.frag.glsl?raw'

// Nine open ram-air cells. The same seam points support the ribs and the
// three ranks of suspension lines as the packed wing spreads.
const ranks = [0.08, 0.58, 0.93]
const chord = [0, 0.014, 0.042, ranks[0], 0.16, 0.25, 0.39, ranks[1], 0.72, 0.84, 0.89, ranks[2], 0.982, 1]
const steps = 6
const halfSpan = 3.55

// One unloaded rib between each pair of suspension ribs. The nose is
// open, with a swept lower lip. Both sheets meet at the trailing edge.
function skin(a: number, k: number, under = false): Vec {
  const bend = (a - 4.5) / 4.5
  const arch = 4.54 - 1.12 * bend * bend
  const load = Math.sin((a % 1) * Math.PI)
  const bay = Math.sin(((a * 2) % 1) * Math.PI)
  const swell = 0.034 * load + 0.028 * bay
  const camber = Math.sin(Math.PI * k)
  const pinch = 1 - k ** 1.87
  const thickness = (0.086 + 0.025 * load + 0.065 * bay + (0.168 + 0.007 * bay) * camber) * pinch
  const wrinkle = 0.024 * Math.sin(a * 13.53 + k * 27.4) * Math.sin(a * 7.35 + k * 17.8) * load
  return [
    bend * halfSpan,
    arch + 0.28 * camber + (0.66 - 0.4 * k) * swell + wrinkle + (under ? -thickness : thickness),
    1.62 -
      3.1 * k +
      (0.747 * k - 0.786) * bend * bend +
      (0.114 * load + 0.087 * bay) * (1 - 1.49 * k) -
      (under ? 0.204 * (1 - k) ** 2 : 0),
  ]
}

// Cache all thirty tie points in wing space. Only their transform
// changes during opening.
const tabs = Array.from({ length: 10 }, (_, i) => ranks.map((k) => skin(i, k, true)))

function ramAir() {
  const fabric = new Yard()
  const tint = new T.Color()
  for (let j = 0; j < 18; j++) {
    const cell = Math.floor(j / 2)
    const orange = cell < 2 || cell > 6 || cell === 4
    const cloth = chord.map(() => (orange ? 0xfa580c : 0xdcd8bf))
    const stain = orange ? 0x7a1b0a : 0x716359
    for (const under of [false, true]) {
      const rows = chord.map((k) =>
        Array.from({ length: steps + 1 }, (_, i) => skin(0.5 * (j + i / steps), k, under)),
      )
      fabric.finish(under ? -1 : 1, () => fabric.skin(rows, cloth))
    }
    // Baffles only see light through the mouth of the cell.
    for (let i = 0; i < steps; i++) {
      const a = (j + i / steps) * 0.5,
        b = (j + (i + 1) / steps) * 0.5
      fabric.facet(
        orange ? 0x200902 : 0x2d1d14,
        skin(a, 0.25),
        skin(b, 0.25),
        skin(b, 0.25, true),
        skin(a, 0.25, true),
      )
    }
    for (const rib of j === 17 ? [j * 0.5, 9] : [j * 0.5]) {
      const tip = rib === 0 || rib === 9
      for (let v = 0; v < chord.length - 1; v++) {
        const k = chord[v],
          q = chord[v + 1]
        const color = tip
          ? k > 0.74
            ? 0x38281e
            : 0xa12e0e
          : tint
              .setHex(stain)
              .multiplyScalar(0.033 + 0.68 * Math.exp(-k * 56))
              .getHex()
        fabric.facet(
          color,
          skin(rib, k),
          skin(rib, k, true),
          skin(rib, q, true),
          q === 1 ? undefined : skin(rib, q),
        )
      }
      fabric.pipe(0xcfb89a, skin(rib, 0, true), skin(rib, 0), 0.008, 4)
    }
  }
  const g = fabric.geometry()
  const pos = g.getAttribute('position'),
    colors = g.getAttribute('color')
  const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2)
  // Each single-colour skin shares a row at every chord station.
  // The sign of U identifies the sheet. A zero UV reserves the baffles.
  for (const [start, end, side] of fabric.exposure) {
    for (let i = start; i < end; i++) {
      const a = (pos.getX(i) / halfSpan) * 4.5 + 4.5
      uv.setXY(i, side * (1 + a), chord[Math.floor((i - start) / (steps + 1))])
      const load = Math.abs(Math.sin(Math.PI * a))
      const bay = Math.abs(Math.sin(Math.PI * a * 2))
      const gain = (0.735 + 0.265 * load) * (0.876 + 0.135 * bay) * (side > 0 ? 0.923 : 1.14)
      colors.setXYZ(i, colors.getX(i) * gain, colors.getY(i) * gain, colors.getZ(i) * gain)
    }
  }
  g.setAttribute('uv', uv)
  return g
}

function nylon() {
  const fabricPaint = new T.MeshStandardMaterial({ roughness: 0.895, vertexColors: true, side: T.DoubleSide })
  fabricPaint.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 cloth;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncloth=uv;')
    shader.fragmentShader =
      ripstop +
      '\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\nripstop(diffuseColor.rgb);')
        .replace(
          '#include <lights_fragment_end>',
          `
  #include <lights_fragment_end>
  if (abs(cloth.x)>.5 && gl_FrontFacing==(cloth.x>0.)){
    vec3 transmitted=vec3(0.);
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      float behind=max(0.,-dot(normal,directionalLights[i].direction));
      transmitted+=directionalLights[i].color*behind;
    }
    reflectedLight.directDiffuse+=diffuseColor.rgb*transmitted*0.213*RECIPROCAL_PI;
  }
`,
        )
  }
  return fabricPaint
}

export function canopy(root: T.Group) {
  const frame = new T.Group()
  frame.add(new T.Mesh(ramAir(), nylon()))
  const lines = new T.InstancedMesh(
    new T.PlaneGeometry(2, 1),
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: T.UniformsUtils.clone(T.UniformsLib.lights),
      lights: true,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
    }),
    4 + tabs.length * ranks.length,
  )
  // Every riser stays in this local envelope throughout deployment.
  // A fixed conservative bound also culls parachutes behind the pilot.
  lines.boundingSphere = new T.Sphere(new T.Vector3(0, 2.3, 0), 5.2)
  lines.instanceMatrix.setUsage(T.DynamicDrawUsage)
  for (let i = 0; i < lines.count; i++) lines.setColorAt(i, new T.Color(i < 4 ? 0xa58a61 : 0xd9d7c6))
  frame.add(lines)
  root.add(frame)
}

const up = new T.Vector3(0, 1, 0),
  diff = new T.Vector3(),
  middle = new T.Vector3(),
  scale = new T.Vector3()
const axis = new T.Quaternion(),
  matrix = new T.Matrix4()
const ends = Array.from({ length: 4 }, () => new T.Vector3())
const shoulder = new T.Vector3(),
  tip = new T.Vector3()

// Eject the pack aft. The lines trail along the deployment axis
// until the inflating cells carry them above the ejection harness.
const packHeight = (opening: number) => 0.115 + 0.155 * T.MathUtils.smoothstep(opening, 0, 0.38)
function inflate(cloth: T.Object3D, age: number, span: number, opening: number, overhead: number) {
  const trail = (0.204 + 0.92 * overhead) * (1 - T.MathUtils.smoothstep(span, 0.015, 0.49))
  cloth.rotation.set(-trail - 0.13 + 0.04 * Math.sin(1.6 * age), 0, Math.sin(2.4 * age) * 0.084)
  cloth.position.set(0, packHeight(opening), -0.32 * (1 - opening))
  cloth.scale.set(0.014 + span * 0.986, opening, 0.034 + 0.966 * span)
  cloth.updateMatrix()
  return trail
}

// The view follows the same leading edge, wingtips and trailing edge
// as the suspension lines, even if the suit is inverted at capture.
const projection = new T.Object3D()
const corners = [0, 4.5, 9].flatMap((a) => [0, 0.34, 1].map((k) => skin(a, k)))
export function outline(age: number, span: number, overhead: number, visit: (p: T.Vector3) => void) {
  inflate(projection, age, span, 1 - (1 - span) ** 3, overhead)
  for (const p of corners) visit(tip.fromArray(p).applyMatrix4(projection.matrix))
}

// Only the fabric scales. Webbing stays attached to the rotating harness
// throughout opening, including when the whole wing is still in the pack.
export function tension(
  frame: T.Object3D,
  body: T.Object3D,
  age: number,
  span: number,
  opening: number,
  overhead = 0,
) {
  const [cloth, cords] = frame.children as [T.Mesh, T.InstancedMesh]
  const trail = inflate(cloth, age, span, opening, overhead)
  body.updateMatrix()
  let count = 0
  function join(a: T.Vector3, b: T.Vector3, r: number) {
    diff.subVectors(b, a)
    scale.set(r, diff.length(), r)
    axis.setFromUnitVectors(up, diff.normalize())
    middle.addVectors(a, b).multiplyScalar(0.5)
    cords.setMatrixAt(count++, matrix.compose(middle, axis, scale))
  }
  const rise = 0.68 * opening * Math.cos(trail),
    sweep = 0.68 * opening * Math.sin(trail)
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1,
      front = i % 2 === 0
    shoulder.set(0.174 * side, 0.218, front ? 0.064 : -0.075).applyMatrix4(body.matrix)
    ends[i].set(
      (0.19 + 0.13 * opening) * side,
      packHeight(opening) + rise,
      -0.27 * (1 - opening) - sweep + (front ? 0.048 : -0.116) * opening,
    )
    join(shoulder, ends[i], front ? 0.014 : 0.011)
  }
  for (let i = 0; i < tabs.length; i++)
    for (let j = 0; j < ranks.length; j++) {
      const ring = ends[(i < 5 ? 0 : 2) + (ranks[j] < 0.5 ? 0 : 1)]
      tip.fromArray(tabs[i][j]).applyMatrix4(cloth.matrix)
      join(ring, tip, 0.0046)
    }
  cords.instanceMatrix.needsUpdate = true
}
