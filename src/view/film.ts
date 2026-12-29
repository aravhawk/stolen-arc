import { inspectionFocus } from './armor'
import type { optics } from './lens'
import { aperture } from './iris'
import irisShader from './shaders/iris.glsl?raw'
import visor from './shaders/lens.glsl?raw'
import type { RecoveryLight } from './flood'
import fog from './shaders/flood.glsl?raw'
import front from './shaders/mach.glsl?raw'
import { heatColumn, type vapor } from './plasma'
import { filmTarget } from './color'
import * as T from 'three'
import { filmScale, type Tier } from '../settings'
import fragmentShader from './shaders/film.glsl?raw'
import ambientShader from './shaders/occlusion.glsl?raw'

const vertexShader = `
varying vec2 screen;
void main(){
  screen=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`

// Linear scene colour stays on the GPU until the final camera transform.
// The glow pyramid is also the source for the out-of-focus background.
export function film(
  renderer: T.WebGLRenderer,
  projector: RecoveryLight,
  lens: ReturnType<typeof optics>,
  shock: ReturnType<typeof vapor>,
) {
  const { name, color, samples: msaa } = filmTarget(renderer)
  const sceneColor = new T.WebGLRenderTarget(1, 1, {
    ...color,
    samples: msaa,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const pyramid = Array.from(
    { length: 5 },
    () => new T.WebGLRenderTarget(1, 1, { ...color, depthBuffer: false }),
  )
  // Only the service bay needs coverage in the first level. Leave
  // the flight pyramid in the native three-channel format.
  const background = new T.WebGLRenderTarget(1, 1, {
    type: name === 'RGBA8' ? T.UnsignedByteType : T.HalfFloatType,
    depthBuffer: false,
  })
  const cutoff = { value: 0 }
  const tri = new T.BufferGeometry()
  tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const tap = { value: new T.Vector2() }
  const source = { value: sceneColor.texture }
  const blur = new T.Mesh(
    tri,
    new T.ShaderMaterial({
      uniforms: { tap, source, cutoff, depth: { value: sceneColor.depthTexture } },
      depthTest: false,
      depthWrite: false,
      vertexShader,
      fragmentShader: `
      uniform sampler2D source,depth;
      uniform float cutoff;
      uniform vec2 tap;
      varying vec2 screen;
      void main(){
        vec2 d = tap;
        vec3 sum = texture2D(source, screen).rgb * 4.;
        sum += texture2D(source,screen+d).rgb;
        sum += texture2D(source,screen-d).rgb;
        sum += texture2D(source,screen+vec2(d.x,-d.y)).rgb;
        sum += texture2D(source,screen+vec2(-d.x,d.y)).rgb;
        float coverage=1.;
        if(cutoff>0.) {
          // Guard the whole downsample kernel including a one-pixel
          // fringe where a resolved MSAA pixel can straddle a silhouette.
          vec2 sx=tap*1.53;
          vec2 sy=vec2(sx.x,-sx.y);
          float a=min(texture2D(depth,screen+sx).r,texture2D(depth,screen-sx).r);
          float b=min(texture2D(depth,screen+sy).r,texture2D(depth,screen-sy).r);
          coverage=step(cutoff,min(min(a,b),texture2D(depth,screen).r));
        }
        gl_FragColor=vec4(sum*.125,coverage);
      }`,
    }),
  )
  const jets = Array.from({ length: 4 }, () => new T.Vector4())
  const columns = jets.map(() => new T.Vector4())
  const shading = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  })
  const uniforms = {
    ...projector.air,
    ...shock.air,
    ...lens.uniforms,
    colorTex: { value: sceneColor.texture },
    shadeTex: { value: shading.texture },
    depthTex: { value: sceneColor.depthTexture },
    depthRange: { value: new T.Vector2() },
    softTex: { value: pyramid[0].texture },
    bloomSmall: { value: pyramid[1].texture },
    bloomMedium: { value: pyramid[2].texture },
    bloomLarge: { value: pyramid[4].texture },
    pixel: { value: new T.Vector2() },
    extent: { value: new T.Vector2() },
    clock: { value: 0 },
    portrait: { value: 0 },
    bay: { value: 0 },
    instruments: { value: false },
    focusLimit: { value: inspectionFocus },
    detail: { value: 1 },
    resolve: { value: 0 },
    singleSample: { value: false },
    jets: { value: jets },
    columns: { value: columns },
    nozzleCount: { value: 0 },
  }
  const ambient = new T.Mesh(
    tri,
    new T.ShaderMaterial({
      uniforms: {
        depthTex: uniforms.depthTex,
        depthRange: uniforms.depthRange,
        extent: uniforms.extent,
        pixel: uniforms.pixel,
      },
      vertexShader,
      fragmentShader: ambientShader,
      depthTest: false,
      depthWrite: false,
    }),
  )
  const composite = new T.Mesh(
    tri,
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: fragmentShader
        .replace('#include <shock>', front)
        .replace('#include <air_light>', fog)
        .replace('#include <visor>', visor),
      depthTest: false,
      depthWrite: false,
    }),
  )
  // Precompile the shutter with the film, but draw the extra triangle
  // only while the stops are moving or holding the pressure seal.
  const stops = new T.Vector2(1, 1)
  const shutter = new T.Mesh(
    tri,
    new T.ShaderMaterial({
      uniforms: { ...lens.uniforms, bloomLarge: uniforms.bloomLarge, stops: { value: stops } },
      vertexShader,
      fragmentShader: irisShader.replace('#include <visor>', visor),
      transparent: true,
      premultipliedAlpha: true,
      depthTest: false,
      depthWrite: false,
    }),
  )
  composite.add(shutter)
  shutter.frustumCulled = false
  ambient.frustumCulled = composite.frustumCulled = blur.frustumCulled = false
  const eye = new T.Camera()
  const frame = new T.Matrix4()
  // Only the final resolve targets the canvas. Link it against the same
  // colour transform it will use when the player launches.
  renderer.setRenderTarget(shading)
  const linear = [ambient, blur].map((pass) => renderer.compileAsync(pass, eye))
  renderer.setRenderTarget(null)
  const layers = Promise.all([...linear, renderer.compileAsync(composite, eye)])
  renderer.domElement.addEventListener('webglcontextlost', () => {
    sceneColor.dispose()
    shading.dispose()
    background.dispose()
    for (const target of pyramid) target.dispose()
  })
  return {
    format: name,
    samples: () => sceneColor.samples,
    edgeFilter: () => uniforms.singleSample.value,
    // Queue the two clearcoat variants while the hulls are built.
    // The full warm pass below still owns readiness and map uploads.
    primeCoat(scene: T.Scene, camera: T.PerspectiveCamera, pilot: T.Group) {
      renderer.setRenderTarget(sceneColor)
      try {
        renderer.compile(pilot, camera, scene)
        renderer.getContext().flush()
      } finally {
        renderer.setRenderTarget(null)
      }
    },
    async warm(scene: T.Scene, camera: T.PerspectiveCamera) {
      // Compile hidden chase, airframe and visor materials against the
      // linear scene target. Compiling for the canvas instead creates
      // a second set of ACES/sRGB variants that we never use.
      renderer.setRenderTarget(sceneColor)
      const ready = renderer.compileAsync(scene, camera)
      renderer.setRenderTarget(null)
      await Promise.all([ready, layers])
      // compileAsync doesn't upload the geometry or maps of hidden
      // models. Exercise the linear pass at one pixel before launch so
      // that the first appearance of an enemy only changes transforms.
      const hidden: T.Object3D[] = []
      const culled: T.Object3D[] = []
      scene.traverse((o) => {
        if (!o.visible) hidden.push(o)
        if (o.frustumCulled) culled.push(o)
        o.visible = true
        o.frustumCulled = false
      })
      try {
        renderer.setRenderTarget(sceneColor)
        renderer.render(scene, camera)
        // Map the single sample to the far plane so the occlusion pass
        // takes the sky path without needing neighbouring depths.
        uniforms.depthRange.value.set(camera.far, 0)
        renderer.setRenderTarget(shading)
        renderer.render(ambient, eye)
        renderer.setRenderTarget(pyramid[0])
        renderer.render(blur, eye)
      } finally {
        renderer.setRenderTarget(null)
        for (const o of hidden) o.visible = false
        for (const o of culled) o.frustumCulled = true
      }
    },
    plume(nozzle: T.Object3D, camera: T.Camera, plane: T.Vector4) {
      const i = uniforms.nozzleCount.value
      frame.multiplyMatrices(camera.matrixWorldInverse, nozzle.matrixWorld)
      if (heatColumn(frame, plane, jets[i], columns[i])) uniforms.nozzleCount.value++
    },
    render(
      scene: T.Scene,
      camera: T.PerspectiveCamera,
      time: number,
      portrait: boolean,
      tier: Tier,
      bay: boolean,
      instruments: boolean,
      pressureAge: number,
    ) {
      const canvas = renderer.domElement
      const scale = filmScale(canvas.width, canvas.height, tier)
      const width = Math.round(scale * canvas.width),
        height = Math.round(scale * canvas.height)
      const detail = tier !== 'Balanced'
      const samples = detail ? msaa : 0
      if (sceneColor.samples !== samples) {
        sceneColor.dispose()
        sceneColor.samples = samples
      }
      sceneColor.setSize(width, height)
      uniforms.pixel.value.set(1 / width, 1 / height)
      uniforms.depthRange.value.set(camera.near, 1 - camera.near / camera.far)
      const y = Math.tan((camera.fov * Math.PI) / 360)
      uniforms.extent.value.set(y * camera.aspect, y)
      uniforms.clock.value = time
      uniforms.portrait.value = +portrait
      uniforms.bay.value = +bay
      uniforms.instruments.value = instruments
      uniforms.detail.value = +detail
      uniforms.resolve.value = (scale - 1) * 0.84
      uniforms.singleSample.value = !samples && scale === 1
      renderer.setRenderTarget(sceneColor)
      renderer.render(scene, camera)
      if (detail) {
        shading.setSize(canvas.width, canvas.height)
        renderer.setRenderTarget(shading)
        renderer.render(ambient, eye)
      }
      let from = sceneColor
      uniforms.softTex.value = bay ? background.texture : pyramid[0].texture
      for (const mip of pyramid) {
        const level = bay && mip === pyramid[0] ? background : mip
        cutoff.value =
          level === background ? (1 - camera.near / inspectionFocus) / uniforms.depthRange.value.y : 0
        const w = from.width,
          h = from.height
        level.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1))
        source.value = from.texture
        tap.value.set(1.13 / w, 1.13 / h)
        renderer.setRenderTarget(level)
        renderer.render(blur, eye)
        from = level
      }
      renderer.setRenderTarget(null)
      shock.view(camera)
      const chin = instruments ? aperture(pressureAge) : 1
      shutter.visible = chin < 1
      if (shutter.visible) stops.set(aperture(pressureAge, -1), chin)
      renderer.render(composite, eye)
      uniforms.nozzleCount.value = 0
    },
  }
}
