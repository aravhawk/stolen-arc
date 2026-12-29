import { theatres, type Run, type LandingSite } from './campaign'

// All heights are above mean sea level. Steering, impact and the projected
// contact point share the same chart, even when only the site changes.
export const sites = [
  { name: 'Carrier', datum: 14, inset: 0, approach: [13, -20], drill: [14, -7], brief: 'Read the swell' },
  {
    name: 'Rooftop',
    datum: 268,
    inset: 2,
    approach: [-15, 12],
    drill: [-13, 9],
    brief: 'Counter the crosswind',
  },
  {
    name: 'Ocean rig',
    datum: 48,
    inset: 3,
    approach: [12, -11],
    drill: [10, -10],
    brief: 'Trim for the small pad',
  },
] as const

export function radius({ site = 0, theatre }: Pick<Run, 'site' | 'theatre'>) {
  return Math.max(4, theatres[theatre].radius - sites[site].inset)
}

export const siteName = (site: LandingSite = 0) => sites[site].name
export function missionName({ site = 0, theatre }: Pick<Run, 'site' | 'theatre'>) {
  const route = theatres[theatre]
  return (site && route.sites?.[site]?.name) || route.name
}
