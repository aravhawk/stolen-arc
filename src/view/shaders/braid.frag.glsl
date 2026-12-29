varying vec3 cable;
varying vec3 irradiance;
// Integrate the round section over the pixel before blending into the
// scene. A four-millimetre cable narrows to a fraction of a sample.
void main(){
  float pixel=max(.000001,length(vec2(dFdx(cable.x),dFdy(cable.x))));
  float s=pixel*.84;
  float coverage=smoothstep(-s,s,cable.x+cable.y)-smoothstep(-s,s,cable.x-cable.y);
  float roll=clamp(abs(cable.x)/max(cable.y,pixel),0.,1.);
  float soft=1.-.7*smoothstep(0.,1.,roll);
  vec3 base=mix(vec3(.416,.461,.526),vec3(.92,.41,.13),min(1.,abs(cable.z)));
  gl_FragColor=vec4(base*soft*min(irradiance,vec3(1.71)),coverage);
}
