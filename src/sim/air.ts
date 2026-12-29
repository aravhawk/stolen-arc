// Hydrostatic air with the standard tropospheric lapse rate, continued
// isothermally above 11 km. Keep a single atmosphere for all instruments,
// aerodynamic trim, scoring, sound propagation and the visible shock.
const T0 = 288.15
const lapse = 0.0065
const gas = 287.05
const gamma = 1.4
const tropopause = 11000

function kelvin(altitude: number) {
  return T0 - lapse * Math.min(tropopause, Math.max(0, altitude))
}

export function density(altitude: number) {
  const t = kelvin(altitude)
  const rho = 1.225 * (t / T0) ** (9.80665 / (gas * lapse) - 1)
  if (altitude <= tropopause) return rho
  return rho * Math.exp((-9.80665 * (altitude - tropopause)) / (gas * t))
}

export function soundSpeed(altitude: number) {
  return Math.sqrt(gamma * gas * kelvin(altitude))
}

// The Mach angle tends to a plane at M = 1. Keep a finite depth through
// the transonic band where the condensation front is a curved shell.
export function shockSlope(mach: number) {
  const sine = 1 / Math.max(mach, 1.025)
  return { sine, cosine: Math.sqrt(1 - sine * sine) }
}
