import { writePrefix } from './batches'
import * as T from 'three'
import vertexShader from './shaders/vapor.vert.glsl?raw'

// Condensation peaks near the sonic transition. Use the same response
// for the moving pilot and each loose shell at its own airspeed.
export function sonicMist(mach: number) {
  return (
    T.MathUtils.clamp((mach - 0.885) / 0.115, 0, 1) * T.MathUtils.clamp(1 - (mach - 1.025) / 0.68, 0.32, 1)
  )
}

// Contrails and water mist share one camera-facing quad and one draw.
export function vaporBatch(scene: T.Object3D, map: T.Texture, capacity: number) {
  const geometry = new T.InstancedBufferGeometry()
  const plane = new T.PlaneGeometry(1, 1)
  geometry.setIndex(plane.index)
  geometry.setAttribute('position', plane.attributes.position)
  geometry.setAttribute('uv', plane.attributes.uv)
  const center = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(
    T.DynamicDrawUsage,
  )
  const trail = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('centerSize', center)
  geometry.setAttribute('trail', trail)
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { mist: { value: map } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader,
      fragmentShader: `
      varying vec4 v;
      uniform sampler2D mist;
      void main(){
        if(v.w<0.){
          float width=v.x-.5;
          float tail=exp(-19.*width*width)*smoothstep(.0,.042,v.y)*(1.-smoothstep(.11,1.,v.y));
          gl_FragColor=vec4(.71,.82,1.,-v.z*tail);
          return;
        }
        float puff=texture2D(mist,v.xy).a;
        float wake=exp(-23.*(v.x-.5)*(v.x-.5))*(1.-smoothstep(.0,.5,abs(v.y-.5)));
        gl_FragColor=vec4(.71,.89,1.,v.z*mix(puff,wake,v.w));
      }`,
    }),
  )
  mesh.frustumCulled = false
  scene.add(mesh)
  let count = 0
  return {
    add(x: number, y: number, z: number, size: number, strength: number) {
      if (count >= capacity) return
      center.setXYZW(count, x, y, z, size)
      trail.setXYZW(count++, 0, 0, 0, strength)
    },
    segment(a: T.Vector3, b: T.Vector3, size: number, strength: number, isolated = false) {
      if (count >= capacity) return
      center.setXYZW(count, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5, size)
      trail.setXYZW(count++, b.x - a.x, b.y - a.y, b.z - a.z, isolated ? -strength : strength)
    },
    flush() {
      mesh.visible = count > 0
      geometry.instanceCount = count
      writePrefix(center, count)
      writePrefix(trail, count)
      count = 0
    },
  }
}
