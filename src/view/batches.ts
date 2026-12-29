import * as T from 'three'

// A batch rebuilds its contiguous prefix on every tick. A hidden or
// culled frame may still have a pending range when the next one arrives.
export function writePrefix(buffer: T.BufferAttribute, count: number) {
  buffer.clearUpdateRanges()
  if (!count) return
  buffer.addUpdateRange(0, count * buffer.itemSize)
  buffer.needsUpdate = true
}

export function coloredBatch(mesh: T.InstancedMesh) {
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.setColorAt(0, new T.Color())
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  return (count: number) => {
    mesh.count = count
    mesh.visible = count > 0
    writePrefix(mesh.instanceMatrix, count)
    writePrefix(mesh.instanceColor!, count)
  }
}
