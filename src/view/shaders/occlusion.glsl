uniform sampler2D depthTex;
uniform vec2 pixel, extent, depthRange;
varying vec2 screen;

float random(vec2 p) {
  return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}
float rangeAt(vec2 p) {
  return depthRange.x / (1.-depthRange.y*texture2D(depthTex,p).r);
}
vec3 unproject(vec2 p) {
  return vec3((2.*p-1.)*extent,-1.)*rangeAt(p);
}
// Take the shallower gradient on each axis so silhouettes don't darken
// the sky. The kernel size is in metres, independent of camera focal length.
vec3 slope(vec3 p, vec2 d) {
  vec3 a=unproject(screen+d)-p;
  vec3 b=p-unproject(screen-d);
  return abs(a.z)<abs(b.z)?a:b;
}
void main() {
  float noise=random(gl_FragCoord.xy);
  vec3 p=unproject(screen);
  if(p.z <= -12.) { gl_FragColor=vec4(1.); return; }
  vec3 N=normalize(cross(slope(p,vec2(pixel.x,0.)),slope(p,vec2(0.,pixel.y))));
  vec2 radius=.071/(-p.z*extent);
  float ao=0.;
  vec2 dir=vec2(cos(noise*6.283),sin(noise*6.283));
  for(int j=0;j<14;j++){
    dir=mat2(-.737,-.676,.676,-.737)*dir;
    float f=(float(j)+1.)*.0714;
    vec2 stepPx=round(dir*radius*(.035+f*f)/pixel);
    vec3 d=unproject(screen+stepPx*pixel)-p;
    float l=length(d);
    ao+=max(0.,dot(d,N)/max(.0001,l)-.081)*(1.-smoothstep(.01,.19,l));
  }
  float visibility=mix(max(.30,1.-ao*.265),1.,smoothstep(5.,12.,-p.z));
  // Pack the metric depth at sub-millimetre resolution. The filter
  // should never blend the edge of a plate into the deck behind it.
  float depth=-p.z*(255./12.);
  gl_FragColor=vec4(visibility,floor(depth)/255.,fract(depth),max(0.,N.z));
}
