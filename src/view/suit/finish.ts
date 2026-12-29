import { maskSurface, suitMarks } from '../stencil'
import * as T from 'three'
import { patina } from './patina'
import aperture from '../shaders/aperture.glsl?raw'
import combiner from '../shaders/combiner.glsl?raw'
import windings from '../shaders/windings.glsl?raw'

export enum Finish {
  Paint,
  Edge,
  Shade,
  Trim,
  Ink,
  Rubber,
  Graphite,
  Steel,
  Silver,
  Exhaust,
  Glass,
  Optic,
  White,
  Amber,
  Red,
  Carbon,
  Primer,
  Brass,
  Rescue,
  Webbing,
  Canvas,
  Channel,
  Ion,
  Filament,
  Winding,
  Projector,
  Throat,
  Injector,
  Reflector,
  Shutter,
  Steering,
}
export const finishes = ['Signal red', 'Vermilion', 'Carmine & brass', 'Ruby lacquer', 'Black cherry']
const colors = [
  [0xc60912, 0xe11d1a, 0x720811, 0xffc468, 0xf3eee4],
  [0xe62a14, 0xff4d1e, 0x8c1016, 0xffdca1, 0xf7e3c5],
  [0x88101b, 0xb62519, 0x4b0d15, 0xe4b05d, 0xd5b77a],
  [0xb0022c, 0xf61b35, 0x5e001b, 0xf5a846, 0xf6e3c5],
  [0x6e0015, 0xc71522, 0x2e070e, 0xffc556, 0xe9cb92],
]
// Albedo, roughness, metalness, clearcoat, luminance. The materials share a
// shader and a vertex format, including the embedded navigation lights.
const surfaces = [
  [0, 0.256, 0.758, 0.997, 0],
  [0, 0.258, 0.71, 0.91, 0],
  [0, 0.302, 0.73, 0.81, 0],
  [0, 0.243, 0.928, 0.18, 0],
  [0, 0.46, 0.2, 0.15, 0],
  [0x10161a, 0.74, 0.06, 0, 0],
  [0x34393d, 0.47, 0.8, 0.12, 0],
  [0x757e85, 0.321, 0.91, 0.18, 0],
  [0xd7d4c8, 0.25, 0.96, 0.28, 0],
  [0x524638, 0.48, 0.91, 0, 0],
  [0x11191d, 0.115, 0.91, 1, 0],
  [0x4fdfff, 0.15, 0.18, 0.8, 2.9],
  [0x233149, 0.25, 0.44, 0.72, 0],
  [0xff8526, 0.24, 0.3, 0.6, 3],
  [0xff2914, 0.28, 0.28, 0.54, 2.2],
  [0x22272c, 0.57, 0.38, 0.07, 0],
  [0xdbcdb2, 0.45, 0.4, 0.13, 0],
  [0xcd9042, 0.337, 0.947, 0.23, 0],
  [0xd95a1c, 0.72, 0.04, 0, 0],
  [0x515141, 0.83, 0.07, 0, 0],
  [0xe5ded1, 0.66, 0.09, 0.04, 0],
  [0x081821, 0.234, 0.53, 0.25, 0],
  [0x071c29, 0.198, 0.32, 0.45, 0],
  [0x395361, 0.247, 0.64, 0.32, 0],
  [0x0b1624, 0.15, 0.3, 0.38, 0],
  [0x7fd4ff, 0.115, 0.32, 0.93, 1],
  [0x435b70, 0.13, 0.67, 0.83, 0],
  [0x18527f, 0.19, 0.52, 0.62, 0],
  [0x0b1928, 0.139, 0.92, 0, 0],
  [0x051016, 0.113, 0.9, 0.91, 0],
  [0x233149, 0.25, 0.44, 0.72, 0],
]

// Vector stencils are printed directly onto the curved panels, with the same
// lighting, occlusion and surface abrasion as the underlying enamel.
function stencils() {
  if (typeof document === 'undefined') return new T.Texture()
  const ctx = maskSurface(512, 1024)
  suitMarks(ctx)
  const tex = new T.CanvasTexture(ctx.canvas)
  tex.flipY = false
  tex.anisotropy = 4
  return tex
}
const varyings = `
centroid varying vec4 vCoating;
centroid varying vec3 vPlate;
centroid varying vec3 vPart;
centroid varying vec3 vAxis;
varying vec3 brushAxis;
`
let sharedMaps: (ReturnType<typeof patina> & { ink: T.Texture }) | undefined
export function coatings() {
  const canopy = { sky: { value: null as T.Texture | null }, blend: { value: 0 }, wet: { value: 0 } }
  const ladder = new T.Vector4(0, 0, 0, -1)
  const trim = new T.Vector2()
  const jetFeed = new T.Vector4(0, 0, 0, 0)
  const current = new T.Vector4()
  const arcLight = new T.Vector3()
  const flood = new T.Vector4(0, 0, 0, 0)
  const material = new T.MeshPhysicalMaterial({
    anisotropy: 0.354,
    clearcoat: 1,
    clearcoatRoughness: 0.19,
    side: T.DoubleSide,
  })
  const albedo = surfaces.map((row) => new T.Color(row[0]))
  const spec = surfaces.map(([, r, m, c, e]) => new T.Vector4(r, m, c, e))
  const { grain, relief, ink } = (sharedMaps ??= { ...patina(), ink: stencils() })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      canopyMap: canopy.sky,
      ladder: { value: ladder },
      skyWeight: canopy.blend,
      rainWet: canopy.wet,
      pigment: { value: albedo },
      recoveryLight: { value: flood },
      arcLight: { value: arcLight },
      current: { value: current },
      jetFeed: { value: jetFeed },
      trim: { value: trim },
      finish: { value: spec },
      wearMap: { value: grain },
      dropSlope: { value: relief },
      serialMap: { value: ink },
    })
    shader.vertexShader =
      'attribute vec4 coating;\nuniform vec4 jetFeed;\n' +
      varyings +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        vCoating=coating*vec4(1.,.01,.01,1.);
        vPlate=vec3(uv,0.);
        // A fixed origin per sheet follows the arm across the separate
        // shoulder carriage and the sealed draw, even under rotation.
        vPart=position+max(-1.-coating.w,0.)*vec3(.114,.069,.152);
        vAxis=normal;
        brushAxis=modelViewMatrix[1].xyz;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
        if(coating.x==${Finish.White}. || coating.x==${Finish.Steering}.){
          // Both halves of a sole use the same mirrored geometry.
          // Both steering ports are cut directly in forearm space.
          float heat=coating.x==${Finish.White}. ?
            (determinant(mat3(modelMatrix))>0.?jetFeed.x:jetFeed.y):
            (position.x>0.?jetFeed.z:jetFeed.w);
          float arc=uv.x*6.2831853;
          vPlate=vec3(vec2(cos(arc),sin(arc))*(1.-2.*uv.y),heat);
        }
        if(coating.x==${Finish.Glass}.){
          // Trace the outside view through the acrylic to the inner
          // combiner. Use elevation from the pilot's eye so the horizon
          // stays level through head rolls.
          vec3 ray=normalize((vec4(mvPosition.xyz,0.)*modelViewMatrix).xyz);
          vec3 q=position+.011*refract(ray,normalize(normal),.658);
          vec3 sight=mat3(modelMatrix)*(q-vec3(0.,.022,.058));
          vPlate=vec3(104.*atan(q.x*1.28,q.z),1000.*(q.y-.022),92.*normalize(sight).y);
        }`,
        )
    shader.fragmentShader =
      varyings +
      `
      uniform sampler2D canopyMap;
      uniform float skyWeight,rainWet;
      uniform vec4 recoveryLight,current,ladder;
      uniform vec3 arcLight;
      uniform vec2 trim;
      uniform vec3 pigment[${surfaces.length}];
      uniform vec4 finish[${surfaces.length}];
      uniform sampler2D wearMap, serialMap,dropSlope;
    ` +
      aperture +
      windings +
      combiner +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      int slot = int(vCoating.x+.5);
      if(!gl_FrontFacing) slot=${Finish.Graphite};
      vec4 f = finish[slot];
      vec3 base = pigment[slot];
      vec3 plane = pow(abs(vAxis),vec3(6.));
      plane /= max(.0001, dot(plane,vec3(1.)));
      vec3 st = vPart*3.8;
      vec4 samplePatina = texture2D(wearMap,st.zy)*plane.x +
                   texture2D(wearMap,st.xz)*plane.y +
                   texture2D(wearMap,st.xy)*plane.z;
      vec3 grain=samplePatina.rgb;
      // Clear dye over metal flakes. A longer two-way path through
      // the enamel absorbs more light near the edge of a rounded panel.
      if(slot<=${Finish.Shade} && base.r>base.b*1.4){
        float c=abs(dot(normalize(vNormal),normalize(vViewPosition)));
        float lengthening=inversesqrt(.561+.439*c*c)-1.;
        base*=exp2(-vec3(2.64,4.13,3.96)*lengthening);
        base*=1.+(grain.r-.5)*.24;
      }
      if(slot==${Finish.Trim}||slot==${Finish.Brass}||slot==${Finish.Silver}||slot==${Finish.Steel}){
        // Brush follows the part, through every articulation.
        vec3 brushed=st*.324;
        float polish=texture2D(wearMap,brushed.zy).g*plane.x+
          texture2D(wearMap,brushed.xz).g*plane.y+
          texture2D(wearMap,brushed.xy).g*plane.z;
        grain.g+=.424*(polish-.5);
        base*=1.+.081*(polish-.5);
      }
      float raw = texture2D(wearMap,st.xy*.18+st.zz*.1).r;
      float wear = (grain.b*.175+clamp(vCoating.z,0.,1.)*smoothstep(.34,.84,raw)*.363);
      if (slot==${Finish.Glass} || slot==${Finish.Reflector}) wear *= .035;
      if (slot==${Finish.Carbon}) {
        float weave=cos((vPart.x+vPart.z+vPart.y)*2200.)*cos((vPart.x+vPart.z-vPart.y)*2200.);
        base *= 1.+.25*weave*exp(-length(fwidth(vPart))*430.);
        wear *= .17;
      }
      if (slot==${Finish.Webbing} || slot==${Finish.Rescue}) {
        // Raised warp yarns run along the tape. Fade threads below the
        // sampling limit so the weave disappears before it can shimmer.
        vec2 warp=vec2(vPlate.x*17.,vPart.y*320.);
        float visibility=1.-smoothstep(.21,.48,max(fwidth(warp.x),fwidth(warp.y)));
        vec2 thread=cos(warp*6.2831853);
        base *= 1.+(.16*thread.x+.21*thread.x*thread.y)*visibility;
        wear *= .05;
      }
      if(vCoating.w>-.5) {
        float ink = texture2D(serialMap,vec2(vPlate.x,(vCoating.w+1.-vPlate.y)*.125)).a;
        if(ink<.44) discard;
      }
      diffuseColor.rgb = mix(base,vec3(.45,.39,.31),wear) * (1.+.085*(grain.r-.5));
      totalEmissiveRadiance = base*f.w;
      if(slot==${Finish.Throat}||slot==${Finish.Injector}){
        // The two apertures are machined on opposite sides of wrist zero.
        float pulse=vPart.x<0.?trim.x:trim.y;
        totalEmissiveRadiance+=base*pulse*(slot==${Finish.Throat}?136.:97.);
      }
      if(slot==${Finish.White}||slot==${Finish.Steering}){
        totalEmissiveRadiance=nozzleLight(vPlate,diffuseColor.rgb);
      }
      if(slot==${Finish.Shutter}){
        // Reflect the inner edge of the discharge in the cap's bevel.
        float d=length(vPart.xy-vec2(0.,.133));
        totalEmissiveRadiance=vec3(.007,.359,.622)*current.x*current.y*smoothstep(.0083,.0154,d);
      }
      if(slot==${Finish.Projector}){
        // The feed arrives at the hinge and runs through the guide as
        // the gasket compresses. The central fibre scatters white.
        float u=vPlate.x;
        float live=smoothstep(.815,1.,u*.81+f.w);
        float core=1.-smoothstep(.04,.5,abs(vPlate.y-.54));
        vec3 light=mix(base*5.,vec3(2.56)+base*26.,core*core);
        float strike=4.*f.w*(1.-f.w);
        totalEmissiveRadiance=live*(light+strike*base*15.)*mix(.49,.98,u);
      }
      if(slot==${Finish.Channel}||slot==${Finish.Ion}||slot==${Finish.Filament}||slot==${Finish.Winding}||slot==${Finish.Reflector}){
        // Two independent fields strike from the center out. The dark
        // ceramic and the copper anode remain visible before contact.
        float x=abs(vPart.x), h=vPart.y-.133;
        float distance=.147+clamp((h+.055)*6.3,0.,.7);
        float on=smoothstep(distance-.122,distance+.121,current.x);
        float strike=1.+2.*(1.-smoothstep(.04,.29,abs(current.x-distance)))*(1.-smoothstep(.93,1.,current.x));
        float y=vPlate.y;
        vec2 q=vec2(x*21.,h*31.);
        float striation=sin(q.x*49.+sin(13.*q.y+current.z*7.)*1.75-current.z*16.);
        float split=1.-smoothstep(.31,.495,abs(y-.5));
        float rows=1.-smoothstep(.22,.61,fwidth(q.x*6.));
        float ion=1.+rows*(.449*striation+.16*(grain.g-.5));
        vec3 plasma=vec3(.013,.622,2.25);
        if(slot==${Finish.Ion}) plasma=mix(vec3(.008,.496,1.32),vec3(.028,1.51,2.43),split)*ion;
        if(slot==${Finish.Filament})plasma=vec3(1.24,4.24,5.38)*ion;
        if(slot==${Finish.Winding}) plasma*=commutatorLight(x,h,y,current.w);
        if(slot==${Finish.Reflector}) plasma=guideSpill(x,h);
        totalEmissiveRadiance=plasma*on*strike*current.y;
      }
    `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `
      float metalnessFactor = mix(f.y,.9,wear);
      roughnessFactor = clamp(f.x+(.105*(grain.g-.5)+.055*(grain.r-.5)+wear*.18)*(1.-.8*float(slot==${Finish.Glass})),.065,.92);
    `,
        )
        .replace(
          '#include <clearcoat_normal_fragment_maps>',
          `
      #include <clearcoat_normal_fragment_maps>
      // Reconstruct slope in view space. The RGB texture basis is
      // attached to the local panel, even during clamshell separation.
      vec3 dU=dFdx(-vViewPosition),dV=dFdy(-vViewPosition);
      float wetness=rainWet*f.z*(1.-smoothstep(.00139,.00343,max(length(dU),length(dV))));
      float drop=samplePatina.a*wetness;
      vec3 dx=dFdx(st),dy=dFdy(st);
      vec2 slope=vec2(0.);
      if(wetness>.001){
        vec2 a=textureGrad(dropSlope,st.zy,dx.zy,dy.zy).rg-128./255.;
        vec2 b=textureGrad(dropSlope,st.xz,dx.xz,dy.xz).rg-128./255.;
        vec2 c=textureGrad(dropSlope,st.xy,dx.xy,dy.xy).rg-128./255.;
        vec3 grad=vec3(0.,a.y,a.x)*plane.x+vec3(b.x,0.,b.y)*plane.y+vec3(c,0.)*plane.z;
        slope=vec2(dot(dx,grad),dot(dy,grad))*512.;
      }
      vec3 S=cross(dV,normal),Tng=cross(normal,dU);
      float jac=dot(dU,S);
      vec3 perturb=(S*slope.x+Tng*slope.y)*(.00108*wetness*sign(jac)/max(.000000008,abs(jac)));
      clearcoatNormal=normalize(clearcoatNormal-perturb);
      float spread=min(.338,.79*length(perturb));
      diffuseColor.rgb*=1.-.35*drop;
      `,
        )
        .replace(
          '#include <lights_physical_fragment>',
          `
      #include <lights_physical_fragment>
      // The rolling direction is constant across a bent sheet, including
      // across a moving seam. The slope distribution is broadest across
      // the brush stroke. Roll off before the pole where that axis vanishes.
      float satin = slot==${Finish.Trim}?.264:
         slot==${Finish.Brass}?.31:slot==${Finish.Silver}?.305:slot==${Finish.Steel}?.254:0.;
      vec3 axis=normalize(brushAxis);
      vec3 along=cross(axis,normal);
      float reach=dot(along,along);
      if(reach<.00001)along=cross(normal,abs(normal.z)>.91?vec3(1.,0.,0.):vec3(0.,0.,1.));
      material.anisotropy=satin*smoothstep(.001,.11,reach)*(1.-wear);
      material.anisotropyB=normalize(along);
      material.anisotropyT=cross(normal,material.anisotropyB);
      material.alphaT=mix(pow2(material.roughness),1.,pow2(material.anisotropy));
      material.clearcoat *= f.z*(1.-wear);
      // Preserve Three's normal-footprint filter after applying the
      // lacquer finish. Subpixel bevels otherwise flash at a distance.
      material.clearcoatRoughness = min(1.,.105 + .216*roughnessFactor + geometryRoughness+spread);
    `,
        )
        .replace(
          '#include <lights_fragment_end>',
          `
      // A finite source follows the sternum. Spread its specular lobe
      // over the angular size of the ring. Fade out within arm's reach.
      if(current.x>0.){
        vec3 L=(viewMatrix*vec4(arcLight,1.)).xyz-geometryPosition;
        float range2=dot(L,L);
        if(range2<.165){
          float spread=1.-smoothstep(.017,.165,range2);
          float radius=.027*inversesqrt(.000729+range2);
          float tint=.0316*spread*current.x*current.y/(range2+.000729);
          directLight.direction=normalize(L);
          directLight.color=vec3(.029,.669,1.)*tint;
          directLight.visible=true;
          PhysicalMaterial ring=material;
          ring.roughness=max(material.roughness,sqrt(radius)*.8);
          ring.clearcoatRoughness=max(material.clearcoatRoughness,sqrt(radius)*.67);
          ring.alphaT=max(ring.alphaT,pow2(ring.roughness));
          RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,ring,reflectedLight);
        }
      }
      if(recoveryLight.w>0.){
        vec3 toHead = (viewMatrix*vec4(recoveryLight.xyz,1.)).xyz-geometryPosition;
        directLight.direction = normalize(toHead);
        directLight.color = vec3(.77,.909,1.)*recoveryLight.w/max(dot(toHead,toHead),12.);
        directLight.visible = true;
        RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      }
      #include <lights_fragment_end>
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      if((slot==${Finish.Glass}||slot==${Finish.Trim}||slot<=${Finish.Shade}) && skyWeight>0.) {
        vec3 ray=inverseTransformDirection(reflect(-geometryViewDir,clearcoatNormal),viewMatrix);
        float longitude=dot(ray.xz,ray.xz)>.0000001?atan(ray.z,ray.x)/6.28318531+.5:.5;
        float angle=asin(clamp(ray.y,-1.,1.))*.63661977;
        float v=(sqrt(.1764+2.32*abs(angle))-.42)/1.16;
        vec2 coord=vec2(longitude,.5+.5*sign(angle)*v);
        vec3 sky=textureLod(canopyMap,coord,.43+3.5*roughnessFactor+geometryRoughness*5.+spread*8.).rgb;
        float rim=pow(clamp(1.-abs(dot(geometryViewDir,normal)),0.,1.),4.);
        vec3 coated=sky*mix(vec3(.41,.383,.36),vec3(.84),rim);
        if(slot==${Finish.Glass})outgoingLight=mix(outgoingLight,outgoingLight*.816+coated,skyWeight);
        else outgoingLight+=skyWeight*sky*(slot==${Finish.Trim}?base*.286+.107*rim:vec3(f.z*(.022+.146*rim)));
      }
      if(slot==${Finish.Glass} && ladder.w>=0.){
        // Drops that scatter the reflected sky also soften the image
        // from the far surface. Never add light to the crew's visors.
        float feed=finish[${Finish.Projector}].w;
        vec3 light=combinerLight(vPlate.xy,vPlate.z,feed,abs(dot(geometryViewDir,normal)));
        outgoingLight+=light*(1.-.83*drop)*(1.-1.43*spread);
      }
      // A subpixel chamfer can otherwise extrapolate a negative cavity
      // weight at an MSAA sample and pollute the bloom pyramid.
      outgoingLight = clamp(outgoingLight*clamp(vCoating.y,.32,1.),0.,32.);
      #include <opaque_fragment>
    `,
        )
  }
  // The projector has its own feed. Folding the shield must not dim
  // the pilot's navigation lights, palms or landing jets.
  let brightness = 1
  function project(power: number) {
    brightness = power
    albedo[Finish.Projector].copy(albedo[Finish.Optic]).multiplyScalar(0.04 + 0.13 * power)
    spec[Finish.Projector].w = power
  }
  // Drive the injector ring separately from the incandescent throat.
  // The cold optical window remains reflective even with the safeties on.
  function palms(ready: boolean, charge: number, power: number) {
    const hot = ready ? current.x : 0
    spec[Finish.Throat].w = hot * (10 + 39 * charge) + 136 * power
    spec[Finish.Injector].w = hot * (8.1 + 24 * charge) + 97 * power
  }
  let mark = 0
  function set(next: number) {
    if (next === mark) return
    mark = next
    colors[mark - 1].forEach((color, i) => albedo[i].set(color))
    for (let i = 0; i < 3; i++) {
      spec[i].x = surfaces[i][1] + [0, 0.024, -0.045, -0.046, -0.018][mark - 1]
      spec[i].y = mark === 5 ? 0.866 : surfaces[i][2]
      spec[i].z = mark === 2 ? 0.79 : surfaces[i][3]
    }
    project(brightness)
  }
  set(1)
  return { material, set, palms, project, flood, arcLight, canopy, current, ladder, jetFeed, trim }
}
