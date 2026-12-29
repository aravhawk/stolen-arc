// One-time GPU bake. Store 64 slices in an 8x8 atlas, with one wrapped
// border texel on each side so linear filtering never bleeds across tiles.
vec3 hash(vec3 p) {
  p=fract(p*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
}
float worley(vec3 uv,float frequency) {
  vec3 c=uv*frequency;
  vec3 i=floor(c),f=fract(c);
  float d=1.;
  for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec3 cell=vec3(float(x),float(y),float(z));
    vec3 b=cell+.075+.85*hash(mod(i+cell,frequency))-f;
    d=min(d,dot(b,b));
  }
  return 1.-sqrt(d);
}
void main(){
  vec2 tile=floor(gl_FragCoord.xy/66.);
  float z=dot(tile,vec2(1.,8.));
  vec3 p=vec3((mod(gl_FragCoord.xy,66.)-1.)/64.,z/64.);
  gl_FragColor=vec4(worley(p,4.),worley(p,8.),worley(p,16.),worley(p,32.));
}
