// Across the streamlines the air breaks into fine conducting filaments.
// Stretch the same weather field along the flow to keep the bright edge
// and the turbulent afterglow moving together as the pilot banks.
uniform sampler2D weather;
uniform float time,energy,flash,ship;
varying vec3 coord;
float current(vec2 uv) {
  vec2 q = floor(uv), f = fract(uv);
  f=f*f*(3.-2.*f);
  return textureLod(weather,(q+f+.5)/256.,0.).x;
}
void main(){
  float d=coord.z, y=coord.y;
  vec2 p=vec2(d*4.3-time*6.,y*5.7+time*.94+coord.x*11.);
  float low=current(p);
  float medium=current(p*2.51+low*2.01);
  float fiber=current(vec2(d*11.-time*14.,y*84.+medium*2.3));
  float space=low*.51+medium*.32+fiber*.17;
  float u=d-.38+(low-.5)*.25+(medium-.5)*.086+(fiber-.5)*.026;
  float core=1.-smoothstep(.002,max(.017,fwidth(u)*1.2),abs(u));
  float fringe=1.-smoothstep(.0,.103,abs(u));
  float wave=1.-smoothstep(.0,.034,abs(u-.113+medium*.065));
  float halo=exp(-5.8*abs(u));
  float edge=smoothstep(.012,.17,d)*(1.-smoothstep(.68,1.,d));
  edge*=1.-smoothstep(.44,.99,abs(y+.055));
  float charge=smoothstep(.15,.81,space);
  float arc=(1.53*core+.32*fringe+.54*wave)*(.15+1.8*charge);
  float mist=halo*(.062+1.19*charge*charge)*(.33+fiber);
  vec3 tint=mix(vec3(.39,.66,1.),vec3(1.,.46,.103),ship);
  vec3 light=mix(tint,vec3(.93,.97,1.),.57*core)*arc+tint*tint*mist;
  gl_FragColor=vec4(light,edge*(energy*(.30-.12*ship)+.73*flash));
}
