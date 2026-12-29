// Pack the CC0 radiance map once. Keep the original 8-bit mantissas
// and shared exponent, with spatial differences for DEFLATE.
import { readFile, writeFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'
import { FloatType } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

const [, , source, target] = process.argv
if (!source || !target) throw Error('Supply an HDR file and an output path')
const hdr = await readFile(source)
const { width, height, data } = new HDRLoader()
  .setDataType(FloatType)
  .parse(hdr.buffer.slice(hdr.byteOffset, hdr.byteOffset + hdr.length))
if (!width || !height || width > 65535 || height > 65535) throw Error('Invalid probe dimensions')
const count = width * height
const planes = new Uint8Array(4 + count * 4)
const header = new DataView(planes.buffer)
header.setUint16(0, width)
header.setUint16(2, height)
for (let p = 0; p < count; p++) {
  const i = p * 4
  const max = Math.max(data[i], data[i + 1], data[i + 2])
  const exponent = max ? Math.ceil(Math.log2(max)) : 0
  if (exponent < -128 || exponent > 127) throw Error('Radiance outside RGBE range')
  const scale = 2 ** exponent / 255
  const green = Math.round(data[i + 1] / scale)
  for (let c = 0; c < 3; c++) {
    const value = Math.round(data[i + c] / scale)
    if (value < 0 || value > 255 || Math.fround(value * scale) !== data[i + c])
      throw Error('Inexact RGBE conversion')
    planes[4 + p + count * c] = c === 1 ? value : value - green
  }
  planes[4 + p + count * 3] = exponent + 128
}
for (let i = planes.length - 1; i > 4; i--) planes[i] -= planes[i - 1]
await writeFile(target, deflateSync(planes, { level: 9 }), { flag: 'wx' })
