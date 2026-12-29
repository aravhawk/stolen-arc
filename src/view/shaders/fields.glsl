uniform sampler2D rollers, ripples;
uniform vec4 chart;
vec4 crossing(sampler2D field,vec2 uv,float level,mat2 turn) {
  vec4 a=2.*textureLod(field,uv,level)-1.;
  vec4 b=2.*textureLod(field,turn*uv+vec2(.537,.173),level)-1.;
  b.xy=transpose(turn)*b.xy;
  // Preserve expected slope energy when the two trains cross.
  return .8*a+.6*b;
}
vec4 windField(vec2 p, vec2 level) {
  vec4 a=crossing(rollers,p/chart.x,level.x,mat2(.96,.28,-.28,.96));
  vec4 b=crossing(ripples,p/chart.y,level.y,mat2(.8,-.6,.6,.8));
  a.z*=chart.z;
  b.z*=chart.w;
  return a+b;
}
