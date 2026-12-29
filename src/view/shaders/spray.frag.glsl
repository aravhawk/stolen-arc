uniform sampler2D grain;
varying vec4 ink;
varying vec2 st;
varying vec3 cloud;
void main(){
  vec2 p=st*2.-1.;
  float soft=exp(-dot(p,p)*4.);
  if(cloud.z>0.){
    vec2 uv=(cloud.xy+p*cloud.z*vec2(1.85,.96))/256.;
    float n=.51*texture2D(grain,uv).r+.31*texture2D(grain,uv*3.5).r+.18*texture2D(grain,uv*8.3).r;
    soft*=smoothstep(.21,.717,n);
  } else {
    soft=exp(-p.y*p.y*4.7)*(1.-smoothstep(.1,1.,abs(p.x)));
  }
  gl_FragColor=vec4(ink.rgb,ink.a*soft);
}
