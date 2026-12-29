import * as T from 'three'
import { Yard } from './yard'
import vertexShader from './shaders/signals.vert.glsl?raw'
import fragmentShader from './shaders/signals.frag.glsl?raw'

// One set of stations drives both the luminous centers and the cast
// protectors. The 24 azimuths track the radius of the selected mark.
// Strip lights align with the five metre grid painted by deck.glsl.
export const ringLamps = Array.from({ length: 24 }, (_, i) => {
  const a = (i * Math.PI) / 12
  return { c: Math.fround(Math.cos(a)), s: Math.fround(Math.sin(a)) }
})
export const stripLamps = [-14.7, 14.7].flatMap((x) =>
  Array.from({ length: 62 }, (_, i) => ({ x, z: -240 + 5 * i })),
)

// Keep even a subpixel lamp visible on final. The vertex shader uses
// the current viewport, including the smaller planar reflection target.
export function deckSignals(runway = true) {
  const origins: number[] = [],
    energy: number[] = []
  const tint = new T.Color()
  const shared = { clock: { value: 0 }, zone: { value: new T.Vector2(10, 0) } }
  const flash = { value: 0 },
    transmission = { value: 1 }
  // Type 0 is fixed, 1 is a strobe, 2 follows the touchdown ring and
  // 3 is an aft-facing optical landing aid.
  function lens(
    x: number,
    y: number,
    z: number,
    diameter: number,
    color: number,
    strength: number,
    group: 0 | 1 | 2 | 3 = 0,
  ) {
    origins.push(x, y, z, diameter * 0.5)
    tint.setHex(color).multiplyScalar(strength)
    energy.push(tint.r, tint.g, tint.b, group)
  }
  // Capture the exact centers of the bridge, mast and perimeter housings.
  class Warnings extends Yard {
    override slab(...args: Parameters<Yard['slab']>) {
      super.slab(...args)
      const [color, x, h, z, w, height] = args
      lens(x, h, z, Math.max(w, height), color, 4.65, 1)
    }
  }
  const warning = new Warnings()
  function mount(top: T.Group) {
    for (const { c, s } of ringLamps) lens(c, 0.023, s, 0.217, 0xffffff, 1.99, 2)
    if (runway) for (const { x, z } of stripLamps) lens(x, 0.018, z, 0.147, 0xffac54, 2.23)
    const field = new T.InstancedBufferGeometry()
    const quad = new T.PlaneGeometry(2, 2)
    field.setIndex(quad.index)
    field.setAttribute('position', quad.attributes.position)
    field.setAttribute('emitter', new T.InstancedBufferAttribute(new Float32Array(origins), 4))
    field.setAttribute('energy', new T.InstancedBufferAttribute(new Float32Array(energy), 4))
    field.instanceCount = origins.length / 4
    const viewport = { value: new T.Vector4() }
    const lenses = new T.Mesh(
      field,
      new T.ShaderMaterial({
        uniforms: { ...shared, flash, transmission, viewport },
        vertexShader,
        fragmentShader,
        depthWrite: false,
        transparent: true,
        // Leave the coverage of the planar mirror unchanged.
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
      }),
    )
    lenses.frustumCulled = false
    lenses.onBeforeRender = (renderer) => renderer.getCurrentViewport(viewport.value)
    top.add(lenses)
    return lenses
  }
  return { warning, lens, mount, shared, flash, transmission }
}
export type DeckSignals = ReturnType<typeof deckSignals>
