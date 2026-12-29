import * as T from 'three'
import { writePrefix } from './batches'

// Place local light sources behind the volumetric smoke and sharp streaks
// over it. Each layer owns one contiguous buffer per attribute.
function layer(root: T.Object3D, material: T.ShaderMaterial, capacity: number, mode: 'lines' | 'lights') {
  const geometry = new T.InstancedBufferGeometry()
  const quad = new T.PlaneGeometry(1, 1)
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.attributes.position)
  geometry.setAttribute('uv', quad.attributes.uv)
  function stream(name: string) {
    const data = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    data.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name, data)
    return data
  }
  const origin = stream('originSize')
  const end = mode === 'lines' ? stream('endSize') : undefined
  if (!end) geometry.setAttribute('endSize', origin)
  const radiance = stream('radiance')
  const mesh = new T.Mesh(geometry, material)
  mesh.name = mode === 'lines' ? 'Tracers' : 'Light sources'
  mesh.frustumCulled = false
  mesh.renderOrder = mode === 'lines' ? 3 : 0
  root.add(mesh)
  let count = 0
  const color = new T.Color()

  return {
    add(
      p: T.Vector3,
      radius: number,
      c: number,
      intensity: number,
      kind: number,
      tip?: T.Vector3,
      width = radius,
    ) {
      if (count === capacity || intensity <= 0) return
      if (tip && end) end.setXYZW(count, tip.x, tip.y, tip.z, width)
      color.set(c).multiplyScalar(intensity)
      radiance.setXYZW(count, color.r, color.g, color.b, kind)
      origin.setXYZW(count++, p.x, p.y, p.z, radius)
    },
    flush() {
      mesh.visible = count > 0
      geometry.instanceCount = count
      writePrefix(origin, count)
      if (end) writePrefix(end, count)
      writePrefix(radiance, count)
      count = 0
    },
  }
}

// The GPU projects both ends in metres, correcting the intensity of
// features smaller than a pixel without discarding distant fire.
export function rays(root: T.Object3D) {
  const clock = { value: 0 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { clock },
    vertexShader: `
      attribute vec4 originSize, endSize, radiance;
      varying vec4 tint;
      varying vec2 v;
      void main() {
        v=uv;
        tint=radiance;
        vec4 a=modelViewMatrix*vec4(originSize.xyz,1.);
        if(tint.w>2.5) {
          vec3 axis=normalize(mat3(modelViewMatrix)*endSize.xyz);
          vec3 right=normalize(cross(axis,abs(axis.y)>.99?vec3(1.,0.,0.):vec3(0.,1.,0.)));
          vec3 up=cross(right,axis)*sign(-axis.z);
          a.xyz+=(right*position.x+up*position.y)*originSize.w;
        } else if(tint.w==2.) {
          a.xy+=position.xy*originSize.w;
        } else {
          vec3 along=mat3(modelViewMatrix)*(endSize.xyz-originSize.xyz);
          vec2 dir=along.xy*a.z-a.xy*along.z;
          vec2 side=vec2(-dir.y,dir.x)/max(.00001,length(dir));
          a.xyz+=along*uv.y;
          float radius=mix(originSize.w,endSize.w,uv.y);
          float width=max(radius,abs(a.z)*.00077);
          tint.rgb*=min(1.,2.7*radius/max(.00001,width));
          a.xy+=side*width*position.x*5.;
        }
        gl_Position=projectionMatrix*a;
      }`,
    fragmentShader: `
      varying vec4 tint;
      varying vec2 v;
      uniform float clock;
      void main() {
        if(tint.w>2.5) {
          vec2 p=2.*v-1.;
          float phi=atan(p.y,p.x);
          float t=tint.w-3.;
          float noise=sin(5.*phi+3.3*t)*cos(7.*phi-5.4*t)+.4*sin(17.*phi+7.*t);
          float edge=length(p)-.66-(.019+.048*t)*noise;
          float bias=sin(phi+1.7)+.4*cos(phi*6.-3.*t);
          float charge=exp2(-pow(abs(edge)/(.043+.14*t),2.));
          float air=exp2(-pow(abs(edge+.095)/(.09+.06*t),2.));
          gl_FragColor=vec4(tint.rgb,(charge+.23*air)*max(0.,.45+.58*bias+.27*noise));
          return;
        }
        if(tint.w>1.5) {
          // Long scattering tail, without a hard sprite boundary.
          vec2 p=2.*v-1.;
          float d=dot(p,p);
          float rim=max(0.,1.-d);
          gl_FragColor=vec4(tint.rgb,rim*rim/(1.+24.*d));
          return;
        }
        float hot=exp(-pow(abs(v.x-.5)*6.7,2.));
        float corona=exp(-pow(abs(v.x-.5)*3.8,2.));
        float taper=smoothstep(0.,.18,min(v.y,1.-v.y));
        float cell=1.+.13*sin(v.y*127.-clock*47.+v.x*8.);
        float coverage=.45+.55*taper;
        if(tint.w>.5) {
          coverage=(1.-smoothstep(.28,1.,v.y))*(.48+.52*smoothstep(0.,.043,v.y));
          cell=1.+.12*sin(v.y*25.-clock*47.+v.x*3.);
        }
        gl_FragColor=vec4(tint.rgb*(2.5*hot+.48*corona)*cell,coverage);
      }`,
  })
  // The fourth radiance component selects a continuous streak (0),
  // taper (1), compact source (2), or a pressure front (3 + phase).
  const streaks = layer(root, material, 3072, 'lines')
  const sources = layer(root, material, 1536, 'lights')
  return {
    line(a: T.Vector3, b: T.Vector3, r: number, c: number, intensity = 1, endRadius = r, taper = false) {
      streaks.add(a, r, c, intensity, +taper, b, endRadius)
    },
    expansion(p: T.Vector3, direction: T.Vector3, age: number) {
      const t = age / 0.073
      if (t < 1) streaks.add(p, 0.21 + 0.53 * t, 0xb6eaff, 0.52 * (1 - t) ** 1.84, 3 + t, direction)
    },
    glow(p: T.Vector3, size: number, c: number, opacity = 1) {
      sources.add(p, size, c, opacity, 2)
    },
    flush(time: number) {
      clock.value = time
      streaks.flush()
      sources.flush()
    },
  }
}
