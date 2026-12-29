import * as T from 'three'
import { black, bone, caution, graphite, keel, magnesium, skin, soot, wing } from '../geometry/airframe'
import { Yard, type Vec, shipSteel } from './yard'

// Local coordinates in metres. The nose is +Z and the main wheel patches
// are at y = 0. Stagger each airframe to keep its tail off the foul line.
export const moorings = ([-1, 1] as const).flatMap((side) => [
  [side * 21.96, -19.5, Math.PI - side * 0.54],
  [side * 22.47, -38.6, Math.PI - side * 0.58],
  [side * 22.3, -57.34, Math.PI - side * 0.47],
  [side * 21.7, -141.7, Math.PI - side * 0.67],
  [side * 20.31, -161.6, Math.PI - side * 0.69],
  [side * 20.7, -180.9, Math.PI - side * 0.67],
])
const lowViz = 0x737f85,
  topcoat = 0x899499,
  ash = 0x4d5556,
  rubber = 0x15191b
const angles = [-1, 1]
function undercarriage(y: Yard) {
  const hub = (x: number, h: number, z: number, r: number) => {
    // Grooved tread, sidewall, recessed hub and axle.
    const pos = (i: number, dx: number, k: number): Vec => [
      x + dx * r,
      h + k * r * Math.sin((i * Math.PI) / 8),
      z + k * r * Math.cos((i * Math.PI) / 8),
    ]
    for (const side of angles) {
      const profile = [
        [0, 1, rubber],
        [0.21, 1, rubber],
        [0.3, 0.93, rubber],
        [0.34, 0.72, rubber],
        [0.31, 0.53, graphite],
        [0.25, 0.45, bone],
        [0.28, 0.31, magnesium],
        [0.33, 0.19, soot],
        [0.33, 0, bone],
      ]
      for (let j = 1; j < profile.length; j++) {
        const [w, a] = profile[j - 1],
          [v, b, c] = profile[j]
        for (let i = 0; i < 16; i++) {
          const p = pos(i, w * side, a),
            q = pos(i + 1, w * side, a),
            t = pos(i, v * side, b)
          y.facet(c, p, q, b ? pos(i + 1, v * side, b) : t, b ? t : undefined)
        }
      }
    }
    for (const s of angles) y.slab(0xb88432, x, 0.066, z + s * r * 0.98, r * 0.98, 0.132, 0.163, 0.033)
  }
  y.pipe(magnesium, [0, 1.63, 4.09], [0, 0.291, 4.45], 0.091, 8)
  y.pipe(bone, [0, 1.3, 3.69], [0, 0.52, 4.39], 0.047)
  for (const side of angles) {
    hub(0.152 * side, 0.301, 4.45, 0.3)
    const end: Vec = [1.51 * side, 0.397, -1.9]
    y.pipe(bone, [1.06 * side, 1.73, -1.67], end, 0.114, 9)
    y.pipe(soot, [1.1 * side, 1.54, -1.66], [1.36 * side, 0.85, -1.8], 0.158, 8)
    y.pipe(bone, [0.61 * side, 1.42, -0.97], end, 0.065)
    y.pipe(ash, [1.54 * side, 1.28, -2.63], end, 0.053)
    hub(1.67 * side, 0.401, -1.9, 0.4)
    y.facet(
      lowViz,
      [1.57 * side, 1.65, -2.62],
      [1.75 * side, 1.5, -0.8],
      [1.86 * side, 1.03, -1.09],
      [1.75 * side, 0.85, -2.4],
    )
    for (const [x, z, u, v] of [
      [1.4, -1.8, 2.83, -3.35],
      [0.18, 4.2, 1.57, 5.66],
      [1.53, -1.61, 2.87, 0.55],
    ]) {
      y.pipe(0x938456, [x * side, 0.75, z], [u * side, 0.041, v], 0.022, 4)
      y.slab(magnesium, u * side, 0.026, v, 0.23, 0.046, 0.18, 0.06)
    }
  }
}
export function fighter() {
  const fuselage = new Yard(),
    glass = new Yard(),
    kit = new Yard()
  const y = fuselage
  y.loft(lowViz, 0, [
    [-6.59, 0.61, 2.22, 1.81],
    [-5.71, 1.23, 2.46, 1.58],
    [-3.18, 1.56, 2.83, 1.36],
    [-0.83, 1.38, 2.99, 1.19],
    [1.48, 1.01, 3.04, 1.19],
    [3.97, 0.76, 2.77, 1.22],
    [5.19, 0.688, 2.55, 1.3],
    [6.29, 0.56, 2.35, 1.43],
    [7.08, 0.411, 2.16, 1.55],
  ])
  y.loft(ash, 0, [
    [7.04, 0.419, 2.18, 1.548],
    [7.92, 0.247, 1.999, 1.59],
    [8.68, 0.076, 1.829, 1.673],
    [8.98, 0.009, 1.74, 1.719],
  ])
  y.loft(topcoat, 0, [
    [-4.34, 0.22, 2.66, 2.21],
    [-1.41, 0.521, 3.073, 2.14],
    [1.38, 0.672, 3.124, 2.59],
    [3.8, 0.702, 2.935, 2.31],
    [5.71, 0.365, 2.482, 2.079],
  ])
  y.loft(graphite, 0, [
    [1.62, 0.49, 3.087, 2.738],
    [2.24, 0.65, 3.185, 2.715],
    [4.41, 0.593, 2.94, 2.508],
    [5.7, 0.164, 2.501, 2.375],
  ])
  glass.loft(
    0x263943,
    0,
    [
      [1.595, 0.361, 3.071, 2.7],
      [2.383, 0.599, 3.382, 2.71],
      [3.164, 0.636, 3.526, 2.614],
      [3.938, 0.626, 3.48, 2.525],
      [4.784, 0.537, 3.217, 2.485],
      [5.333, 0.319, 2.81, 2.35],
      [5.68, 0.089, 2.49, 2.321],
    ],
    24,
  )
  y.loft(soot, 0, [
    [4.02, 0.635, 3.488, 2.52],
    [4.069, 0.637, 3.472, 2.511],
  ])
  for (const side of angles) {
    wing(
      y,
      topcoat,
      [
        [0.46, 2.16, 5.29, -5.43, 0.41],
        [1.55, 2.17, 2.822, -5.01, 0.351],
        [2.32, 2.17, 0.87, -4.11, 0.22],
        [4.633, 2.031, -1.38, -3.86, 0.131],
      ],
      side,
      bone,
    )
    wing(
      y,
      skin,
      [
        [1.76, 2.097, -3.42, -4.45, 0.104],
        [4.644, 2.016, -3.256, -4.25, 0.061],
      ],
      side,
      ash,
    )
    // Hinged wing tips stand above the aircraft in the parking area.
    const flap = (x: number, h: number, n: number, t: number) =>
      [x, h, n, t, 0.105] as [number, number, number, number, number]
    wing(
      y,
      lowViz,
      [flap(4.62, 2.018, -1.41, -4.16), flap(4.78, 3.14, -2.38, -4.27), flap(4.885, 4.015, -3.095, -4.356)],
      side,
      magnesium,
      Math.atan2(4.015 - 2.018, 4.885 - 4.62),
    )
    y.pipe(soot, [4.62 * side, 2.05, -1.47], [4.62 * side, 2.05, -4.18], 0.108, 8)
    for (const z of [-3.65, -2.54, -1.68])
      y.pipe(bone, [4.62 * side, 2.06, z], [4.62 * side, 2.06, z - 0.215], 0.133, 8)
    y.pipe(ash, [4.89 * side, 4.036, -4.62], [4.89 * side, 4.036, -2.863], 0.067)
    y.pipe(caution, [4.89 * side, 4.036, -4.32], [4.89 * side, 4.036, -4.183], 0.073)
    // Inlets, deep shadow at the splitter, twin motor cans and iris petals.
    keel(y, skin, 1.09 * side, [
      [-5.55, 0.592, 2.22, 1.234, 0.423],
      [-2.77, 0.74, 2.364, 1.187, 0.58],
      [0.94, 0.77, 2.265, 1.229, 0.6],
      [2.84, 0.626, 2.232, 1.321, 0.835],
    ])
    keel(y, black, 1.09 * side, [
      [2.81, 0.563, 2.146, 1.392, 0.83],
      [2.91, 0.566, 2.153, 1.385, 0.83],
    ])
    y.loft(lowViz, 0.842 * side, [
      [-6.465, 0.651, 2.499, 1.209],
      [-5.36, 0.802, 2.704, 1.142],
      [-2.45, 0.937, 2.8, 1.21],
      [0.231, 0.89, 2.738, 1.29],
    ])
    kit.turn(
      0.842 * side,
      1.864,
      [
        [0.646, -6.41, ash],
        [0.659, -6.51, 0x414442],
        [0.662, -6.578, 0x918772],
        [0.644, -6.601, graphite],
        [0.64, -6.739, 0x525554],
        [0.652, -6.751, magnesium],
        [0.653, -6.785, 0x837b70],
        [0.635, -6.814, soot],
        [0.634, -6.94, 0x353b3e],
        [0.563, -7.491, graphite],
        [0.547, -7.504, 0x857b6a],
        [0.53, -7.481, ash],
        [0.467, -7.18, graphite],
        [0.433, -7.172, soot],
        [0.407, -7.041, black],
        [0.481, -6.939, ash],
        [0.479, -6.608, black],
        [0.053, -6.606, black],
        [0.054, -6.968, ash],
        [0, -7.012, graphite],
      ],
      36,
    )
    for (let j = 0; j < 18; j++) {
      const lip = (i: number, r: number, z: number): Vec => [
        0.842 * side + r * Math.cos((i * Math.PI) / 9),
        1.864 + r * Math.sin((i * Math.PI) / 9),
        z,
      ]
      kit.facet(
        j % 2 ? graphite : soot,
        lip(j, 0.425, -6.82),
        lip(j + 0.71, 0.423, -6.757),
        lip(j + 2.17, 0.059, -6.833),
        lip(j + 1.57, 0.059, -6.874),
      )
      for (const r of [0.263, 0.38]) kit.pipe(ash, lip(j, r, -6.91), lip(j + 1, r, -6.91), 0.013, 4)
      // Overlapping converging petals pivot on a ribbed actuator ring.
      // Each pair of facets holds a shallow crease down the centre.
      const flap = (i: number, u: number, edge: boolean): Vec =>
        lip(j + i, (edge ? 0.659 : 0.677) - 0.086 * u, -6.849 - u * (edge ? 0.636 : 0.673))
      for (const i of [0.048, 0.952]) {
        kit.facet(
          j % 2 ? 0x565554 : 0x494848,
          flap(i, 0, true),
          flap(0.5, 0, false),
          flap(0.5, 1, false),
          flap(i, 1, true),
        )
        kit.facet(
          0x928571,
          flap(i, 1, true),
          flap(0.5, 1, false),
          lip(j + 0.5, 0.55, -7.5),
          lip(j + i, 0.55, -7.48),
        )
      }
      kit.pipe(0x787571, lip(j, 0.668, -6.718), lip(j, 0.655, -6.953), 0.026, 5)
      kit.pipe(0x2b3033, lip(j, 0.646, -6.878), lip(j, 0.576, -7.45), 0.012, 4)
    }
    // Tailplane, twin canted fins and low-visibility squadron stripes.
    wing(
      y,
      lowViz,
      [
        [1.457, 2.06, -4.23, -6.77, 0.163],
        [1.84, 2.05, -4.52, -7.168, 0.113],
        [4.3, 1.934, -6.48, -7.939, 0.059],
      ],
      side,
    )
    wing(
      y,
      skin,
      [
        [1.258, 2.435, -2.9, -6.65, 0.186],
        [1.85, 4.45, -4.84, -6.76, 0.133],
        [2.116, 5.39, -5.72, -6.8, 0.085],
      ],
      side,
      magnesium,
      Math.atan2(5.39 - 2.435, 2.116 - 1.258),
    )
    const fin = (h: number, z: number, offset: number): Vec => [
      (1.249 + 0.291 * (h - 2.374) + offset) * side,
      h,
      z,
    ]
    y.pipe(soot, fin(2.52, -6.65, 0), fin(5.33, -6.77, 0), 0.031)
    // A short formation light and three rectangular service vents.
    y.slab(0xcbbd82, 0.722 * side, 2.432, 3.8, 0.035, 0.056, 0.824)
    for (let j = 0; j < 3; j++) y.slab(soot, 1.51 * side, 2.457, -0.57 - j * 0.36, 0.455, 0.021, 0.195)
    y.pipe(ash, [2.63 * side, 1.976, -2.51], [2.63 * side, 1.96, -4.714], 0.14, 8)
  }
  undercarriage(kit)
  const detail = kit.indexCount
  // At range the one-metre exhaust is a few pixels across. Keep the
  // same lip and dark aperture, with no internal actuator or turbine.
  // Both index ranges share one upload, vertex layout and material.
  for (const side of angles) {
    kit.turn(
      0.842 * side,
      1.864,
      [
        [0.646, -6.41, ash],
        [0.648, -6.91, 0x565554],
        [0.581, -7.5, 0x494848],
        [0.53, -7.481, 0x928571],
        [0.4, -6.9, graphite],
        [0, -6.873, black],
      ],
      14,
    )
    kit.pipe(soot, [1.1 * side, 1.67, -1.73], [1.67 * side, 0.37, -1.9], 0.11)
    kit.pipe(rubber, [1.52 * side, 0.4, -1.9], [1.82 * side, 0.4, -1.9], 0.4, 8)
  }
  kit.pipe(soot, [0, 1.63, 4.09], [0, 0.291, 4.45], 0.105)
  kit.pipe(rubber, [-0.245, 0.31, 4.45], [0.245, 0.31, 4.45], 0.31, 8)
  const gear = kit.geometry()
  gear.setDrawRange(0, detail)
  return { hull: y.geometry(), screen: glass.geometry(), gear, detail }
}
export function squadron(ship: T.Group) {
  const { hull, screen, gear, detail } = fighter()
  const coatings = [
    shipSteel(true),
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.87, roughness: 0.114, side: T.DoubleSide }),
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.51, roughness: 0.46, side: T.DoubleSide }),
  ]
  // Recessed flame holders receive very little of the sky probe.
  // Apply cavity attenuation to specular as well as diffuse light.
  coatings[2].onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 bay;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nbay=position;')
    shader.fragmentShader =
      'varying vec3 bay;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float radius=length(vec2(abs(bay.x)-.842,bay.y-1.864));
      float radial=1.-smoothstep(.496,.559,radius);
      float depth=smoothstep(-7.5,-6.83,bay.z);
      float inset=step(bay.z,-6.39)*radial;
      outgoingLight*=1.-inset*(.34+.522*depth);
      outgoingLight*=.39+.61*smoothstep(.15,1.91,bay.y);
      #include <opaque_fragment>
    `,
      )
  }
  const group = new T.Group()
  ship.add(group)
  const holder = new T.Object3D()
  for (const [i, geometry] of [hull, screen, gear].entries()) {
    const formation = new T.InstancedMesh(geometry, coatings[i], moorings.length)
    moorings.forEach(([x, z, angle], j) => {
      holder.position.set(x, 0, z)
      holder.rotation.y = angle
      holder.updateMatrix()
      formation.setMatrixAt(j, holder.matrix)
      formation.setColorAt(j, new T.Color().setScalar(0.78 + 0.102 * (j % 4)))
    })
    group.add(formation)
  }
  return Object.assign(group, {
    setRange(distance: number) {
      if (distance > 125) gear.setDrawRange(detail, gear.index!.count - detail)
      else gear.setDrawRange(0, detail)
    },
  })
}
