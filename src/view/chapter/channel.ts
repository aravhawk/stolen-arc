import * as T from 'three'
import { channel, wallZ } from '../../sim/chapter'
import { STEP, type Flight } from '../../sim/flight'
import { amber, bar, batch, black, box, group, iron, ivory, sides, smooth, v3, white } from './hardware'

// Cross-sections of one low bank of cloud. Its bottom edge descends
// through the channel, with a break in the storm at the last wall.
function lowCloud(world: T.Group, grain: T.Texture) {
  const time = { value: 0 }
  const layers = Array.from({ length: 7 }, (_, i) => {
    const z = channel.endOfShip + 368 + i * 277
    const material = new T.ShaderMaterial({
      uniforms: {
        grain: { value: grain },
        time,
        offset: { value: i * 1.77 },
        fade: { value: 1 },
        floorHeight: { value: 202 - 36 * i },
        sun: { value: smooth(i, 3, 6) },
      },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
        varying vec2 metres;
        void main() {
          metres=(uv-.5)*vec2(1920.,760.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 metres;
        uniform sampler2D grain;
        uniform float time,offset,fade,floorHeight,sun;
        float field(vec2 p) {
          float a=.54; float v=0.;
          for(int i=0;i<5;i++) {
            vec2 st=floor(p)+smoothstep(0.,1.,fract(p));
            v+=a*texture2D(grain,(st+.5)/256.).r;
            a*=.54; p=mat2(1.68,1.06,-1.06,1.68)*p;
          }
          return v;
        }
        void main(){
          vec2 p=(metres+vec2(-time*7.7,offset*78.))*.009;
          float haze=field(p);
          float y=metres.y+176.;
          float density=smoothstep(-67.,75.,y-floorHeight+(haze-.52)*202.);
          float w=metres.x+83.-y*.43;
          float rim=exp(-.000056*w*w);
          float shafts=sun*rim*rim*(.37+.84*texture2D(grain,vec2(w*.00024,.7)).r);
          vec3 grey=mix(vec3(.027,.061,.089),vec3(.32,.414,.51),haze*haze*2.);
          vec3 color=mix(grey,vec3(1.12,.98,.77)*(.65+haze),sun*.47);
          color+=vec3(2.,1.5,.92)*shafts;
          float alpha=(density*.48+.09*haze+.31*shafts)*(1.-smoothstep(259.,380.,abs(metres.y)));
          alpha*=1.-smoothstep(580.,960.,abs(metres.x));
          gl_FragColor=vec4(color,clamp(alpha*fade,0.,.92));
        }`,
    })
    const mesh = new T.Mesh(new T.PlaneGeometry(1920, 760), material)
    mesh.position.set(0, 176, -z)
    world.add(mesh)
    return mesh
  })
  return (s: Flight) => {
    time.value = s.ticks * STEP
    for (const l of layers) {
      const distance = Math.abs(s.z + l.position.z)
      l.visible = distance < 1800
      if (l.visible)
        l.material.uniforms.fade.value = smooth(distance, 4, 99) * (1 - smooth(distance, 1390, 1800))
    }
  }
}

export function seaDoors(world: T.Group, grain: T.Texture) {
  const exit = group(world, 0, channel.height - 2, -110)
  const lift = group(exit)
  box(lift, iron, 0, -1, -38, 38, 1.6, 118)
  for (const d of sides) {
    box(lift, black, d * 18, 5, -13, 2, 16, 52)
    box(lift, iron, d * 13.5, 0.66, -17, 1, 1, 51)
    for (let j = 0; j < 10; j++) {
      box(lift, iron, d * 16.1, 4, -j * 4, 1, 14, 0.58)
      box(lift, -white, d * 15.5, 3.6, -j * 4, 0.21, 5.3, 0.36)
    }
    for (let j = 0; j < 23; j++) box(lift, -amber, d * 9, 0.12, 4 - j * 4.1, 0.19, 0.19, 1.95)
    box(lift, ivory, d * 3.4, -0.12, -43, 0.16, 0.27, 84)
    bar(lift, black, v3(d * 16, 11, -40), v3(d * 11.3, 13, -40), 1.24)
  }
  box(lift, iron, 0, 13, -12, 36, 2, 57)
  for (let j = 0; j < 14; j++) box(lift, -white, 0, 11.82, -j * 3, 9, 0.09, 0.22)
  batch(lift)
  const leaves = sides.map((d) => {
    const shutter = group(exit)
    box(shutter, iron, 0, 6, 0, 16, 14, 1)
    for (let i = 0; i < 11; i++) box(shutter, black, 0, i * 1.21, 0.61, 16, 0.16, 0.42)
    for (let i = 0; i < 6; i++)
      box(shutter, ivory, d * -7.23, 1 + i * 2, 0.96, 1.22, 0.72, 0.28).rotation.z = d * 0.36
    box(shutter, -amber, d * -7.84, 6, 1.18, 0.14, 13, 0.26)
    batch(shutter)
    return shutter
  })
  const low = lowCloud(world, grain)
  return (s: Flight, reduced: boolean) => {
    exit.visible = !s.chapter!.choice && s.z < channel.endOfShip + 600
    if (exit.visible) {
      const t = (s.ticks - s.chapter!.launched!) * STEP
      const spread = reduced ? 1 : smooth(t, 0, 0.95)
      for (let j = 0; j < 2; j++) leaves[j].position.set(sides[j] * (10 + 15 * spread), 0, -41)
    }
    low(s)
  }
}

export function waterWake(v: T.Vector4, s?: Flight) {
  if (
    !s?.chapter?.launched ||
    s.chapter.returned ||
    s.h > 149 ||
    s.z < channel.endOfShip - 60 ||
    s.z > wallZ + 220
  )
    return v.set(0, 0, 0, 0)
  const speed = Math.hypot(s.vx, s.vz)
  const weight = smooth(speed, 27, 120) * (1 - smooth(s.h, 58, 148))
  return v.set(s.vx / (speed || 1), -s.vz / (speed || 1), weight, smooth(s.z, wallZ - 570, wallZ - 100))
}
