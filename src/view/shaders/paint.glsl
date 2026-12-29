// Eroded marine paint. Use object positions so streaks follow the metal
// through pitch, roll and the twelve differently oriented parked aircraft.
varying vec3 hullPoint;
varying vec3 plateNormal;
float salt(vec2 v){
  vec3 p=fract(v.xyx*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}
float scuff(vec2 uv) {
  vec2 cell=floor(uv), s=fract(uv);
  s=s*s*(3.-2.*s);
  float m=mix(mix(salt(cell),salt(cell+vec2(1.,0.)),s.x),
    mix(salt(cell+vec2(0.,1.)),salt(cell+vec2(1.,1.)),s.x),s.y);
  return mix(m,.5,smoothstep(.7,1.65,max(fwidth(uv.x),fwidth(uv.y))));
}
float seam(float k,float width) {
  float edge=abs(fract(k+.5)-.5), t=.62*fwidth(k)+.00015;
  return (1.-smoothstep(width-t,width+t,edge))*(1.-smoothstep(width*1.8,width*8.,t));
}
