// Shared dimensions in metres. The flight solver, lock envelope and
// renderer refer to the same local stations and surface endpoints.
export const stations = { turbine: { x: 28, h: 1 }, turret: { x: 12, h: -6 } } as const
export type Station = keyof typeof stations
export const barrel = 8.12
export const droneNose = 3.79
