import * as T from 'three'
import { lights, Yard, type Vec } from './yard'
import { reflectOnDeck } from './reflection'

const black = 0x0a1014,
  dark = 0x182127,
  iron = 0x29343c,
  steel = 0x53636b
const screen = 0xaaccde,
  safety = 0xb66326

// The aft passage is wider than the inspection station. Keep the structure
// and the lamps separate so only the light sources bloom through the lens.
export function serviceBay(parent: T.Group) {
  const bay = new T.Group()
  const panels = new Yard(),
    lamps = new Yard()
  const truss = (z: number, w: number, h: number, depth: number) => {
    for (const side of [-1, 1]) {
      const x = side * w
      panels.slab(iron, x, h * 0.5, z, 0.419, h, depth, 0.054)
      panels.slab(steel, x, h * 0.5, z + depth * 0.491, 0.57, h, 0.099, 0.021)
      panels.slab(dark, x, h * 0.5, z + depth * 0.535, 0.392, h, 0.084, 0.026)
      panels.slab(iron, x, h * 0.5, z + depth * 0.578, 0.309, h, 0.081)
      const at = (d: number, y: number, b: number): Vec => [x - side * d, y, z + b]
      for (const s of [-1, 1]) {
        const offset = s * depth * 0.486
        panels.facet(
          steel,
          at(0.155, h - 1.013, offset),
          at(1.135, h - 0.142, offset),
          at(0.16, h - 0.14, offset),
        )
        panels.facet(
          iron,
          at(0.272, h - 0.781, offset + s * 0.011),
          at(0.93, h - 0.201, offset + s * 0.011),
          at(0.272, h - 0.201, offset + s * 0.011),
        )
      }
      panels.slab(black, x, 0.14, z, 0.698, 0.28, depth + 0.37, 0.093)
      panels.slab(iron, x, 0.286, z, 0.636, 0.097, depth + 0.28, 0.074)
      for (let i = 0; i < 3; i++)
        panels.slab(safety, x, 0.512 + 0.234 * i, z + depth * 0.578 + 0.047, 0.308, 0.116, 0.014)
    }
    panels.slab(dark, 0, h - 0.11, z, w * 2, 0.437, depth)
    for (const y of [h - 0.312, h + 0.105]) panels.slab(steel, 0, y, z, w * 2 + 0.512, 0.082, depth + 0.092)
  }
  // Sill, side rails and a pair of loading doors left partly open.
  truss(0, 2.15, 3.29, 1.13)
  for (const s of [-1, 1]) {
    const x = (n: number) => s * n
    const wall = (color: number, w: number, h: number, z: number, width: number, height: number, d: number) =>
      panels.slab(color, x(w), h, z, width, height, d)
    wall(dark, 5.76, 2.73, -0.304, 7.14, 5.46, 0.386)
    for (let i = 0; i < 7; i++) {
      wall(i % 2 ? iron : dark, 3.18, 0.306 + 0.57 * i, -0.067, 1.69, 0.548, 0.142)
      wall(black, 3.19, 0.338 + 0.57 * i, 0.021, 1.39, 0.367, 0.052)
    }
    wall(iron, 3.844, 1.876, 0.093, 0.113, 3.752, 0.141)
    for (const [w, r] of [
      [2.63, 0.056],
      [2.79, 0.049],
      [3.386, 0.076],
      [3.537, 0.049],
    ]) {
      panels.pipe(steel, [x(w), 0.083, 0.214], [x(w), 3.82, 0.214], r, 7)
      for (const y of [0.411, 1.426, 2.643, 3.162]) wall(dark, w, y, 0.215, r * 2.6, 0.087, r * 2.65)
    }
    for (const y of [1.23, 2.765]) {
      wall(iron, 3.063, y, 0.317, 1.073, 0.373, 0.331)
      wall(black, 3.063, y, 0.486, 1, 0.298, 0.044)
      for (let i = 0; i < 6; i++) wall(steel, 3.063, y - 0.124 + 0.049 * i, 0.519, 0.971, 0.019, 0.042)
    }
    wall(black, 1.956, 1.67, 0.48, 0.105, 3.34, 0.243)
    wall(steel, 1.902, 1.663, 0.419, 0.043, 3.311, 0.207)
    wall(iron, 1.59, 1.51, 0.118, 0.61, 3.02, 0.341)
    wall(black, 1.363, 1.51, 0.327, 0.156, 3.02, 0.119)
    for (let i = 0; i < 3; i++) {
      wall(dark, 1.635, 0.505 + i, 0.308, 0.341, 0.812, 0.084)
      wall(steel, 1.388, 0.5 + i, 0.381, 0.053, 0.9, 0.035)
    }
    // A recessed pair of amber lamps marks each sliding door.
    wall(black, 1.45, 0.386, 0.418, 0.316, 0.562, 0.128)
    wall(iron, 1.45, 0.375, 0.479, 0.239, 0.457, 0.045)
    wall(dark, 1.45, 0.375, 0.502, 0.216, 0.365, 0.048)
    for (const y of [0.292, 0.458]) {
      lamps.slab(0xdf7824, x(1.45), y, 0.53, 0.13, 0.081, 0.029, 0.008)
      wall(steel, 1.45, y + 0.057, 0.54, 0.184, 0.027, 0.076)
      wall(dark, 1.45, y, 0.55, 0.019, 0.097, 0.016)
    }
    // Hazard stripes wrap around the lower edge of each door leaf.
    for (let i = 0; i < 4; i++) {
      const y = 0.162 + 0.176 * i
      const stripe = (w: number, h: number): Vec => [x(w), y + h, 0.358]
      panels.facet(safety, stripe(1.619, 0), stripe(1.81, 0.157), stripe(1.81, 0.24), stripe(1.619, 0.083))
    }
    // Guard cages protect the service lamps from the sliding door.
    for (let i = 0; i < 2; i++) {
      const y = 1.738 + 0.459 * i
      wall(black, 2.145, y, 0.766, 0.146, 0.445, 0.16)
      lamps.slab(0x697f89, x(2.145), y, 0.853, 0.053, 0.32, 0.039)
      for (const v of [-0.14, 0.14]) wall(dark, 2.145, y + v, 0.882, 0.127, 0.027, 0.038)
    }
    wall(iron, 4.64, 1.876, 0.015, 0.179, 3.752, 0.276)
    wall(black, 4.64, 1.752, 0.183, 0.236, 0.49, 0.237)
    lamps.slab(0xb87937, x(4.64), 1.75, 0.308, 0.083, 0.38, 0.04)
    for (const v of [1.585, 1.753, 1.914]) wall(iron, 4.64, v, 0.341, 0.19, 0.031, 0.046)
    wall(dark, 2.563, 0.419, 0.376, 0.31, 0.838, 0.691)
    // A loop of hydraulic hose hangs from the winch above the frame.
    for (let j = 0; j < 2; j++) {
      const loop = (u: number): Vec => [
        x(2.64 + u * 1.297),
        3.616 - 0.105 * u - (0.866 + j * 0.116) * Math.sin(Math.PI * u),
        0.585 - 0.206 * u,
      ]
      for (let k = 0; k < 10; k++) panels.pipe(black, loop(k / 10), loop((k + 1) / 10), 0.026)
    }
  }
  const opening = -11.8
  for (let i = 0; i < 3; i++) {
    const z = -2.136 - 3.32 * i
    truss(z, 2.533, 3.853, 0.57)
    for (const s of [-1, 1]) {
      panels.slab(iron, s * 1.183, 3.361, z, 1.661, 0.196, 0.946, 0.032)
      panels.slab(black, s * 1.183, 3.251, z, 1.584, 0.036, 0.837)
      for (const u of [-1, 1]) {
        lamps.slab(i === 1 ? 0xf0ac61 : screen, s * 1.183, 3.221, z + u * 0.148, 1.397, 0.046, 0.176)
        panels.slab(iron, s * 1.183, 3.21, z + u * 0.367, 1.453, 0.102, 0.091)
      }
      for (const v of [-0.497, 0.003, 0.515]) panels.slab(iron, s * 1.183 + v, 3.173, z, 0.039, 0.077, 0.708)
      panels.slab(steel, s * 0.267, 3.358, z, 0.092, 0.237, 3.32)
      panels.slab(dark, s * 0.267, 3.234, z, 0.142, 0.073, 3.32)
      for (const u of [0, 0.082, 0.16])
        panels.pipe(
          u ? iron : steel,
          [s * (0.053 + u), 3.278, z + 1.66],
          [s * (0.053 + u), 3.278, z - 1.66],
          0.029,
        )
      panels.pipe(dark, [s * 1.846, 0, z], [s * 1.846, 1.029, z], 0.044)
      for (const y of [0.553, 1.002]) panels.pipe(steel, [s * 1.846, y, z], [s * 1.846, y, z - 3.32], 0.035)
      panels.slab(dark, s * 2.824, 2.35, z, 0.3, 4.7, 3.383)
      panels.slab(dark, s * 2.21, 0.18, z, 0.554, 0.36, 3.306)
      lamps.slab(0x946232, s * 1.932, 0.284, z + 0.12, 0.039, 0.038, 0.205)
    }
  }
  panels.slab(black, 0, 4.373, -6.2, 19, 0.89, 20)
  for (const s of [-1, 1]) {
    panels.slab(dark, s * 5.72, 2.29, opening, 6.48, 4.58, 0.21)
    panels.slab(steel, s * 2.453, 1.94, opening, 0.069, 3.88, 0.32)
    panels.slab(iron, s * 1.966, 1.357, opening, 0.237, 2.714, 0.263)
    panels.pipe(iron, [s * 1.936, 2.09, opening], [s * 0.986, 3.031, opening], 0.103)
  }
  panels.slab(black, 0, 3.636, opening, 5.27, 1.39, 0.23)
  for (const y of [0.22, 0.53, 0.847]) panels.pipe(dark, [-2.533, y, opening], [2.533, y, opening], 0.038)
  for (const x of [-1.1, 0.194, 1.488]) panels.pipe(iron, [x, 0, opening], [x, 0.865, opening], 0.03)
  // Overhead transfer rail and travelling block, silhouetted against the
  // daylight from the lift. A cable loop runs back to the fixed end.
  panels.slab(dark, 0, 2.83, -9.026, 5.07, 0.253, 0.228)
  for (const y of [2.71, 2.94]) panels.slab(iron, 0, y, -9.026, 5.1, 0.056, 0.401)
  panels.slab(iron, 0.75, 2.641, -9.026, 0.76, 0.274, 0.367, 0.065)
  panels.slab(black, 0.75, 2.473, -9.026, 0.38, 0.197, 0.245, 0.081)
  for (const s of [-1, 1]) {
    const x = 0.758 + 0.085 * s
    panels.pipe(dark, [x, 2.422, -9.026], [0.758 + s * 0.041, 1.885, -9.026], 0.021, 5)
    lamps.slab(0xec491c, s * 1.812, 1.099, -2.117, 0.089, 0.118, 0.123, 0.023)
    const line = (t: number): Vec => [
      0.982 + t * 1.47,
      2.602 + 0.05 * t - (0.54 + s * 0.089) * Math.sin(t * Math.PI),
      -8.94 + 0.14 * s,
    ]
    for (let k = 0; k < 9; k++) panels.pipe(black, line(k / 9), line((k + 1) / 9), 0.027)
  }
  panels.slab(iron, 0.758, 1.838, -9.026, 0.148, 0.217, 0.136, 0.031)
  const hook = (f: number): Vec => {
    const angle = f * Math.PI * 1.729
    return [0.758 + Math.sin(angle) * (0.074 - 0.018 * f), 1.622 + 0.105 * Math.cos(angle), -9.026]
  }
  for (let j = 0; j < 11; j++) panels.pipe(iron, hook(j / 11), hook((j + 1) / 11), 0.023)
  panels.slab(safety, 0.758, 1.824, -9.025, 0.161, 0.076, 0.147, 0.031)
  const steelwork = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.656,
    metalness: 0.72,
    side: T.DoubleSide,
  })
  steelwork.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 bulkhead;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nbulkhead=position;')
    // Add local spill from the caged lamps and daylight through the
    // opening without a point light per fitting in every ship shader.
    shader.fragmentShader =
      'varying vec3 bulkhead;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float x=abs(bulkhead.x),y=bulkhead.y,z=bulkhead.z;
      float fall=exp(-abs(x-2.14)*2.36)*smoothstep(.64,1.19,y);
      float ground=smoothstep(.0,.86,y);
      float level=smoothstep(.0,2.3,y);
      float depth=smoothstep(-.8,8.,-z);
      float frame=exp(-abs(x-2.13)*1.92-abs(z-.69)*1.43);
      float under=exp(-abs(y-3.16)*3.05-abs(x-1.64)*1.35);
      float unit=mod(3.796+z,3.32)-1.66;
      float spill=exp(-abs(z+5.456)*1.28-abs(y-3.13)*1.28);
      float wall=exp(-abs(x-4.64)*2.11-abs(y-1.75)*2.06);
      float gate=exp(-abs(y-.377)*5.924-abs(x-1.45)*4.32-abs(z-.51)*3.14);
      float low=exp(-abs(y-.27)*3.6-abs(x-1.99)*2.63-abs(unit)*1.21);
      float cool=frame*exp(-abs(y-1.87)*1.212);
      outgoingLight*=vec3(.13,.16,.195)*(.29+.24*ground+.61*level+.61*fall);
      outgoingLight*=.66+.47*ground;
      outgoingLight+=vec3(.0026,.0049,.009)*(.21+level);
      outgoingLight+=vec3(.127,.23,.345)*(cool+under*depth*.27)*(.13+diffuseColor.rgb*1.75);
      outgoingLight+=vec3(.841,.289,.064)*(1.1*wall+1.82*spill+low+1.96*gate)*(.11+diffuseColor.rgb*1.051);
      float mist=exp(.135*min(0.,${opening}-z));
      float angle=exp(-max(0.,x-2.19)*1.66);
      float backlit=1.-.87*smoothstep(6.,10.,-z);
      outgoingLight+=vec3(.022,.051,.087)*mist*angle*backlit;
      #include <opaque_fragment>
    `,
      )
  }
  panels.flush(bay, steelwork)
  const fixtures = lamps.flush(bay, lights(0xffffff, 1.72))
  bay.position.set(3.849, 0, -7.866)
  bay.rotation.y = -0.473
  bay.scale.y = 1.21
  reflectOnDeck(bay)
  parent.add(bay)
  // The weather behind the lift doors can leave the frame while examining
  // a panel. Project the whole rectangular opening, including both jambs.
  const aperture = new T.Box3(
    new T.Vector3(-2.6, 0, opening - 0.25),
    new T.Vector3(2.6, 3.08, opening + 0.25),
  )
  const viewport = new T.Box3(new T.Vector3(-1, -1, -1), new T.Vector3(1, 1, 1))
  const clip = new T.Box3(),
    projection = new T.Matrix4()
  bay.updateMatrix()
  return {
    fixtures,
    toSill: new T.Matrix4().makeTranslation(0, 0, -opening).multiply(bay.matrix.clone().invert()),
    exterior(camera: T.PerspectiveCamera) {
      bay.updateWorldMatrix(true, false)
      projection
        .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(bay.matrixWorld)
      return clip.copy(aperture).applyMatrix4(projection).intersectsBox(viewport)
    },
  }
}
