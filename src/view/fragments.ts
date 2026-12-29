import * as T from 'three'
import { sequence } from '../sim/campaign'

// Separated skin and internal baffles. All pieces share a creased sheet
// with a torn leading edge. Only the six load-bearing sections keep their
// full airframe materials.
export function fragments(parent: T.Group, velocity: T.Vector3, gravity: T.Vector3) {
  const count = 186
  const shape = new T.InstancedBufferGeometry()
  shape.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        -0.51, -0.29, 0.16, -0.5, 0.48, 0.09, -0.24, 0.33, 0.06, -0.11, 0.56, 0.03, 0.05, 0.31, 0, 0.41, 0.44,
        -0.14, 0.55, -0.48, -0.09, 0.03, -0.43, 0.03, -0.23, -0.56, 0.08,
      ],
      3,
    ),
  )
  shape.setIndex([0, 1, 2, 0, 2, 7, 2, 3, 4, 2, 4, 7, 4, 5, 6, 4, 6, 7, 7, 8, 0])
  shape.computeVertexNormals()
  const random = sequence(9203)
  const signed = () => 2 * random() - 1
  const launches = new T.InstancedBufferAttribute(new Float32Array(4 * count), 4)
  const spins = new T.InstancedBufferAttribute(new Float32Array(4 * count), 4)
  const sizes = new T.InstancedBufferAttribute(new Float32Array(4 * count), 4)
  for (let i = 0; i < count; i++) {
    const seed = signed()
    launches.setXYZW(i, seed * 12, 3.5 * signed(), 15 * signed(), 0.028 + random() * 0.29)
    const angle = random() * Math.PI * 2
    spins.setXYZW(i, Math.sin(angle), Math.cos(angle), signed(), signed() * 24)
    const width = 0.36 + 3.68 * random() ** 3
    sizes.setXYZW(i, width, width * (0.14 + random() * 0.81), 33 + random() * 89, random())
  }
  shape.setAttribute('launch', launches)
  shape.setAttribute('spin', spins)
  shape.setAttribute('size', sizes)
  const age = { value: 0 }
  const mesh = new T.Mesh(
    shape,
    new T.ShaderMaterial({
      uniforms: { age, inherited: { value: velocity }, gravity: { value: gravity } },
      side: T.DoubleSide,
      vertexShader: `
      uniform vec3 inherited,gravity;
      uniform float age;
      attribute vec4 launch,spin,size;
      varying vec3 n, sight, emission;
      varying float alloy;
      vec3 turn(vec3 p,vec3 axis,float a) {
        return p*cos(a)+cross(axis,p)*sin(a)+axis*dot(axis,p)*(1.-cos(a));
      }
      void main(){
        float t=max(age-launch.w,0.);
        float k=1.48-.82*size.w;
        float travel=(1.-exp(-k*t))/k;
        vec3 direction=normalize(launch.xyz*vec3(.69,2.04,.43)+spin.xyz*3.);
        vec3 at=launch.xyz+direction*size.z*travel+inherited*(travel+launch.w)+gravity*(t-travel)/k;
        vec3 axis=normalize(spin.xyz);
        float angle=spin.w*(.23+travel);
        vec3 extent=vec3(size.xy,.71*size.y);
        float open=smoothstep(0.,.04,t)*(1.-smoothstep(2.83,4.7,age));
        vec3 p=at+turn(position*extent,axis,angle)*open;
        n=normalMatrix*turn(normalize(normal/extent),axis,angle);
        vec4 view=modelViewMatrix*vec4(p,1.);
        sight=-view.xyz;
        float heat=exp(-t*(1.3+size.w*3.2))*smoothstep(-.1,.41,position.y);
        emission=vec3(3.,.53,.043)*heat;
        alloy=size.w;
        gl_Position=open<.001?vec4(2.,2.,2.,1.):projectionMatrix*view;
      }`,
      fragmentShader: `
      varying vec3 n, sight, emission;
      varying float alloy;
      void main(){
        vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
        vec3 V=normalize(sight);
        vec3 L=normalize(vec3(-.54,.68,-.38));
        float bevel=pow(1.-abs(dot(N,V)),3.);
        float flash=pow(max(0.,dot(reflect(-V,N),L)),18.);
        vec3 steel=vec3(.084,.105,.13)*(.29+.71*alloy)*(.35+max(0.,dot(L,N)));
        gl_FragColor=vec4(steel+vec3(.18,.23,.32)*bevel+vec3(flash*2.4)+emission,1.);
      }`,
    }),
  )
  mesh.name = 'shreds'
  mesh.frustumCulled = false
  parent.add(mesh)
  return (time: number, density: number) => {
    mesh.visible = time < 4.7 && time > 0.028
    age.value = time
    shape.instanceCount = Math.ceil(count * density)
  }
}
