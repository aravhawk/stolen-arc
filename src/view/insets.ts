import { writePrefix } from './batches'
import * as T from 'three'
import { ringLamps, stripLamps } from './signals'
import { circle, outline, Yard } from './yard'

// A flush runway inset, long axis X. Six millimetres of protective
// relief are enough to occlude the lens at a grazing angle. The optical
// insert sits in the opening at deck height.
export function insetCasting() {
  const yard = new Yard()
  const profile = [
    [0.685, 0.268, 0.044, -0.003],
    [0.679, 0.262, 0.043, 0.001, 0x151819],
    [0.657, 0.246, 0.037, 0.003, 0x252b2d],
    [0.639, 0.228, 0.031, 0.0052, 0x99988b],
    [0.564, 0.196, 0.027, 0.0052, 0x615f57],
    [0.552, 0.183, 0.018, 0.0058, 0xbbb8a7],
    [0.54, 0.172, 0.017, 0.0025, 0x364143],
    [0.511, 0.144, 0.014, 0.0004, 0x161c1d],
    [0.508, 0.141, 0.014, -0.004, 0x42403a],
  ]
  for (let i = 1; i < profile.length; i++) {
    const [w, d, c, h] = profile[i - 1],
      [W, D, C, H, color] = profile[i]
    yard.section(color, h, H, outline(0, 0, w, d, c), outline(0, 0, W, D, C), false)
  }
  for (const end of [-1, 1])
    for (const side of [-1, 1]) {
      const x = end * 0.297,
        z = side * 0.058
      const bore = circle(x, z, 0.014, 8)
      yard.section(0x1e2225, 0.0046, 0.0058, bore, circle(x, z, 0.012, 8), false)
      yard.section(0x99968c, 0.0057, 0.0066, circle(x, z, 0.011, 6), circle(x, z, 0.0088, 6))
      yard.section(0x222427, 0.00655, 0.00676, circle(x, z, 0.0049, 6), circle(x, z, 0.0046, 6))
    }
  for (const x of [-0.172, -0.086, 0, 0.086, 0.172]) {
    yard.section(
      0x26292b,
      -0.0008,
      0.0016,
      outline(x, 0, 0.012, 0.174, 0),
      outline(x, 0, 0.009, 0.174, 0),
      false,
    )
    yard.section(0x646c6c, 0.0016, 0.00238, outline(x, 0, 0.009, 0.174, 0), outline(x, 0, 0.006, 0.174, 0))
  }
  return yard.geometry()
}

function brushed(grain: T.DataTexture, zone: { value: T.Vector2 }) {
  const surface = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    metalness: 0.79,
    roughness: 0.294,
    vertexColors: true,
  })
  surface.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { aggregate: { value: grain }, zone })
    shader.vertexShader =
      'varying vec4 fitting; varying vec3 crossDeck,alongDeck;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     #include <begin_vertex>
     crossDeck=modelViewMatrix[0].xyz;
     alongDeck=mat3(modelViewMatrix)*normalize(instanceMatrix[2].xyz);
     fitting=vec4(position.xz,(instanceMatrix*vec4(position,1.)).xz);
   `,
      )
    shader.fragmentShader =
      'varying vec4 fitting; varying vec3 crossDeck,alongDeck; uniform sampler2D aggregate; uniform vec2 zone;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec4 cut=texture2D(aggregate,fitting.zw*1.76);
      vec4 burnish=texture2D(aggregate,fitting.xy*vec2(.618,4.18)+fitting.zw*.158);
      float deposit=.72*cut.r+.28*burnish.r;
      diffuseColor.rgb*=.36+1.09*deposit+.61*cut.a-.17*burnish.a;
      float glazing=(1.-smoothstep(.083,.113,abs(fitting.y)))*step(abs(fitting.x),.276);
      vec3 lamp=abs(fitting.z)>13.?vec3(1.,.39,.093):mix(vec3(1.,.245,.029),vec3(.293,.79,.592),zone.y);
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.395-.229*deposit+.31*cut.a+.24*burnish.a,.13,.81);
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      normal=normalize(normal+(crossDeck*(cut.g-.5)+alongDeck*(burnish.b-.5))*.236);
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      outgoingLight+=lamp*(glazing*(.018+.064*deposit)*(.1+.9*(1.-abs(dot(normal,geometryViewDir)))));
      #include <opaque_fragment>
    `,
        )
  }
  return surface
}
export function insets(parent: T.Group, grain: T.DataTexture, zone: { value: T.Vector2 }, runway = true) {
  const frames = new T.InstancedMesh(
    insetCasting(),
    brushed(grain, zone),
    ringLamps.length + (runway ? stripLamps.length : 0),
  )
  frames.frustumCulled = false
  const pose = new T.Matrix4(),
    scale = new T.Vector3()
  const eye = new T.Vector3()
  frames.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(frames)
  let count = 0
  function place(x: number, z: number, c: number, s: number, round: boolean) {
    const distance = (x - eye.x) ** 2 + (z - eye.z) ** 2 + eye.y ** 2
    if (distance > 28 * 28) return
    // Retract beneath the plate as a screw head approaches one pixel.
    const y = -0.013 * T.MathUtils.smoothstep(distance, 14 * 14, 28 * 28)
    pose.set(s, 0, c, x, 0, 1, 0, y, -c, 0, s, z, 0, 0, 0, 1)
    if (!round) pose.scale(scale.set(0.548, 0.82, 0.704))
    frames.setMatrixAt(count++, pose)
  }
  return (view: T.Vector3) => {
    const radius = Math.fround(zone.value.x - 0.047)
    eye.copy(view)
    count = 0
    if (eye.y <= 28 && eye.y > 0) {
      for (const { c, s } of ringLamps) place(c * radius, s * radius, c, s, true)
      if (runway) for (const { x, z } of stripLamps) place(x, z, 1, 0, false)
    }
    frames.count = count
    frames.visible = count > 0
    writePrefix(frames.instanceMatrix, count)
  }
}
