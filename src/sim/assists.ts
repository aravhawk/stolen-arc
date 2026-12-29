// Store overrides in the input stream. Toggling a setting during a pause
// must reproduce exactly in a replay, including on a different device.
export const switches = ['freeDrift', 'shortReach', 'straightMissiles', 'preciseHits'] as const
export type Switch = (typeof switches)[number]
export type Overrides = Partial<Record<Switch | 'touchAim', boolean>>

export type Direction = {
  x: number
  z: number
  pose: number
  left: boolean
  right: boolean
  burn: boolean
  throttle?: number
  lift?: number
  roll?: number
  pitch?: number
  yaw?: number
  boost?: boolean
  ram?: boolean
}

export function steadying(i: Direction & Overrides) {
  return !(i.freeDrift || i.x || i.z || i.pose || i.left || i.right || i.burn ||
    i.throttle || i.lift || i.roll || i.pitch || i.yaw || i.boost || i.ram)
}
