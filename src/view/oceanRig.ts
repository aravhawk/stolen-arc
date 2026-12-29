import * as T from 'three'
import { rigModel } from '../geometry/oceanRig'
import topsideLight from './shaders/oceanRig.glsl?raw'
import { hoists, vents, pipes } from './derrick'
import { reflectOnDeck } from './reflection'
import type { DeckSignals } from './signals'
import { stencil } from './stencil'
import { outline, shipSteel } from './yard'
// The touchdown ring and nonskid wear are supplied by the deck shader.
// Keep the obstacle-free sector clear, with the deck size on the
// approach axis and slip-resistant hatched escape paths on the flanks.
export function paintRig(c: CanvasRenderingContext2D) {
  c.save()
  c.lineJoin = 'bevel'
  c.strokeStyle = '#fff7de'
  c.lineWidth = 0.38
  c.beginPath()
  for (const [x, z] of outline(0, 0, 32.55, 32.55, 9.54)) c.lineTo(x, z)
  c.closePath()
  c.stroke()
  stencil(c, 34, 0, 13.14, 2.19)
  for (let i = 0; i < 8; i++) {
    c.fillStyle = '#fcb32b'
    c.fillRect(-5.79, -15.66, 11.58, 0.11)
    if (i % 2) {
      for (let j = -7; j <= 7; j++) {
        c.beginPath()
        c.moveTo(j * 0.74 - 0.47, -15.58)
        c.lineTo(j * 0.74 - 0.09, -15.58)
        c.lineTo(j * 0.74 + 0.62, -14.89)
        c.lineTo(j * 0.74 + 0.24, -14.89)
        c.fill()
      }
    } else {
      c.fillStyle = '#fff7de'
      for (const side of [-1, 1]) {
        c.fillRect(side * 4.8 - 0.12, -15.5, 0.24, 1.23)
        c.fillRect(side * 4.8 - 0.53, -14.4, 1.06, 0.23)
      }
    }
    c.rotate(Math.PI / 4)
  }
  c.restore()
}

// The pipes and the lofted plating take light in the same frame. Keep
// rigPoint local so the pools stay fixed to their lamps through heave.
function paint(material: T.MeshStandardMaterial) {
  const base = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '/ocean-rig'
  material.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer)
    shader.vertexShader =
      'varying vec3 rigPoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      #ifdef USE_INSTANCING
        rigPoint=(instanceMatrix*vec4(transformed,1.)).xyz;
      #else
        rigPoint=transformed;
      #endif
    `,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', topsideLight + '\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight=topsideLight(outgoingLight,diffuseColor.rgb);\n#include <opaque_fragment>',
      )
  }
  return material
}

// Smoke-tinted glazing carries the interior in transmission and the
// moving sky in reflection. The brightest inserts are lamp lenses.
function glazing() {
  const material = new T.MeshStandardMaterial({
    roughness: 0.174,
    metalness: 0.46,
    vertexColors: true,
    side: T.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 port;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nport=position;')
    shader.fragmentShader =
      'varying vec3 port;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 film=diffuseColor.rgb;
        float lamp=step(.79,max(max(film.r,film.g),film.b));
        vec3 eye=normalize(vViewPosition)*mat3(viewMatrix);
        // The ceiling strip moves behind the glazing as the eye descends.
        float level=port.y>9.35?(port.y-9.68)/1.91:mod(port.y+2.,3.36)-1.31;
        float interior=level-0.31*eye.y;
        float ceiling=smoothstep(.61,.86,interior);
        float bulkhead=smoothstep(.1,.21,abs(fract(port.x*.88+eye.x*.73)-.5));
        float through=(.34+.54*bulkhead)*(.51+.53*ceiling);
        outgoingLight=mix(film*through+outgoingLight*.78,film*1.37,lamp);
        #include <opaque_fragment>
      `,
      )
  }
  return material
}

export function oceanRig(parent: T.Group, signals: DeckSignals, weather: T.DataTexture) {
  const topside = new T.Group()
  parent.add(topside)
  const { parts, beacons } = rigModel()
  for (const light of beacons) signals.lens(...light)
  const { upper, lower, hoist } = parts
  const skin = paint(shipSteel()),
    stock = paint(new T.MeshStandardMaterial({ roughness: 0.53, metalness: 0.36 })),
    lamps = glazing()
  function mount({ steel, glass, fittings, stock: pieces }: typeof upper, group: T.Group) {
    const detail = new T.Mesh(fittings, skin)
    group.add(new T.Mesh(steel, skin), new T.Mesh(glass, lamps), detail)
    const lod = pipes(group, stock, pieces)
    return (height: number) => {
      detail.visible = height < 470
      lod(height)
    }
  }
  const swing = hoists(topside, hoist)
  const under = mount(lower, parent),
    over = mount(upper, topside)
  const exhaust = vents(topside, weather)
  reflectOnDeck(topside)
  return (time: number, height: number, flash: number) => {
    under(height)
    over(height)
    swing(time, height)
    exhaust(time, height, flash)
  }
}
