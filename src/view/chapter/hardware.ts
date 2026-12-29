import * as T from 'three'
import type { Point } from '../../sim/navigation'

export const iron = 0x3f4c58,
  steel = 0x97a6ad,
  black = 0x172128,
  ink = 0x091116
export const ivory = 0xe7e3d7,
  gold = 0xdd9737,
  red = 0xa6221d,
  orange = 0xe35119
export const amber = 0xffac46,
  white = 0xcfeeff,
  mint = 0x5de3bb,
  danger = 0xff3221
export const sides = [-1, 1]
export const tau = Math.PI * 2
export const smooth = (t: number, a: number, b: number) => T.MathUtils.smoothstep(t, a, b)
export const v3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export function local(p: Point, s: Point) {
  return v3(p.x - s.x, p.h - s.h, s.z - p.z)
}

const block = new T.BoxGeometry()
const post = new T.CylinderGeometry(0.5, 0.5, 1, 24)
const globe = new T.SphereGeometry(0.5, 24, 14)
const plane = new T.PlaneGeometry(1, 1)
const lit = new T.MeshBasicMaterial({ color: 0xffffff })
const painted = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.48, roughness: 0.38 })
const material = new Map<number, T.Material>()
export function finish(color: number) {
  let mat = material.get(color)
  if (!mat) {
    const lamp = color < 0
    mat = lamp ? lit.clone() : painted.clone()
    const surface = mat as T.MeshStandardMaterial
    surface.color.setHex(Math.abs(color))
    if (lamp) surface.color.multiplyScalar(3.9)
    if (!lamp && (color === steel || color === gold)) {
      surface.metalness = 0.76
      surface.roughness = 0.255
    }
    material.set(color, mat)
  }
  return mat
}
export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
export function part(
  parent: T.Object3D,
  geo: T.BufferGeometry,
  paint: number | T.Material,
  x: number,
  y: number,
  z: number,
  w = 1,
  h = 1,
  d = 1,
) {
  const m = new T.Mesh(geo, typeof paint === 'number' ? finish(paint) : paint)
  m.position.set(x, y, z)
  m.scale.set(w, h, d)
  parent.add(m)
  return m
}
export function box(
  parent: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return part(parent, block, color, x, y, z, w, h, d)
}
export function cylinder(
  parent: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
) {
  return part(parent, post, color, x, y, z, r * 2, h, r * 2)
}
export function sphere(
  parent: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  return part(parent, globe, color, x, y, z, w, h, d)
}
export function disc(
  parent: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  r: number,
  depth: number,
) {
  const m = cylinder(parent, color, x, y, z, r, depth)
  m.rotation.x = Math.PI / 2
  return m
}
export function rim(
  parent: T.Object3D,
  color: number,
  x: number,
  y: number,
  z: number,
  radius: number,
  thick: number,
  length = tau,
  angle = 0,
) {
  const g = new T.TorusGeometry(radius, thick, 8, 48, length)
  const m = part(parent, g, color, x, y, z)
  m.rotation.z = angle
  return m
}

// A bevelled engineering profile, expressed in the part's own front plane.
export function plate(parent: T.Object3D, color: number, outline: number[][], depth: number, bevel = 0.02) {
  const shape = new T.Shape(outline.map((p) => new T.Vector2(p[0], p[1])))
  const g = new T.ExtrudeGeometry(shape, {
    depth,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelEnabled: bevel > 0,
    bevelSegments: 2,
    steps: 1,
  })
  g.translate(0, 0, -depth * 0.5)
  return part(parent, g, color, 0, 0, 0)
}
const vertical = v3(0, 1, 0)
const direction = v3()
export function span(m: T.Object3D, a: T.Vector3, b: T.Vector3) {
  m.position.lerpVectors(a, b, 0.5)
  m.scale.y = Math.max(0.00001, direction.subVectors(b, a).length())
  m.quaternion.setFromUnitVectors(vertical, direction.normalize())
  return m
}
export function bar(parent: T.Object3D, color: number, from: T.Vector3, to: T.Vector3, width: number) {
  const m = box(parent, color, 0, 0, 0, width, 1, width)
  span(m, from, to)
  return m
}
export function tube(parent: T.Object3D, color: number, points: T.Vector3[], r: number) {
  const curve = new T.CatmullRomCurve3(points)
  return part(parent, new T.TubeGeometry(curve, points.length * 6, r, 8), color, 0, 0, 0)
}
const signage = new Map<string, T.MeshBasicMaterial>()
export function sign(
  parent: T.Object3D,
  value: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  color = '#e9edf0',
  ground = '',
) {
  const key = [value, color, ground].join('|')
  let mat = signage.get(key)
  if (!mat) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(180, Math.min(1536, Math.round((160 * w) / h)))
    canvas.height = 160
    const c = canvas.getContext('2d')!
    if (ground) {
      c.fillStyle = ground
      c.fillRect(0, 0, canvas.width, 160)
    }
    c.font = '820 126px "Archivo Variable",sans-serif'
    c.fillStyle = color
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(value, canvas.width / 2, 86, canvas.width * 0.96)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    mat = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.02,
      side: T.DoubleSide,
    })
    signage.set(key, mat)
  }
  return part(parent, plane, mat, x, y, z, w, h, 1)
}

// Batch fixed fasteners, panel seams and spars within one moving frame.
// Dynamic children live under separate hinges and are never flattened.
export function batch(parent: T.Object3D) {
  const buckets = new Map<string, T.Mesh[]>()
  for (const m of parent.children) {
    if (
      !(m instanceof T.Mesh) ||
      m instanceof T.InstancedMesh ||
      m.children.length ||
      ![block, post, globe].includes(m.geometry)
    )
      continue
    const key = m.geometry.uuid + (m.material.isMeshBasicMaterial ? 'L' : 'P')
    const list = buckets.get(key) ?? []
    list.push(m)
    buckets.set(key, list)
  }
  for (const list of buckets.values()) {
    if (list.length < 3) continue
    const first = list[0]
    const result = new T.InstancedMesh(
      first.geometry,
      (first.material as T.MeshBasicMaterial).isMeshBasicMaterial ? lit : painted,
      list.length,
    )
    list.forEach((m, i) => {
      m.updateMatrix()
      result.setMatrixAt(i, m.matrix)
      result.setColorAt(i, (m.material as T.MeshBasicMaterial).color)
      m.removeFromParent()
    })
    parent.add(result)
  }
}
