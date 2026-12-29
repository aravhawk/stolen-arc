import * as T from 'three'
import fragmentShader from './shaders/derrick.frag.glsl?raw'
import { flareTip, type Tubes, type cranes } from '../geometry/derrick'

export function pipes(group: T.Group, material: T.Material, stock: ReturnType<Tubes['stock']>) {
  const { geometry, radii, matrices, colors } = stock
  const mesh = new T.InstancedMesh(geometry, material, radii.length)
  mesh.instanceMatrix.array.set(matrices)
  mesh.instanceColor = new T.InstancedBufferAttribute(colors, 3)
  mesh.computeBoundingSphere()
  group.add(mesh)
  return (height: number) => {
    const threshold = Math.max(0, height - 65) * 0.00034
    let lo = 0,
      hi = radii.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (radii[m] >= threshold) lo = m + 1
      else hi = m
    }
    mesh.count = lo
    mesh.visible = lo > 0
  }
}

export function hoists(parent: T.Group, { hook, suspend }: ReturnType<typeof cranes>) {
  const sheaves = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.29 })
  const hooks = new T.InstancedMesh(hook, sheaves, 2)
  hooks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  hooks.frustumCulled = false
  parent.add(hooks)
  const matrix = new T.Matrix4()
  return (time: number, height: number) => {
    hooks.visible = height < 680
    if (!hooks.visible) return
    for (let i = 0; i < 2; i++) hooks.setMatrixAt(i, suspend(i, time, matrix))
    hooks.instanceMatrix.needsUpdate = true
  }
}

// The boxes only bound the ray integrations. The sign of the height
// separates the gas line from the two stacks venting condensate.
export function vents(parent: T.Group, weather: T.DataTexture) {
  const volume = new T.InstancedBufferGeometry()
  const cube = new T.BoxGeometry()
  volume.setIndex(cube.index)
  volume.setAttribute('position', cube.attributes.position)
  const sources = new Float32Array([...flareTip, 24, 31.67, 24.12, -47.8, -13.73, -27, 12.4, -65.7, -19.11])
  volume.setAttribute('source', new T.InstancedBufferAttribute(sources, 4))
  volume.instanceCount = sources.length / 4
  const uniforms = {
    weather: { value: weather },
    time: { value: 0 },
    flash: { value: 0 },
    transmission: { value: 1 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: `
      attribute vec4 source;
      varying vec3 sight,entry;
      varying float gas, seed;
      void main(){
        gas=step(0.,source.w);
        seed=source.x*3.7;
        entry=position*vec3(1.62,1.,.82)+vec3(-.47,.5,-.14);
        vec4 eye=modelViewMatrix*vec4(source.xyz+entry*abs(source.w),1.);
        sight=eye.xyz*mat3(modelViewMatrix);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader,
  })
  const mesh = new T.Mesh(volume, material)
  mesh.frustumCulled = false
  parent.add(mesh)
  return (time: number, height: number, flash: number) => {
    mesh.visible = height < 471
    uniforms.transmission.value = 1 - T.MathUtils.smoothstep(height, 285, 471)
    uniforms.time.value = time
    uniforms.flash.value = flash
  }
}
