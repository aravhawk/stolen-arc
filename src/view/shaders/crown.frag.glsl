uniform sampler2D grain;
varying vec4 color;
varying vec2 corner;
varying vec3 cloud;
void main(){
  float d=dot(corner,corner);
  float a=1.-smoothstep(.1,1.,d);
  if(cloud.z>0.){
    vec2 uv=(cloud.xy+corner*cloud.z)/256.;
    vec2 low=texture2D(grain,uv).rg;
    vec2 high=texture2D(grain,uv*3.81+.066*low).rg;
    float n=dot(low,vec2(.35,.27))+dot(high,vec2(.21,.17));
    a*=smoothstep(.33,.66,n-.2*d);
  }
  gl_FragColor=vec4(color.rgb,color.a*a);
}
