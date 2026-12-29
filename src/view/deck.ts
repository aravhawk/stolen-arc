import type { DeckSignals } from './signals'
import type { Station } from '../sim/footprint'
import type { RecoveryLight } from './flood'
import type { Pilot } from './pilot'
import { downwash } from './downwash'
import { skidHeat } from './skid'
import * as T from 'three'
import lashing from './shaders/lashing.glsl?raw'
import fragmentShader from './shaders/deck.glsl?raw'
import { moorings } from './squadron'
import { maskSurface, stencil } from './stencil'
import { wires } from './arresting'
import { paintLaunchLanes, track } from './catapult'
import type { wetReflection } from './reflection'
import type { Plan } from './yard'

function paint(plan: Plan) {
  const ctx = maskSurface(1024, 4096)
  ctx.scale(1024 / 84, 4096 / 324)
  ctx.translate(42, 249)
  ctx.fillStyle = ctx.strokeStyle = '#e3e1d6'
  ctx.lineWidth = 0.13
  const line = (x: number, z: number, end: number, to: number) => {
    ctx.beginPath()
    ctx.moveTo(x, z)
    ctx.lineTo(end, to)
    ctx.stroke()
  }
  ctx.setLineDash([3.2, 3.6])
  ctx.lineWidth = 0.32
  line(0, 68, 0, 13)
  line(0, -13, 0, -32.1)
  line(0, -45.8, 0, -195)
  line(0, -206, 0, -229)
  ctx.setLineDash([])
  ctx.textAlign = 'center'
  stencil(ctx, 7, 0, -38.5, 9.5)
  stencil(ctx, 7, 0, -200.5, 5.5)
  ctx.lineWidth = 0.14
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    ctx.fillStyle = '#d3d4ce'
    for (let j = 0; j < 4; j++) ctx.fillRect(2.4 + j * 2.3, 23, 0.71, 8)
    ctx.lineWidth = 0.16
    for (let i = -200; i <= 56; i += 12) {
      line(15.5, i, 27, i)
      ctx.fillRect(23, i - 0.32, 0.53, 0.61)
    }
    ctx.strokeStyle = '#ecc174'
    line(9.51, 64, 9.51, 22)
    line(12, 16, 12, -212)
    ctx.strokeStyle = '#e4e0ce'
    for (let j = 0; j < 18; j++) {
      line(25.5, 32 - j * 1.27, 27, 31.05 - j * 1.27)
    }
    ctx.restore()
  }
  ctx.strokeStyle = '#e2ad62'
  ctx.lineWidth = 0.37
  line(-11, 19, -11, -83)
  line(-11, -83, -26, -149)
  line(-26, -149, -26, -202)
  ctx.fillStyle = '#d9d9d0'
  ctx.font = 'bold 2.6px Arial'
  ctx.fillText('F O U L   L I N E', -5, 45)
  for (const z of [-16, -26, -57, -82]) {
    ctx.fillRect(-11.87, z, 23.74, 0.23)
    for (let j = -10; j < 10; j++) ctx.fillRect(j, z, 0.14, 0.48)
  }
  paintLaunchLanes(ctx, plan)
  function shadow(x: number, z: number, rx: number, rz: number, strength: number) {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(rx, rz)
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    shade.addColorStop(0, 'rgba(0,0,0,' + strength + ')')
    shade.addColorStop(0.62, 'rgba(0,0,0,' + strength * 0.43 + ')')
    shade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = shade
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  shadow(24, -81, 14, 33, 1)
  for (const z of wires) {
    shadow(0, z, 18.3, 0.206, 0.56)
    for (const side of [-1, 1]) shadow(side * 13.82, z, 1.36, 0.88, 1)
  }
  for (const [x, z, turn] of moorings) {
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(-turn)
    shadow(0, 0, 3.86, 11, 0.91)
    shadow(0, -2, 6.97, 5.47, 0.89)
    shadow(0, 4.45, 0.67, 0.59, 1)
    for (const side of [-1, 1]) {
      shadow(1.67 * side, -1.9, 0.74, 1.01, 1)
      shadow(0.86 * side, -6, 2.37, 3.84, 0.58)
    }
    ctx.restore()
  }
  return texture(ctx)
}

function padPaint(paint: (ctx: CanvasRenderingContext2D) => void) {
  const ctx = maskSurface(1024, 1024)
  ctx.translate(512, 512)
  ctx.scale(16, 16)
  paint(ctx)
  return texture(ctx)
}

function texture(ctx: CanvasRenderingContext2D) {
  const tex = new T.CanvasTexture(ctx.canvas)
  tex.flipY = false
  tex.anisotropy = 8
  return tex
}

export function landingDeck(
  parent: T.Group,
  plan: Plan,
  reflection: ReturnType<typeof wetReflection>,
  pilot: Pilot,
  projector: RecoveryLight,
  signals: DeckSignals['shared'],
  grain: T.DataTexture,
  stencil?: (ctx: CanvasRenderingContext2D) => void,
) {
  const polygon = plan.map(([x, z]) => new T.Vector2(x, z))
  const g = new T.BufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      plan.flatMap(([x, z]) => [x, 0, z]),
      3,
    ),
  )
  g.setIndex(T.ShapeUtils.triangulateShape(polygon, []).flat())
  const wash = downwash(parent, grain, pilot)
  const uniforms = {
    ...reflection.uniforms,
    ...projector.common,
    ...wash.uniforms,
    stripes: { value: stencil ? padPaint(stencil) : paint(plan) },
    rail: { value: new T.Vector4(track.offset, track.starboard, track.port, track.length) },
    ...signals,
    pilot: { value: new T.Vector3() },
    skid: { value: 0 },
    storm: { value: 0 },
  }
  parent.add(
    new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms,
        side: T.DoubleSide,
        defines: stencil ? { HELIPAD: 1 } : {},
        fragmentShader: fragmentShader.replace('#include <lashing>', lashing),
        vertexShader: `
    varying vec2 local;
    varying vec4 reflectionUV;
    uniform mat4 mirrorProjection;
    varying vec3 sight,localSight;
    varying vec3 deckNormal;
    void main(){
      local=position.xz;
      vec4 world=modelMatrix*vec4(position,1.);
      sight=cameraPosition-world.xyz;
      localSight=sight*mat3(modelMatrix);
      reflectionUV=mirrorProjection*world;
      deckNormal=mat3(modelMatrix)*vec3(0.,1.,0.);
      gl_Position=projectionMatrix*viewMatrix*world;
      #include <deck_project>
    }`,
      }),
    ),
  )
  return (
    time: number,
    { x, aft }: Station,
    clearance: number,
    radius: number,
    thrust: number,
    flash: number,
    age: number,
    tint: T.Color,
    density: number,
    impactSpeed: number,
  ) => {
    uniforms.clock.value = time
    uniforms.pilot.value.set(x, aft, clearance)
    uniforms.zone.value.set(radius, +(Math.hypot(x, aft) <= radius && clearance < 35))
    uniforms.skid.value = skidHeat(impactSpeed, age)
    wash.update(time, clearance, thrust, age, tint, density)
    uniforms.storm.value = flash
  }
}
