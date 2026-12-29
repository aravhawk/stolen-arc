import * as T from 'three'
import { structure } from '../geometry/aircraft'
import type { Kind } from '../sim/encounter'
import { brushedAlloy, projectMetal } from './alloy'
import { crewMember } from './crew'
import { lights } from './yard'

const nav = lights(0xffffff, 3.6)
function buildAirframe(kind: Kind | 'wreck') {
  const g = new T.Group()
  g.name = kind
  const airframe = brushedAlloy()
  const { body, lamps, rotor, distant, spans, exposure } = structure(kind)
  if (spans) g.userData.spans = spans
  if (rotor) {
    if (!rotor.hasAttribute('state')) projectMetal(rotor, 'rotor')
    const blades = new T.Mesh(rotor, airframe)
    blades.name = 'compressor'
    g.add(blades)
  }
  if (!body.hasAttribute('state')) projectMetal(body, kind, exposure)
  g.add(new T.Mesh(body, airframe), new T.Mesh(lamps, nav))
  if (distant) {
    if (!distant.hasAttribute('state')) projectMetal(distant, kind)
    const low = new T.Mesh(distant, airframe)
    low.visible = false
    g.add(low)
  }
  return g
}

export function aircraft(kind: Kind | 'pod' | 'chute' | 'wreck') {
  return kind === 'pod' || kind === 'chute' ? crewMember() : buildAirframe(kind)
}
