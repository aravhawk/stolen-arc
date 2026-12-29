import * as T from 'three'
import { inboard, outboard } from '../geometry/nozzle'
import fragmentShader from './shaders/exhaust.glsl?raw'

// All four ducts share one orientation. Each live attachment contributes
// a 16-byte centre and radius, clipped to its own exit plane in the shader.
export function exhaust(parent: T.Group, weather: T.DataTexture) {
  const bounds = new T.InstancedBufferGeometry()
  const envelope = new T.BoxGeometry(3.5, 3.5, 8).translate(0, 0, -4)
  bounds.setIndex(envelope.index)
  bounds.setAttribute('position', envelope.attributes.position)
  const mouths = new T.InstancedBufferAttribute(new Float32Array(4 * 4), 4).setUsage(T.DynamicDrawUsage)
  bounds.setAttribute('mouth', mouths)
  const basis = new T.Matrix3()
  const spin = new T.Matrix4()
  const time = { value: 0 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { weather: { value: weather }, basis: { value: basis }, time },
    vertexShader: `
 attribute vec4 mouth;
 uniform mat3 basis;
 varying vec3 eye,place;
 varying float offset;
 void main(){
    eye=transpose(basis)*(cameraPosition-mouth.xyz)/mouth.w;
    offset=21.337*float(gl_InstanceID);
    place=position;
    gl_Position=projectionMatrix*viewMatrix*vec4(mouth.xyz+basis*place*mouth.w,1.);
 }
 `,
    fragmentShader,
  })
  const jet = new T.Mesh(bounds, material)
  jet.name = 'engine flow'
  jet.frustumCulled = false
  jet.renderOrder = 1
  jet.visible = false
  parent.add(jet)
  const origin = new T.Vector3()
  bounds.instanceCount = 0
  return {
    clear() {
      jet.visible = false
      bounds.instanceCount = 0
    },
    emit(g: T.Group, fan: boolean, clock: number) {
      if (!jet.visible) {
        basis.setFromMatrix4(spin.makeRotationFromQuaternion(g.quaternion))
        time.value = clock
        jet.visible = true
        mouths.needsUpdate = true
      }
      const { x, y, z, r } = fan ? outboard : inboard
      for (let side = fan ? 1 : -1; side <= 1; side += 2) {
        origin
          .set(x * side, y, z)
          .applyQuaternion(g.quaternion)
          .add(g.position)
        mouths.setXYZW(bounds.instanceCount++, origin.x, origin.y, origin.z, r)
      }
    },
  }
}
