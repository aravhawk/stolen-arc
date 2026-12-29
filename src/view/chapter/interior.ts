import * as T from 'three'
import { group, v3 } from './hardware'

// Interior sets share the film pass and the same image-based lighting
// probe as the exterior. Their local origin is the eye, in metres.
export function room() {
  const scene = new T.Scene()
  const light = new T.DirectionalLight(0xe9f5ff, 2.4)
  light.position.set(-4, 5, 2)
  const edge = new T.DirectionalLight(0xffb55e, 2.6)
  edge.position.set(3, 1, -3)
  scene.add(new T.HemisphereLight(0xbddefa, 0x3b424c, 1.16), light, edge)
  scene.background = new T.Color(0x0c1b26)
  scene.environmentIntensity = 0.64
  return scene
}
export function anchor(set: T.Scene, root: T.Group, source: T.Scene, camera: T.PerspectiveCamera) {
  set.environment = source.environment
  // The view is fixed while working at the bench. The player can rotate
  // the sight in the same physical space when the target doors open.
  const aspect = camera.aspect
  const portrait = 1 - T.MathUtils.smoothstep(aspect, 0.5, 1.2)
  root.position.copy(v3(1 - 0.62 * portrait, 0.56 + 0.23 * portrait, 4.65 + 0.58 * portrait))
  return portrait
}

export function stormWindow(parent: T.Group) {
  const sky = group(parent)
  const clock = { value: 0 }
  const flash = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { clock, flash },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform float clock, flash;
      float hash(vec2 p) {
        vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
        a+=dot(a,a.yzx+19.19);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 p) {
        vec2 i=floor(p), u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
          mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
      }
      float f(vec2 p) {
        float a=.5, w=0.;
        for(int j=0;j<6;j++) {
          w += a*noise(p);
          p = mat2(1.63,1.21,-1.21,1.63)*p+1.7;
          a*=.51;
        }
        return w;
      }
      void main() {
        vec3 d = normalize(ray);
        float h = d.y+.04;
        vec2 uv=d.xz/(.08+abs(h));
        vec3 sun=normalize(vec3(-.24,.086,-1.));
        float glare=max(0.,dot(d,sun));
        float c=f(uv*1.7+vec2(0.,clock*.13));
        vec3 horizon=mix(vec3(.42,.58,.70),vec3(2.,1.26,.72),pow(glare,17.));
        vec3 air=mix(vec3(.012,.037,.07),vec3(.27,.36,.47),smoothstep(.27,.72,c));
        air*=.5+1.8*pow(glare,3.);
        air+=pow(glare,420.)*vec3(5.,3.4,2.1);
        vec3 sea=vec3(.015,.043,.061)*(.8+1.3*c)+
          vec3(1.3,.78,.36)*pow(glare,60.)*smoothstep(.49,.61,noise(uv*vec2(17.,81.)));
        vec3 col=mix(horizon,h<0.?sea:air,smoothstep(0.,.22+(.38-c)*.39,abs(h)));
        col+=flash*vec3(.78,.92,1.)*(.2+c);
        gl_FragColor=vec4(col,1.);
      }`,
  })
  sky.add(new T.Mesh(new T.SphereGeometry(520, 36, 24), material))
  return (t: number, pulse: number) => {
    clock.value = t
    flash.value = pulse
  }
}

// A vapor trail is a sequence of expanding puffs along the missile's
// actual flight path. View-facing quads keep their size in world metres
// even on GPUs with a small gl_PointSize limit.
export function vaporTrail(root: T.Object3D, path: T.CatmullRomCurve3) {
  const count = 376
  const instances = new T.InstancedBufferGeometry()
  const plane = new T.PlaneGeometry()
  instances.setIndex(plane.getIndex())
  instances.setAttribute('position', plane.getAttribute('position'))
  instances.setAttribute('uv', plane.getAttribute('uv'))
  const centers = new Float32Array(count * 4)
  const pos = v3()
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1)
    path.getPoint(u, pos)
    centers.set([pos.x, pos.y, pos.z, u], i * 4)
  }
  instances.setAttribute('centre', new T.InstancedBufferAttribute(centers, 4))
  instances.instanceCount = count
  const travel = { value: 0 },
    diffuse = { value: 0 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.FrontSide,
    uniforms: { travel, diffuse },
    vertexShader: `
      uniform float travel, diffuse;
      attribute vec4 centre;
      varying vec2 corner;
      varying float opacity;
      varying float phase;
      void main() {
        phase=centre.w*376.;
        corner=uv*2.-1.;
        float age=max(0.,travel-centre.w+diffuse);
        float radius=(.46+1.7*age)*(.82+.16*sin(phase*7.1)+.18*cos(phase*1.334));
        vec3 off=vec3(sin(phase*.51),sin(phase*.176),cos(phase*.38))*.16*radius;
        vec4 pixel=modelViewMatrix*vec4(centre.xyz+off,1.);
        pixel.xy+=position.xy*radius;
        opacity=(1.-smoothstep(.96,2.1,age))*step(centre.w,travel)*smoothstep(1.,6.,-pixel.z);
        gl_Position=projectionMatrix*pixel;
      }`,
    fragmentShader: `
      varying vec2 corner;
      varying float opacity;
      varying float phase;
      void main() {
        float r=length(corner)+.085*sin(phase+corner.y*9.)*cos(corner.x*9.-phase);
        float edge=1.-smoothstep(.04,.96,r);
        vec3 col=mix(vec3(.55,.607,.648),vec3(1.5,1.43,1.22),.66-.31*corner.y);
        gl_FragColor=vec4(col,edge*.41*opacity);
      }`,
  })
  const haze = new T.Mesh(instances, material)
  haze.frustumCulled = false
  root.add(haze)
  return (position: number, age: number) => {
    haze.visible = position > 0 && age < 2.1
    travel.value = position
    diffuse.value = age
  }
}
