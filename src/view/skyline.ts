import * as T from 'three'
import { grade, skylineModel } from '../geometry/skyline'
import { reflectOnDeck } from './reflection'
import type { DeckSignals } from './signals'
import { lights } from './yard'
import vertexShader from './shaders/skyline.vert.glsl?raw'
import fragmentShader from './shaders/skyline.frag.glsl?raw'

export function skyline(parent: T.Group, signals: DeckSignals) {
  const { parts, beacons } = skylineModel()
  for (const light of beacons) signals.lens(...light)
  const uniforms = {
    clock: { value: 0 },
    flash: { value: 0 },
    streetLevel: { value: grade },
    impact: { value: 0 },
  }
  const glass = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader })
  const upper = new T.Mesh(parts.crowns, glass)
  parent.add(new T.Mesh(parts.below, glass), upper)
  reflectOnDeck(upper)
  const masonry = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    vertexColors: true,
    defines: { STREETS: 1 },
  })
  const masts = new T.Mesh(parts.masts, masonry)
  parent.add(new T.Mesh(parts.shore, masonry), new T.Mesh(parts.lamps, lights(0xffffff, 1.27)), masts)
  reflectOnDeck(masts)
  return (time: number, flash: number, impact: boolean) => {
    uniforms.impact.value = Number(impact)
    uniforms.clock.value = time
    uniforms.flash.value = flash
  }
}
