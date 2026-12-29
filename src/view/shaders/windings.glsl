// Each half of the housing carries sixteen insulated contacts. The two
// sides run in parallel, bottom to top, as the beam capacitor recharges.
float commutatorLight(float x, float h, float across, float charge) {
  float sector = 16. * (.5 + atan(h, x) / 3.14159265);
  float lit = step(min(15., floor(sector)) + .5, charge * 16.);

  // Integrate the dark part of the pitch across a pixel. Once the teeth
  // are too small to resolve, the remaining area conducts uniformly.
  float span = max(.001, fwidth(sector));
  vec2 ends = sector + vec2(-.5, .5) * span;
  vec2 dark = .085 * floor(ends) + min(fract(ends), .085);
  float tooth = 1. - (dark.y - dark.x) / span;
  tooth = mix(tooth, .915, smoothstep(.24, .75, span));

  // A 1 mm filament occupies 28 percent of the 3.6 mm ceramic channel.
  float footprint = max(fwidth(across), .001);
  vec2 cut = clamp(across - .5 + vec2(-.5, .5) * footprint, -.14, .14);
  float line = mix((cut.y - cut.x) / footprint, .28, smoothstep(.52, 1., footprint));
  return .91 * line * (.18 + tooth * (.07 + 1.93 * lit));
}

// Damped radial spill from the two guides into the inside of the cone.
vec3 guideSpill(float x,float h) {
  float d = length(vec2(x,h)) - .0274;
  float field = .000108 / (.000108 + d*d);
  return vec3(.013,.59,1.76) * field*field;
}
