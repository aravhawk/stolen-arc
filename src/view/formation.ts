import { environment } from '../sim/campaign'
import * as T from 'three'
import { STEP, type Flight } from '../sim/flight'
import { theatres } from '../sim/campaign'
import { black, graphite, soot, skin, magnesium, bone, wing } from '../geometry/airframe'
import { Yard } from './yard'
import type { rays } from './rays'
import type { vaporBatch } from './vapor'

// These airframes pass above the engagement. A single low-detail shell
// includes the nacelles and the entire empennage even at long range.
function transporter(y: Yard) {
  const stripe = 0x9e401d
  y.loft(
    bone,
    0,
    [
      [-34, 1.18, 4.39, 2.34],
      [-26, 2.57, 4.17, 0.43],
      [-18, 4.17, 4.19, -3.12],
      [-10, 4.67, 4.31, -4.72],
      [12, 4.73, 4.5, -4.86],
      [23, 4.42, 4.15, -4.31],
      [27, 3.32, 2.65, -3.41],
      [31, 1.46, 0.51, -2.72],
      [31.69, 0.33, -0.58, -1.24],
    ],
    14,
    0.81,
  )
  y.loft(
    graphite,
    0,
    [
      [19, 4.48, 4.62, 0.12],
      [25.1, 4.23, 3.65, 0.06],
      [28.11, 3.29, 2.12, 0.14],
      [29.45, 1.48, 0.81, 0.27],
    ],
    12,
    0.75,
  )
  // T-tail with an orange registration band.
  wing(
    y,
    magnesium,
    [
      [0, 3.46, -13.46, -32.49, 1.29],
      [0, 11.82, -22.41, -34.08, 0.72],
      [0, 15.34, -25.47, -34.4, 0.41],
    ],
    1,
    skin,
    Math.PI * 0.5,
  )
  wing(
    y,
    stripe,
    [
      [0, 10.25, -20.51, -33.88, 0.93],
      [0, 12.54, -22.87, -34.26, 0.83],
    ],
    1,
    magnesium,
    Math.PI * 0.5,
  )
  for (const side of [-1, 1]) {
    wing(
      y,
      bone,
      [
        [0, 15.08, -23.71, -34.41, 0.86],
        [8.84, 15.53, -28.53, -35.91, 0.62],
        [14.51, 15.93, -31.56, -36.61, 0.31],
      ],
      side,
      magnesium,
    )
    wing(
      y,
      bone,
      [
        [1.69, 3.46, 13.03, -11.21, 1.85],
        [11.62, 3.89, 9.23, -9.64, 1.39],
        [26.72, 3.66, 2.71, -7.51, 0.94],
        [38.48, 4.84, -2.84, -7.83, 0.279],
        [40.29, 7.84, -5.78, -9.18, 0.14],
      ],
      side,
      magnesium,
    )
    wing(
      y,
      stripe,
      [
        [31.11, 4.14, 0.8, -7.81, 0.86],
        [33.27, 4.34, -0.16, -7.94, 0.716],
      ],
      side,
    )
    wing(
      y,
      magnesium,
      [
        [4.4, 2.93, -6.13, -11.8, 0.69],
        [21.56, 3.41, -4.25, -9.67, 0.58],
        [35.08, 4.16, -4.79, -8.36, 0.24],
      ],
      side,
      soot,
    )
    for (const x of [8.94, 16.18, 24.71]) {
      y.loft(
        magnesium,
        side * x,
        [
          [-12.71 + x * 0.075, 0.241, 3.44, 2.68],
          [-6.49, 0.56, 3.76, 1.99],
          [4.07, 0.34, 3.54, 2.178],
        ],
        7,
      )
    }
    y.finish(0.78, () => y.pipe(black, [side * 39.84, 7.39, -5.63], [side * 40.275, 7.846, -6.77], 0.14, 5))
    y.loft(
      magnesium,
      side * 4.12,
      [
        [-14, 0.72, -1.61, -4.07],
        [-8, 1.48, 0.15, -4.33],
        [8, 1.39, 0.129, -4.16],
        [15, 0.66, -1.02, -3.53],
      ],
      8,
    )
    for (const [x, z] of [
      [11.69, 12.31],
      [23.65, 7.68],
    ]) {
      const r = x * side
      y.loft(
        soot,
        r,
        [
          [-7 + z, 0.62, 3.71, 0.41],
          [-2 + z, 0.71, 4.14, -1.51],
          [z + 1, 0.36, 1.87, -0.89],
        ],
        8,
      )
      y.turn(
        r,
        -0.63,
        [
          [0, z - 12.26, black],
          [1.12, z - 12.47, graphite],
          [1.23, z - 12.97, black],
          [1.56, z - 12.92, magnesium],
          [2.31, z - 9.6, soot],
          [2.83, z - 8.64, magnesium],
          [3.26, z - 5.19, bone],
          [3.12, z - 2.16, bone],
          [3.13, z - 1.54, stripe],
          [2.91, z + 0.11, magnesium],
          [2.57, z + 0.19, bone],
          [2.28, z - 0.36, graphite],
          [0, z - 1.11, black],
        ],
        18,
      )
      y.finish(0.43, () =>
        y.turn(
          r,
          -0.63,
          [
            [1.14, z - 12.77, soot],
            [0.65, z - 12.58, black],
          ],
          12,
        ),
      )
    }
  }
}
function dreadnought(y: Yard) {
  y.loft(
    soot,
    0,
    [
      [-31, 3.6, 4.86, 0.29],
      [-14, 11.21, 8.61, -4.96],
      [6, 13.14, 9.06, -8.44],
      [16, 9.41, 8.59, -7.19],
      [27, 5.21, 3.12, -4.89],
      [32, 1.86, 0.34, -2.24],
    ],
    16,
    0.69,
  )
  y.loft(
    graphite,
    0,
    [
      [-26, 3.21, 0.16, -4.29],
      [-5, 10.49, -1.78, -10.87],
      [16, 9.56, -2.82, -9.83],
      [29, 3.04, -1.52, -5.42],
    ],
    12,
  )
  y.loft(
    skin,
    0,
    [
      [-21, 6.93, 7.24, 1.04],
      [-7, 9.82, 12.51, 3.16],
      [6, 9.41, 13.09, 6.21],
      [19, 6.14, 8.33, 3.94],
      [25, 4.01, 5.79, 1.54],
    ],
    12,
    0.69,
  )
  for (const side of [-1, 1]) {
    // A dark chine carries the lower antenna arrays past the bridge.
    y.loft(
      graphite,
      side * 6.18,
      [
        [-19, 1.04, -2.35, -4.92],
        [-6, 3.54, -4.99, -11.87],
        [12, 3.23, -6.29, -11.41],
        [24, 1.09, -3.49, -7.31],
      ],
      10,
      0.67,
    )
    y.loft(
      graphite,
      side * 5.24,
      [
        [-24, 0.67, 5.74, 2.68],
        [2, 3.82, 13.41, 6.13],
        [16, 2.47, 10.11, 6.84],
        [21, 0.71, 6.56, 4.07],
      ],
      9,
      0.76,
    )
    y.finish(1.73, () => y.pipe(black, [side * 0.63, 2.83, 28], [side * 4.87, 2.499, 26.82], 0.412, 6))
    wing(
      y,
      skin,
      [
        [6, 1.78, 14.51, -24.61, 5.61],
        [19, 1.29, 11.21, -20.29, 4.58],
        [34, 1.01, 3.94, -13.31, 2.72],
        [47, 1.7, -0.49, -13.64, 2.09],
        [63, 4.52, -8.19, -18.51, 0.71],
        [67, 6.91, -13.7, -17.28, 0.33],
      ],
      side,
      magnesium,
    )
    wing(
      y,
      graphite,
      [
        [8, -2.99, 11.71, -17.46, 3.11],
        [17, -3.51, 7.83, -20.73, 2.93],
        [41, -1.05, -1.51, -13.61, 1.76],
        [61, 1.91, -10.42, -17.12, 0.47],
      ],
      side,
      soot,
    )
    wing(
      y,
      soot,
      [
        [14, 5.26, -0.42, -20.42, 1.61],
        [19, 14.12, -13.12, -30.71, 1.38],
        [22, 19.17, -20.41, -32.89, 0.64],
      ],
      side,
      skin,
      1.02,
    )
    wing(
      y,
      graphite,
      [
        [42, 2.46, 2.7, -8.69, 0.97],
        [53, 2.9, -1.72, -12.31, 0.78],
        [64, 4.96, -9.05, -17.43, 0.32],
      ],
      side,
      skin,
    )
    wing(
      y,
      graphite,
      [
        [52, 1.99, -5.31, -17.56, 1.25],
        [59, -5.86, -11.18, -19.13, 0.42],
      ],
      side,
    )
    for (const [x, z, r] of [
      [17, 18.3, 6.81],
      [38, 9.62, 7.04],
    ]) {
      const d = x * side
      // Swept compressor faces and titanium centre bodies in the throat.
      for (let j = 0; j < 14; j++) {
        const a = (j * Math.PI) / 7
        y.turn(
          d,
          0.61,
          [
            [0.172 * r, z - 2.93, graphite],
            [0.67 * r, z - 2.82, j % 2 ? 0x232b32 : 0x313637],
          ],
          2,
          a,
          a + 0.253,
        )
      }
      y.turn(
        d,
        0.61,
        [
          [0.246 * r, z - 3.8, graphite],
          [0.189 * r, z - 1.81, skin],
          [0.137 * r, z - 1.34, magnesium],
          [0, z - 1.16, soot],
        ],
        12,
      )
      y.loft(
        soot,
        d,
        [
          [-z - 1.5, 0.93, 6.12, 3.09],
          [-z * 0.39, 3.49, 8.14, 5.97],
          [z * 0.44, 3.81, 8.56, 6.48],
          [z * 0.96, 1.75, 7.39, 6.02],
        ],
        10,
        0.62,
      )
      y.finish(3.02, () =>
        y.turn(
          x * side,
          0.61,
          [
            [r * 0.813, z - 0.191, graphite],
            [r * 0.75, z - 0.153, graphite],
          ],
          16,
        ),
      )
      y.finish(2.91, () =>
        y.turn(
          x * side,
          0.61,
          [
            [r * 0.56, -z - 6.17, graphite],
            [r * 0.14, -z - 6.31, graphite],
          ],
          16,
        ),
      )
      y.turn(
        x * side,
        0.61,
        [
          [0, -z - 5.78, black],
          [0.6 * r, -z - 6.12, graphite],
          [0.79 * r, -z - 2.24, soot],
          [r, -0.14 * z, skin],
          [1.04 * r, z * 0.48, magnesium],
          [1.01 * r, z * 0.81, graphite],
          [r, z * 0.947, skin],
          [0.874 * r, z, magnesium],
          [0.762 * r, z - 0.58, black],
          [0.68 * r, z - 3.61, graphite],
          [0, z - 4.12, black],
        ],
        24,
      )
    }
  }
}
// At this range the panel grain is below pixel resolution. Keep the
// environment reflection and introduce lateral haze after the hot metal.
function coating() {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.58,
    roughness: 0.46,
    side: T.DoubleSide,
  })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float glow; varying float heat;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nheat=glow;')
    shader.fragmentShader =
      'varying float heat;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
       float distanceToEye=length(vViewPosition);
       // Thin into cloud before the camera's far plane, with depth
       // coverage retained for the intersecting nacelles and spars.
       if(distanceToEye>3750.){
         float cut=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
         if(cut<smoothstep(3750.,5540.,distanceToEye))discard;
       }
       float haze=1.-exp(-distanceToEye*.000279);
       outgoingLight+=vec3(1.,.168,.025)*heat;
       outgoingLight=mix(outgoingLight,vec3(.051,.069,.101),haze);
       #include <opaque_fragment>
    `,
      )
  }
  return mat
}
function ships(parent: T.Group, siege: boolean, surface: T.Material) {
  const yard = new Yard()
  if (siege) dreadnought(yard)
  else transporter(yard)
  const geometry = yard.geometry()
  const heat = new Float32Array(geometry.getAttribute('position').count)
  for (const [a, b, gain] of yard.exposure) heat.fill(gain, a, b)
  geometry.setAttribute('glow', new T.BufferAttribute(heat, 1))
  const group = new T.InstancedMesh(geometry, surface, 6)
  group.name = siege ? 'armada' : 'convoy'
  group.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.frustumCulled = false
  group.visible = false
  parent.add(group)
  return group
}
const patrol = [
  [-531, 246, 1040],
  [421, 138, 931],
  [1173, 364, 1430],
  [-1513, 506, 1822],
  [-491, 258, 2341],
  [1723, 743, 3072],
]
const fleet = [
  [759, 317, 1452],
  [-892, 386, 1612],
  [1874, 194, 2161],
  [-1882, 283, 2355],
  [-831, 394, 3451],
  [657, 756, 3768],
]
export function flotilla(parent: T.Group, mist: ReturnType<typeof vaporBatch>, fx: ReturnType<typeof rays>) {
  const surface = coating()
  const cargo = ships(parent, false, surface),
    navy = ships(parent, true, surface)
  const rig = new T.Object3D()
  const a = new T.Vector3(),
    b = new T.Vector3()
  return (s: Flight) => {
    const id = environment(s.run),
      siege = id === 3
    cargo.visible = navy.visible = false
    if (!s.mission || id < 2 || s.mission.drill || s.status === 'impact') return
    const wing = siege ? navy : cargo
    wing.count = 0
    const t = s.ticks * STEP - (s.assembly ?? 0)
    const v = siege ? 61 : 112
    for (let j = 0; j < 6; j++) {
      const [x, h, z] = (siege ? fleet : patrol)[j]
      const phase = 0.029 * t + j * 0.68
      const yaw = siege ? -0.232 : Math.PI - 0.549
      const turn = 0.129 * Math.cos(phase)
      const sway = ((0.129 * v) / 0.029) * (Math.sin(phase) - Math.sin(j * 0.68))
      rig.position.set(
        x - s.x + t * v * Math.sin(yaw) + sway * Math.cos(yaw),
        theatres[s.run.theatre].entry + h - s.h + 13 * Math.sin(phase),
        s.z - z + t * v * Math.cos(yaw) - sway * Math.sin(yaw),
      )
      const d = rig.position.length()
      if (d > 5770) continue
      const visibility = 1 - T.MathUtils.smoothstep(d, 3530, 5420)
      rig.rotation.set(
        -Math.atan2(0.377 * Math.cos(phase), v),
        yaw + Math.atan(turn),
        Math.atan((v * 0.129 * 0.029 * Math.sin(phase)) / 9.81),
        'YXZ',
      )
      rig.scale.setScalar((siege ? 2.26 : 1.254) * (j === 1 ? 1.2 : j > 2 ? 0.88 : 1))
      rig.updateMatrix()
      wing.setMatrixAt(wing.count++, rig.matrix)
      if (!visibility) continue
      for (const side of [-1, 1])
        for (let i = 0; i < 2; i++) {
          const x = (siege ? (i ? 17 : 38) : i ? 11.69 : 23.65) * side
          const h = siege ? 0.61 : -0.63
          const z = siege ? (i ? -24.59 : -15.89) : i ? -0.64 : -5.31
          a.set(x, h, z).applyMatrix4(rig.matrix)
          b.set(x, h, z - (siege ? 158 : 186) * (1 - 0.134 * i)).applyMatrix4(rig.matrix)
          mist.segment(
            a,
            b,
            siege ? 10.34 : 7.91,
            (siege ? 0.057 : 0.124) * (i ? 0.623 : 1) * visibility,
            true,
          )
          fx.glow(a, siege ? 34 : 9, siege ? 0xff7217 : 0xffdbac, (siege ? 0.47 : 0.256) * visibility)
        }
    }
    wing.visible = wing.count > 0
    if (wing.visible) wing.instanceMatrix.needsUpdate = true
  }
}
