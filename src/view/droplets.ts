import * as T from 'three'
import { sequence } from '../sim/campaign'

// One immutable stream per emitter. Lower tiers draw a prefix of the
// same stream and seeking the recorder never changes the arrangement.
export function droplets(count: number, seed: number) {
  const geo = new T.InstancedBufferGeometry()
  const face = new T.PlaneGeometry(1, 1)
  geo.setIndex(face.index)
  geo.setAttribute('position', face.attributes.position)
  geo.setAttribute('uv', face.attributes.uv)
  const rand = sequence(seed)
  const values = new Float32Array(count * 4)
  for (let i = 0; i < values.length; i++) values[i] = rand()
  geo.setAttribute('seed', new T.InstancedBufferAttribute(values, 4))
  geo.instanceCount = count
  return geo
}
