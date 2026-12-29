import * as T from 'three'
import { expect, test } from 'vitest'
import { filmTarget } from './color'

function device(packed: number[], half: number[], hdr = true) {
  const gl = {
    RENDERBUFFER: 1,
    SAMPLES: 2,
    R11F_G11F_B10F: 3,
    RGBA16F: 4,
    RGBA8: 5,
    getInternalformatParameter(target: number, format: number, query: number) {
      expect(target).toBe(this.RENDERBUFFER)
      expect(query).toBe(this.SAMPLES)
      if (!hdr) expect(format).toBe(this.RGBA8)
      if (format === this.R11F_G11F_B10F) return new Int32Array(packed)
      if (format === this.RGBA16F) return new Int32Array(half)
      return new Int32Array([8, 4, 2])
    },
  }
  return filmTarget({
    capabilities: { maxSamples: 8 },
    extensions: { has: () => hdr },
    getContext: () => gl,
  } as unknown as T.WebGLRenderer)
}

test('only use packed HDR if the driver can resolve every requested sample', () => {
  expect(device([8, 4], [4])).toEqual({
    name: 'R11F_G11F_B10F',
    color: { type: T.UnsignedInt101111Type, format: T.RGBFormat },
    samples: 4,
  })
  expect(device([2], [4])).toEqual({
    name: 'RGBA16F',
    color: { type: T.HalfFloatType },
    samples: 4,
  })
  expect(device([], [])).toMatchObject({ name: 'RGBA16F', samples: 0 })
  expect(device([], [], false)).toEqual({
    name: 'RGBA8',
    color: { type: T.UnsignedByteType },
    samples: 4,
  })
})
