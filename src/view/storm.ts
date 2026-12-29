import type { LandingSite } from '../sim/campaign'
import { sites } from '../sim/sites'
import { maskSurface } from './stencil'
import { canopyProbe, rainBand, stormLight } from './radiance'
import entryProfile from './shaders/entry.glsl?raw'
import displacement from './shaders/displacement.glsl?raw'
import { droplets } from './droplets'
import { exhaust } from './splash'
import { windAtlas } from './spectrum'
import type { budgets, Tier } from '../settings'
import fields from './shaders/fields.glsl?raw'
import vertexSpray from './shaders/bow.vert.glsl?raw'
import fragmentSpray from './shaders/spray.frag.glsl?raw'
import { forkAtlas } from './lightning'
import wake from './shaders/wake.glsl?raw'
import { lighting } from './lighting'
import * as T from 'three'
import { swells, swellPhase } from '../sim/swell'
import { sequence } from '../sim/campaign'
import front from './assets/citrus-orchard-road.webp?url'
import cumulus from './shaders/cumulus.glsl?raw'
import atmosphereShader from './shaders/atmosphere.glsl?raw'
import vertexOcean from './shaders/ocean.vert.glsl?raw'
import fragmentOcean from './shaders/ocean.frag.glsl?raw'

// Decode off the main thread in parallel with the hull and suit builds.
// Keep the bitmap alive for context restoration.
const cloudFront = fetch(front)
  .then((response) => response.blob())
  .then((blob) =>
    createImageBitmap(blob, {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    }),
  )
  .then((bitmap) => {
    const texture = new T.Texture(bitmap)
    texture.flipY = false
    texture.wrapS = T.RepeatWrapping
    texture.needsUpdate = true
    return texture
  })
  .catch(() => {
    // The calculated scattering and cloud volume remain available
    // if a cached page outlives the optional environment image.
    const sky = new T.DataTexture(new Uint8Array([151, 158, 163, 255]), 1, 1)
    sky.needsUpdate = true
    return sky
  })

const vertexShader = `
varying vec2 uv0;
void main(){
  uv0=uv;
  gl_Position=vec4(position.xy,1.,1.);
}`
// Squaring the grid spacing concentrates tessellation under the nozzles.
function oceanGrid() {
  const mesh = new T.PlaneGeometry(2, 2, 300, 300).rotateX(-Math.PI / 2)
  const p = mesh.attributes.position
  const expand = (v: number) => v * (7 + 311 * v ** 4 + 4180 * v ** 10)
  for (let i = 0; i < p.count; i++) p.setXYZ(i, expand(p.getX(i)), 0, expand(p.getZ(i)))
  return mesh
}

function turbulence() {
  const rand = sequence(41)
  const data = new Uint8Array(256 * 256 * 2)
  for (let i = 0; i < data.length; i += 2) data[i] = rand() * 256
  for (let i = 0; i < 65536; i++) {
    const x = (i + 37) & 255,
      y = ((i >> 8) + 17) & 255
    data[i * 2 + 1] = data[(y * 256 + x) * 2]
  }
  const grain = new T.DataTexture(data, 256, 256, T.RGFormat)
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.minFilter = T.LinearMipmapLinearFilter
  grain.magFilter = T.LinearFilter
  grain.generateMipmaps = grain.needsUpdate = true
  return grain
}

export function atmosphere(renderer: T.WebGLRenderer, scene: T.Scene, initial: (typeof budgets)[Tier]) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
  })
  // Detach Three's disposal listener while its context is lost. Otherwise
  // the next sky resize tries to delete a framebuffer from the old context.
  renderer.domElement.addEventListener('webglcontextlost', () => target.dispose())
  const atlas = new T.WebGLRenderTarget(528, 528, { depthBuffer: false })
  const plane = new T.PlaneGeometry(2, 2)
  const cells = new T.Mesh(
    plane,
    new T.ShaderMaterial({ vertexShader, fragmentShader: cumulus, depthWrite: false }),
  )
  cells.frustumCulled = false
  let bake = true
  function buildVolume(camera: T.Camera) {
    renderer.setRenderTarget(atlas)
    renderer.render(cells, camera)
    bake = false
  }
  renderer.domElement.addEventListener('webglcontextlost', () => {
    atlas.dispose()
    bake = true
  })
  // Upper hemisphere of Citrus Orchard Road (Pure Sky), Dimitrios
  // Savva and Jarod Guest / Poly Haven, CC0. Rays pass through the moving
  // cloud volume before reaching this distant layer.
  const frontMap = cloudFront.then((texture) => {
    shared.front.value = texture
  })
  const dome = canopyProbe(renderer)
  const shared = {
    panorama: { value: false },
    daylight: { value: new T.Vector4() },
    rainBand: { value: 0 },
    front: { value: null as T.Texture | null },
    basis: { value: new T.Matrix3() },
    view: { value: new T.Vector2() },
    eye: { value: new T.Vector3() },
    drift: { value: new T.Vector2() },
    grain: { value: turbulence() },
    volume: { value: atlas.texture },
    bolt: { value: forkAtlas() },
    cell: { value: new T.Vector4() },
    strike: { value: new T.Vector4() },
    hull: { value: new T.Vector4() },
    landingSite: { value: 0 },
    clock: { value: 0 },
    flash: { value: 0 },
    theatre: { value: 0 },
    steps: { value: 52 },
    shadows: { value: 3 },
  }
  const wash = exhaust()
  const wind = windAtlas(renderer, plane, vertexShader)
  const uniforms = {
    ...wind.uniforms,
    ...wash,
    ...shared,
    sky: { value: target.texture },
    alt: { value: 0 },
    tide: { value: 0 },
    channel: { value: new T.Vector4() },
    swell: { value: swells.map((w) => new T.Vector4(w.x, -w.z, w.k, w.amplitude * w.k)) },
    phase: { value: new Float32Array(swells.length) },
    fire: { value: 0 },
    shock: { value: 0 },
  }
  const clouds = new T.Mesh(
    plane,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader: atmosphereShader.replace('#include <ship_wake>', wake),
      uniforms: shared,
      depthWrite: false,
    }),
  )
  clouds.frustumCulled = false
  const sky = new T.Mesh(
    plane,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader: `
    uniform sampler2D sky;
    uniform vec4 daylight;
    varying vec2 uv0;
    void main(){
      float bank=daylight.x;
      vec2 d=mix(.74,.5,bank)/vec2(textureSize(sky,0));
      float center=4.*(1.-bank);
      vec3 v=texture2D(sky,uv0).rgb*center;
      v+=texture2D(sky,uv0+d).rgb;
      v+=texture2D(sky,uv0-d).rgb;
      v+=texture2D(sky,uv0+vec2(d.x,-d.y)).rgb;
      v+=texture2D(sky,uv0+vec2(-d.x,d.y)).rgb;
      float weight=4.+center;
      // Resolve the four depth intervals with a rotated outer ring.
      if(bank>0.){
        vec2 a=vec2(1.5,.5)/vec2(textureSize(sky,0));
        vec2 b=vec2(-.5,1.5)/vec2(textureSize(sky,0));
        vec3 ring=texture2D(sky,uv0+a).rgb+texture2D(sky,uv0-a).rgb;
        ring+=texture2D(sky,uv0+b).rgb+texture2D(sky,uv0-b).rgb;
        v+=.75*bank*ring;
        weight+=3.*bank;
      }
      gl_FragColor=vec4(v/weight,1.);
    }`,
      uniforms,
      depthWrite: false,
    }),
  )
  sky.frustumCulled = false
  // Render opaque hardware first. At far depth the sky resolve then
  // skips samples already covered by the ship, ocean or pilot.
  sky.renderOrder = 2
  const ocean = new T.Mesh(
    oceanGrid(),
    new T.ShaderMaterial({
      vertexShader: vertexOcean
        .replace('#include <entry_profile>', entryProfile)
        .replace('#include <stem>', displacement)
        .replace('#include <fields>', fields),
      fragmentShader: fragmentOcean
        .replace('#include <entry_profile>', entryProfile)
        .replace('#include <ship_wake>', wake)
        .replace('#include <fields>', fields),
      uniforms,
      side: T.DoubleSide,
    }),
  )
  ocean.frustumCulled = false
  const count = 5776
  const spray = new T.Mesh(
    droplets(count, 79774),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: vertexSpray.replace('#include <stem>', displacement),
      fragmentShader: fragmentSpray,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  )
  spray.frustumCulled = false
  scene.add(sky, ocean, spray)
  const lights = lighting(
    scene,
    renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float'),
  )
  const update = (
    camera: T.PerspectiveCamera,
    time: number,
    height: number,
    fire: number,
    shock: number,
    x: number,
    z: number,
    theatre: number,
    lab: boolean,
    budget: (typeof budgets)[Tier],
    ship: T.Group,
    cell: T.Vector4,
    strike: T.Vector4,
    exterior: boolean,
    tide: number,
    site: LandingSite = 0,
  ) => {
    const light = stormLight(shared.daylight.value, theatre, height)
    sky.visible = exterior
    if (!exterior) {
      lights.update(theatre, light, 0, lab)
      ocean.visible = spray.visible = false
      return
    }
    shared.theatre.value = theatre
    shared.rainBand.value = rainBand(height)
    const fov = Math.tan((camera.fov * Math.PI) / 360)
    shared.cell.value.copy(cell)
    shared.strike.value.copy(strike)
    const flash = cell.w + strike.w * 0.35
    lights.update(theatre, light, flash, lab)
    shared.flash.value = flash
    shared.clock.value = time
    shared.view.value.set(camera.aspect * fov, fov)
    shared.basis.value.setFromMatrix4(camera.matrixWorld)
    shared.eye.value.copy(camera.position).y += height
    shared.drift.value.set(x, z)
    uniforms.landingSite.value = site
    const hull = uniforms.hull.value
    hull.set(ship.position.x, ship.position.z, Math.cos(ship.rotation.y), Math.sin(ship.rotation.y))
    if (site === 2) {
      // Project the support axes into the foam plane as the rig rolls.
      const { x, y, z, w } = ship.quaternion
      hull.x -= sites[site].datum * 2 * (x * y - w * z)
      hull.y -= sites[site].datum * 2 * (y * z + w * x)
    }
    shared.steps.value = budget.steps
    shared.shadows.value = budget.shadows
    const width = Math.min(budget.sky, renderer.domElement.width)
    target.setSize(width, Math.round(width / camera.aspect))
    if (bake) {
      buildVolume(camera)
      // A context restore above the water pass must prepare its program
      // before the descent brings the ocean back into view.
      if (height >= 1800) wind.update(time, camera, budget.water)
    }
    renderer.setRenderTarget(target)
    renderer.render(clouds, camera)
    renderer.setRenderTarget(null)
    ocean.visible = height < 1800
    if (ocean.visible) wind.update(time, camera, budget.water)
    spray.visible = !site && ship.visible && height < 653 && ship.position.lengthSq() < 887 ** 2
    spray.geometry.instanceCount = Math.round(count * budget.particles)
    for (let i = 0; i < swells.length; i++) uniforms.phase.value[i] = swellPhase(i, time)
    uniforms.alt.value = height - tide
    uniforms.tide.value = tide
    uniforms.fire.value = fire
    uniforms.shock.value = shock
  }
  // These passes aren't children of the scene. Queue them while the pilot
  // and ship are built, then upload the panorama and bake the cloud volume
  // before either a title or a direct high-altitude launch can draw.
  const eye = new T.Camera()
  renderer.setRenderTarget(target)
  const programs = [cells, clouds, wind.chart].map((pass) => renderer.compileAsync(pass, eye))
  renderer.setRenderTarget(null)
  const weather = Promise.all([frontMap, ...programs]).then(() => {
    buildVolume(eye)
    renderer.setRenderTarget(target)
    renderer.render(clouds, eye)
    // A direct jump skips the menu and can first see these passes
    // several seconds apart. Reserve their actual sizes up front.
    wind.update(0, eye, initial.water)
    dome.warm(initial.sky)
  })
  return {
    weather,
    reflection: dome.sphere.texture,
    reflect(camera: T.PerspectiveCamera, head: T.Object3D, budget: (typeof budgets)[Tier], height: number) {
      const weight = dome.update(head, camera, budget.sky)
      if (weight > 0) {
        shared.panorama.value = true
        shared.eye.value.setFromMatrixPosition(head.matrixWorld).y += height
        shared.steps.value = Math.round(budget.steps * 0.62)
        shared.shadows.value = Math.min(2, budget.shadows)
        renderer.setRenderTarget(dome.sphere)
        renderer.render(clouds, camera)
        renderer.setRenderTarget(null)
        shared.eye.value.copy(camera.position).y += height
        shared.steps.value = budget.steps
        shared.shadows.value = budget.shadows
        shared.panorama.value = false
      }
      return weight
    },
    update,
    lighting: lights.ready,
    noise: shared.grain.value,
    channel: uniforms.channel.value,
    rim: lights.rim,
    wash,
    sky: target.texture,
    ocean,
  }
}
export function hazeMap() {
  const ctx = maskSurface(128, 128)
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'white')
  grad.addColorStop(0.25, '#ffffff88')
  grad.addColorStop(1, '#ffffff00')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(ctx.canvas)
}
