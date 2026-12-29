import * as T from 'three'
import airwing from './shaders/airwing.glsl?raw'
import { finAtlas } from './stencil'
import paint from './shaders/paint.glsl?raw'

export { Yard, outline, circle, type Plan, type Vec } from '../geometry/yard'

export function shipSteel(aircraft = false) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: aircraft ? 0.185 : 0.48,
    roughness: aircraft ? 0.661 : 0.62,
    side: T.DoubleSide,
  })
  material.customProgramCacheKey = () => (aircraft ? 'aircraft' : 'hull')
  let numbers: T.Texture | undefined
  material.onBeforeCompile = (shader) => {
    if (aircraft) shader.uniforms.finNumbers = { value: (numbers ??= finAtlas()) }
    shader.vertexShader =
      (aircraft ? 'varying float airframe;\n' : '') +
      'varying vec3 hullPoint,plateNormal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nhullPoint=position;plateNormal=normal;' +
          (aircraft ? 'airframe=float(gl_InstanceID);' : ''),
      )
    shader.fragmentShader =
      paint +
      (aircraft ? airwing : '') +
      '\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec3 axis=abs(normalize(plateNormal));
      vec2 plan=axis.y>.65?hullPoint.xz:vec2(axis.x>axis.z?hullPoint.z:hullPoint.x,hullPoint.y);
      float grime=scuff(plan*vec2(.83,.29));
      float drip=scuff(plan*vec2(11.1,.65)+grime*1.624);
      float blemish=scuff(plan*vec2(37.,51.));
      ${
        aircraft
          ? `
        float weld, occlusion;
        airwing(diffuseColor.rgb,axis,plan,grime,drip,blemish,weld,occlusion);
      `
          : `
        float weld=max(seam(plan.x/3.4+.7,.0048),seam(plan.y/2.09+.2,.0054));
        float drain=pow(1.-drip,3.)*smoothstep(.26,.68,grime);
        diffuseColor.rgb*=vec3(1.-.23*drain,1.-.51*drain,1.-.85*drain);
        diffuseColor.rgb*=(.51+.27*grime+.16*drip+.086*blemish)*(1.-.28*weld)*mix(.26,1.,smoothstep(-16.,2.,hullPoint.y));
        diffuseColor.rgb*=.86+.14*axis.y;
      `
      }
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor=clamp(roughnessFactor+.28*(grime-.65)+.14*(drip-.5)+.2*weld,.16,1.);
        `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      ${aircraft ? 'outgoingLight*=.87*occlusion;' : ''}
      float fog=1.-exp(-length(vViewPosition)*.00091);
      outgoingLight=mix(outgoingLight,vec3(.081,.121,.165),fog*.68);
      #include <opaque_fragment>
    `,
        )
  }
  return material
}
export function lights(color = 0xffffff, intensity = 2) {
  return new T.MeshBasicMaterial({
    vertexColors: true,
    color: new T.Color(color).multiplyScalar(intensity),
    side: T.DoubleSide,
  })
}
