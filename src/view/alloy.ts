import * as T from 'three'
import { sequence } from '../sim/campaign'
import avionics from './shaders/avionics.glsl?raw'
import paint from './shaders/paint.glsl?raw'

// Both maps share the same grain. Long grooves catch light across the short
// axis while intermittent scratches break up the clearcoat reflection.
let alloy: T.MeshPhysicalMaterial | undefined
export const ruptureAge = { value: 0 }
export function brushedAlloy() {
  if (alloy) return alloy
  const size = 256,
    rng = sequence(666)
  // Upload typed arrays directly. Canvas staging forces two full CPU
  // copies and a pair of canvas-to-texture transfers on the first frame.
  const normal = new Uint8Array(size * size * 4),
    rough = new Uint8Array(normal.length)
  for (let y = 0; y < size; y++) {
    const line = rng() - 0.5
    let cut = 0
    for (let x = 0; x < size; x++) {
      const i = 4 * (size * y + x)
      // Split one random word into scratch, grain and normal components.
      const bits = (rng() * 4294967296) >>> 0
      if (bits >>> 24 < 7) cut = rng() - 0.5
      const grain = line * 0.53 + cut * 0.76 + (((bits >>> 16) & 255) / 255 - 0.5) * 0.39
      normal[i] = 125 + ((bits >>> 8) & 7)
      normal[i + 1] = 128.5 + grain * 42
      normal[i + 2] = 252
      rough[i + 1] = Math.min(255, 196.5 + grain * 88)
      normal[i + 3] = rough[i + 3] = 255
    }
  }
  function map(data: Uint8Array<ArrayBuffer>) {
    const tex = new T.DataTexture(data, size, size)
    tex.magFilter = T.LinearFilter
    tex.minFilter = T.LinearMipmapLinearFilter
    tex.generateMipmaps = tex.needsUpdate = true
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = 4
    return tex
  }
  alloy = new T.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.51,
    roughness: 0.71,
    clearcoat: 0.17,
    clearcoatRoughness: 0.32,
    side: T.DoubleSide,
    normalMap: map(normal),
    roughnessMap: map(rough),
  })
  alloy.customProgramCacheKey = () => 'airframe'
  alloy.onBeforeCompile = (shader) => {
    shader.uniforms.ruptureAge = ruptureAge
    shader.vertexShader =
      'attribute vec2 state; varying vec2 exposure; varying vec3 hullPoint,plateNormal,eyeInHull;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        hullPoint=position;
        plateNormal=normal;
        exposure=state;
        // The view transform is rigid with uniform scale. Its transpose
        // carries the camera vector back into the moving bridge.
        eyeInHull=vec3(0.,0.,1.);
        if (state.x<-.5)
          eyeInHull=-(modelViewMatrix*vec4(position,1.)).xyz*mat3(modelViewMatrix);`,
      )
    shader.fragmentShader =
      paint +
      avionics +
      '\nvarying vec3 eyeInHull; varying vec2 exposure; uniform float ruptureAge;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec3 n=abs(plateNormal);
        vec2 sheet = n.y>.65?hullPoint.xz:(n.z>n.x?hullPoint.xy:hullPoint.zy);
        float pane=step(exposure.x,-.5);
        float wash=scuff(sheet*vec2(.73,.52));
        float streak=scuff(sheet*vec2(1.53,12.)+wash*1.67);
        float chip=scuff(sheet*vec2(32.,51.));
        vec2 panel=sheet*vec2(.309,.52)+.18;
        float edge=(1.-pane)*max(seam(panel.x,.008),seam(panel.y,.009));
        float rivet=(1.-pane)*seam(panel.y+.032,.018)*seam(panel.x*13.,.092);
        float rupture=max(0.,-exposure.y);
        float heat=rupture*smoothstep(.015,.31,ruptureAge+rupture*.11-.11);
        float breach=max(0.,exposure.y)+heat*(1.-smoothstep(.36,2.52,ruptureAge));
        float scale=clamp(.47*streak+.71*wash+.45*chip-.26,0.,1.);
        float scorch=max(0.,exposure.y)*smoothstep(.16,.89,scale+.041*hullPoint.z);
        scorch+=heat*smoothstep(.03,.91,scale+.26*wash);
        diffuseColor.rgb*=.64+.23*wash+.17*streak+.16*chip;
        diffuseColor.rgb*=1.-.52*edge-.4*rivet;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.057,.029,.021)*(.26+.94*scale),scorch);
        diffuseColor.rgb+=vec3(.13,.12,.1)*smoothstep(.91,1.,scale)*(.09+.46*edge);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.007,.017,.032),pane);
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.18*(wash-.55)+.21*(streak-.51)+.24*scorch+.1*edge,.18,.98);
        roughnessFactor=mix(roughnessFactor,.139+.026*wash,pane);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           if(pane>.5)normal=normalize(mix(normal,nonPerturbedNormal,.977));`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        float fog=1.-exp(-length(vViewPosition)*.00084);
        vec3 bounce=diffuseColor.rgb*vec3(.11,.15,.21);
        outgoingLight=(outgoingLight+bounce)*abs(exposure.x)*mix(1.,.33,scorch);
        float footprint=.47*(length(dFdx(hullPoint))+length(dFdy(hullPoint)));
        if(pane>.5){
          float incidence=abs(dot(normal,normalize(vViewPosition)));
          float fall=smoothstep(3.1,6.7,hullPoint.y);
          // The laminated panes return a cold sky tint at oblique angles.
          outgoingLight+=vec3(.028,.054,.092)*(.2+fall)*(.15+pow(1.-incidence,2.));
          outgoingLight+=vec3(.032,.012,.004)*pow(1.-fall,4.)*incidence;
          float bus=1.-step(.001,rupture)*smoothstep(.02,.094,ruptureAge);
          outgoingLight+=bridgeBay(hullPoint,normalize(eyeInHull),footprint)*bus*(.61+.85*incidence);
        }
        float crack=abs(scuff(sheet*vec2(3.46,5.14))-.5);
        float hot=pow(smoothstep(.57,.94,scale),2.)*(1.-smoothstep(.04,.23,crack))*smoothstep(-3.,4.,hullPoint.z+wash*3.);
        float fissure=max(smoothstep(.16,.77,edge),smoothstep(.71,.91,streak));
        hot*=.19+.79*fissure;
        outgoingLight+=vec3(2.72,.216,.006)*hot*breach;
        outgoingLight=mix(outgoingLight,vec3(.135,.181,.221),fog*.68);
        #include <opaque_fragment>
      `,
        )
  }
  return alloy
}

// Box projection after baking each panel, before merging the joint.
export function projectMetal(
  geo: T.BufferGeometry,
  zone = 'exterior',
  bands: readonly [number, number, number][] = [],
) {
  const p = geo.attributes.position,
    n = geo.attributes.normal
  const scale = zone === 'core' ? 0.531 : 0.2
  const uv = new Float32Array(p.count * 2)
  const state = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)),
      y = Math.abs(n.getY(i)),
      z = Math.abs(n.getZ(i))
    uv[i * 2] = (x > z ? p.getZ(i) : p.getX(i)) * scale
    uv[i * 2 + 1] = (y > Math.max(x, z) ? p.getZ(i) : p.getY(i)) * scale
    let sky = 1
    if (zone === 'rotor') sky = 0.22 + 0.22 * T.MathUtils.smoothstep(p.getZ(i), 3.45, 6.01)
    if (zone === 'turbine' || zone === 'wreck') {
      const r = Math.hypot(p.getX(i), p.getY(i))
      sky = 0.26 + 0.74 * T.MathUtils.smoothstep(r, 3.94, 5.49)
      if (zone === 'turbine')
        sky = Math.max(
          sky,
          T.MathUtils.smoothstep(p.getZ(i), 6.21, 8.12),
          0.91 * T.MathUtils.smoothstep(-p.getZ(i), 11.2, 13.56),
        )
    }
    state[i * 2] = sky
    state[i * 2 + 1] = +(zone === 'wreck')
  }
  for (const [begin, end, gain] of bands) for (let i = begin; i < end; i++) state[i * 2] = gain
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geo.setAttribute('state', new T.BufferAttribute(state, 2))
}
