import { environment } from '../sim/campaign'
import * as T from 'three'
import { sequence } from '../sim/campaign'
import type { Flight } from '../sim/flight'
import { speed } from '../sim/navigation'

// An advected field in world space. Project the start and end of the
// exposure from the same relative velocity. In a slip, for example,
// streaks diverge from the flight path, even when the pilot looks across it.
export function rain(scene: T.Scene) {
  const count = 2820
  const random = sequence(2379)
  const seeds = new Float32Array(4 * count)
  for (let i = 0; i < seeds.length; i++) seeds[i] = random()
  const g = new T.InstancedBufferGeometry()
  g.setIndex([0, 1, 2, 2, 1, 3])
  g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3))
  g.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  const uniforms = {
    offset: { value: new T.Vector3() },
    velocity: { value: new T.Vector3() },
    tint: { value: new T.Color() },
    exposure: { value: new T.Vector4() },
    ice: { value: new T.Vector3() },
  }
  const sunlight = new T.Color(0xffc591)
  const drops = new T.Mesh(
    g,
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      uniforms,
      vertexShader: `
      attribute vec4 seed;
      uniform vec3 offset,velocity,ice;
      uniform vec4 exposure;
      varying vec3 film;
      void main(){
        float t=exposure.x, box=exposure.y;
        float mass=seed.w*seed.w;
        vec3 wind=vec3(-3.2-mass,-5.6-mass*4.,.8+seed.z*.24);
        vec3 rate=wind-velocity;
        vec3 center=box*(fract(seed.xyz+(wind*t-offset)/box)-.5);
        vec3 edge=abs(center)*(2./box);
        float weight=1.-smoothstep(.75,1.,max(edge.x,max(edge.y,edge.z)));
        vec3 anchor=(viewMatrix*vec4(center,1.)).xyz;
        vec3 motion=mat3(viewMatrix)*rate;
        float shutter=exposure.z*(.38+seed.w*.77);
        // Above the anvil, a tumbling crystal catches the sun for only
        // part of the exposure. Its identity stays fixed across seeks.
        float glint=fract(dot(seed.xy,vec2(12.3,18.91)));
        shutter*=mix(1.,ice.y+.24*glint,ice.x);
        vec3 pos=anchor+motion*shutter*(position.y-.5);
        vec2 tangent=motion.z*anchor.xy-motion.xy*anchor.z;
        vec2 axis=vec2(-tangent.y,tangent.x)/max(.0001,length(tangent));
        float near=smoothstep(.38,1.12,-pos.z);
        float width=(.0013+.0019*mass)/projectionMatrix[1][1];
        vec2 screen=anchor.xy/max(1.,-anchor.z);
        float rim=smoothstep(.02,.75,dot(screen,screen));
        float reflected=(.38+1.13*glint*glint)*ice.z*(1.+.94*rim);
        width*=mix(1.,.85,ice.x);
        weight*=mix(1.,reflected,ice.x);
        pos.xy+=axis*position.x*width*max(1.,-pos.z);
        film=vec3(position.xy,exposure.w*weight*near*(.37+mass*1.13));
        gl_Position=projectionMatrix*vec4(pos,1.);
      }`,
      fragmentShader: `
      varying vec3 film;
      uniform vec3 tint;
      void main(){
        float radial=1.-smoothstep(0.,1.,abs(film.x));
        float envelope=smoothstep(0.,.31,film.y)*(1.-smoothstep(.51,1.,film.y));
        gl_FragColor=vec4(tint,film.z*radial*envelope);
      }`,
    }),
  )
  drops.frustumCulled = false
  scene.add(drops)
  return (s: Flight, time: number, menu: boolean, density: number) => {
    drops.visible = density > 0
    if (!drops.visible) return 0
    const moving = !menu && s.status === 'fall'
    const v = moving ? speed(s) : 0
    const box = menu ? 10 : 19
    const opacity = menu ? 0.048 : 0.077 + Math.min(0.108, v / 1950)
    const shutter = menu ? 0.021 : 0.0045 + 0.013 * Math.exp(-v / 33)
    uniforms.exposure.value.set(time, box, shutter, opacity)
    // Use one storm boundary for the streaks, outer canopy and visor.
    // A hover in clear air should leave almost no motion on the glass.
    const ice = menu ? 0 : T.MathUtils.smoothstep(s.h, 2600, 3380)
    const rush = T.MathUtils.smoothstep(v, 60, 330)
    const reflection = (1.17 - 0.23 * rush) * (0.2 + 0.8 * T.MathUtils.smoothstep(v, 10, 80))
    uniforms.ice.value.set(ice, 0.28 + 0.41 * rush, reflection)
    const frost = environment(s.run) === 1 ? T.MathUtils.smoothstep(s.h, 3200, 8100) : 0
    uniforms.tint.value.set(0xc3eaff).lerp(sunlight, frost)
    const flow = s.airflow
    uniforms.offset.value.set(
      menu ? 0 : (s.x - flow.x) % box,
      menu ? 0 : s.h % box,
      menu ? 0 : (flow.z - s.z) % box,
    )
    const falling = !s.mission
    const vx = s.vx - (falling ? flow.vx : 0)
    const vz = s.vz - (falling ? flow.vz : 0)
    uniforms.velocity.value.set(moving ? vx : 0, moving ? -s.v : 0, moving ? -vz : 0)
    const budget = menu ? 2480 : s.mission?.phase === 'combat' ? 1780 : count
    g.instanceCount = Math.round(budget * density)
    return 1 - ice
  }
}
