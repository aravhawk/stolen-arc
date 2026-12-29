varying vec3 chord;
varying vec2 flux;

void main(){
  vec3 q=chord*gl_FragCoord.w;
  // Integrate the core and two scatter lobes along the segment. Adjacent
  // spans share the end falloff instead of stacking bright beads at a joint.
  vec3 d=vec3(1.19,3.45,8.);
  vec3 coverage=smoothstep(-d,d,vec3(q.y))-smoothstep(-d,d,vec3(q.y-q.z));
  vec3 energy=exp(-vec3(1.29,.112,.031)*q.x*q.x)*coverage;
  float halo=dot(energy.yz,vec2(.62,.37));
  float streamer=pow(flux.y,.34);
  vec3 radiance=vec3(.856,.912,1.)*energy.x*5.2+vec3(.316,.445,.968)*halo*(.394+.479*streamer);
  gl_FragColor=vec4(radiance,flux.x);
}
