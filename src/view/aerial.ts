import * as T from 'three'

// Only the carrier sits below the entire cloud column. Apply its optical
// depth to the opaque hull before the local rain, exhaust and vapor pass.
// The sky texture carries radiance in RGB and transmission in alpha.
const distanceFog = `
uniform sampler2D weatherColumn;
uniform float columnWeight;
varying vec3 projectedDeck;
vec3 atSeaLevel(vec3 light) {
  if(columnWeight<=0.) return light;
  vec2 coord=.5+.5*projectedDeck.xy/projectedDeck.z;
  vec4 air=texture2D(weatherColumn,coord);
  float dist=projectedDeck.z;
  float optical=exp(-max(0.,dist-313.)*.00031);
  float fade=1.-smoothstep(3870.,5260.,dist);
  return mix(light,air.rgb,(1.-air.a*optical*fade)*columnWeight);
}
`
export function aerialPerspective(ship: T.Group, sky: T.Texture) {
  const weatherColumn = { value: sky }
  const columnWeight = { value: 0 }
  const opaque = new Set<T.Material>()
  ship.traverse((object) => {
    if (object instanceof T.Mesh && !object.material.transparent) opaque.add(object.material)
  })
  for (const surface of opaque) {
    const base = surface.onBeforeCompile.bind(surface)
    const key = surface.customProgramCacheKey()
    surface.customProgramCacheKey = () => key + '/sea-level'
    surface.onBeforeCompile = (program, renderer) => {
      base(program, renderer)
      Object.assign(program.uniforms, { weatherColumn, columnWeight })
      const deck = surface instanceof T.ShaderMaterial
      const project = deck ? '#include <deck_project>' : '#include <project_vertex>'
      const lighting = deck ? '#include <deck_light>' : '#include <opaque_fragment>'
      program.vertexShader =
        'varying vec3 projectedDeck;\n' +
        program.vertexShader.replace(project, (deck ? '' : project) + '\nprojectedDeck=gl_Position.xyw;')
      program.fragmentShader =
        distanceFog +
        program.fragmentShader.replace(
          lighting,
          deck
            ? 'gl_FragColor.rgb=atSeaLevel(gl_FragColor.rgb);'
            : 'outgoingLight=atSeaLevel(outgoingLight);\n' + lighting,
        )
    }
  }
  return (level: number) => {
    columnWeight.value = T.MathUtils.smoothstep(level, 285, 407)
  }
}
