import * as T from 'three'
import horizon from './assets/kloppenheim-06.hdprobe?url'

// Kloppenheim 06 (Pure Sky), Greg Zaal and Jarod Guest / Poly Haven, CC0.
// Keep the sun and the full radiance range for the clearcoat. A darker lower
// hemisphere models the water. The thin deck lights read in polished edges.
const probe = fetch(horizon)
  .then((response) => {
    if (!response.ok || !response.body) throw Error('Missing sky data')
    return new Response(response.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()
  })
  .then((bytes) => {
    // Reverse scripts/pack-light.mjs. Four residual planes keep the
    // probe compact and avoid a second, full-size Float32 texture.
    const header = new DataView(bytes)
    const width = header.getUint16(0)
    const height = header.getUint16(2)
    const count = width * height
    const data = new Uint8Array(bytes, 4)
    if (!count || data.length !== count * 4) throw Error('Invalid sky data')
    for (let i = 1; i < data.length; i++) data[i] += data[i - 1]
    const scales = Float64Array.from({ length: 256 }, (_, e) => 2 ** (e - 128) / 255)
    const pixels = new Uint16Array(count * 4)
    for (let y = 0; y < height; y++) {
      const a = y / height
      const water = T.MathUtils.smoothstep(a, 0.496, 0.516)
      const reflected = 1 - 0.954 * water
      for (let x = 0; x < width; x++) {
        const p = y * width + x,
          i = p * 4,
          u = x / width
        const strip =
          (u > 0.127 && u < 0.225 && a > 0.326 && a < 0.341) ||
          (u > 0.78 && u < 0.796 && a > 0.329 && a < 0.568)
        const deck = a > 0.536 && a < 0.54 && x % 35 < 19 && u > 0.32 && u < 0.84
        const scale = scales[data[p + 3 * count]]
        const g = data[p + count]
        const value = Math.fround(((data[p] + g) & 255) * scale)
        const green = Math.fround(g * scale)
        const blue = Math.fround(((data[p + 2 * count] + g) & 255) * scale)
        const key = Math.min(3.5, 0.42 + value * 0.42) * reflected
        pixels[i] = T.DataUtils.toHalfFloat(value * key * 0.85 + (strip ? 4.6 : deck ? 12 : 0))
        pixels[i + 1] = T.DataUtils.toHalfFloat(green * key * 0.97 + (strip ? 5.8 : deck ? 3.1 : 0))
        pixels[i + 2] = T.DataUtils.toHalfFloat(blue * key * 1.16 + (strip ? 7 : deck ? 0.63 : 0))
        pixels[i + 3] = 15360
      }
    }
    const sky = new T.DataTexture(pixels, width, height, T.RGBAFormat, T.HalfFloatType)
    sky.flipY = true
    sky.minFilter = sky.magFilter = T.LinearFilter
    sky.wrapS = T.RepeatWrapping
    sky.mapping = T.EquirectangularReflectionMapping
    sky.needsUpdate = true
    return sky
  })
export function lighting(scene: T.Scene, radiance: boolean) {
  const key = new T.DirectionalLight(0xffc697, 2.7)
  key.position.set(-6, 4, 1)
  const rim = new T.DirectionalLight(0xc2dfff, 5)
  rim.position.set(3, 2, -4)
  const bounce = new T.DirectionalLight(0xff6c34, 1.2)
  bounce.position.set(-3, -1, -4)
  const fill = new T.HemisphereLight(0xbcd4ed, 0x46404c, 0.41)
  scene.add(key, rim, fill, bounce)
  const ready = probe
    .then((map) => {
      // Three prefilters image-based lighting in a half-float target.
      // With neither renderable float extension, use the direct rig.
      if (radiance) scene.environment = map
      else fill.intensity = 1.8
    })
    .catch(() => {
      fill.intensity = 1.8
    })
  const amber = new T.Color(0xffb36e)
  const sunset = new T.Vector3(-0.51, 0.771, -5.39)
  const suns = [0xffc597, 0xdfd6ff, 0xffbf78, 0xff9974]
  const edges = [0xc4e1ff, 0xcac2ff, 0xffdbac, 0xd8ccff]
  return {
    ready,
    rim,
    update(theatre: number, daylight: T.Vector4, flash: number, lab: boolean) {
      scene.environmentRotation.y = lab ? -0.39 : -0.78
      scene.environmentIntensity = lab ? 0.76 : 0.64
      key.color.set(lab ? 0xffead0 : suns[theatre])
      const gold = lab ? 0 : daylight.y
      const dawn = lab ? 0 : daylight.w
      rim.position.set(3, 2, -4).lerp(sunset, gold)
      rim.color.set(lab ? 0xb9ddff : edges[theatre]).lerp(amber, dawn + gold)
      key.intensity = lab ? 2.65 : 2.17 + gold * 0.47
      rim.intensity = (lab ? 4.05 : 4.27) + dawn * 2.17 + gold * 4.28 + flash * 7
      bounce.intensity = 1.15 + dawn * 1.41 + gold * 0.82
    },
  }
}
