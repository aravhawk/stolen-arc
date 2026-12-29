import type { Kind } from '../sim/encounter'
import { ordnance } from './airframe'
import { gunship, turret } from './gunship'
import { interceptor } from './interceptor'
import { turbine, wreck } from './turbine'
import { Yard } from './yard'

type Model = Kind | 'wreck'

function fabricate(kind: Model) {
  const body = new Yard(),
    lamp = new Yard()
  let spans: number[] | undefined
  let rotor, distant
  if (kind === 'core') spans = gunship(body, lamp)
  else if (kind === 'turret') turret(body, lamp)
  else if (kind === 'turbine') {
    const fan = new Yard()
    turbine(body, lamp, fan)
    rotor = fan.geometry()
  } else if (kind === 'drone') {
    spans = interceptor(body, lamp)
    const low = new Yard()
    interceptor(low, new Yard(), true)
    distant = low.geometry()
  } else if (kind === 'wreck') wreck(body, lamp)
  else spans = ordnance(body, lamp)
  return { body: body.geometry(), lamps: lamp.geometry(), rotor, distant, spans, exposure: body.exposure }
}

// Local positions and indices are shared by the renderer and flight
// solver. Articulation, damage and materials live on the individual rigs.
const models: Partial<Record<Model, ReturnType<typeof fabricate>>> = {}
export function structure(kind: Model) {
  return (models[kind] ??= fabricate(kind))
}
