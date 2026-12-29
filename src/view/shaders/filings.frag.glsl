varying vec4 track;
varying vec3 decay;
void main(){
  vec4 ray=track*gl_FragCoord.w;
  if(ray.z<0.){
    float r=dot(ray.xy,ray.xy);
    float life=1.-ray.w;
    vec3 amber=vec3(1.,.25,.014);
    vec3 core=mix(vec3(1.,.78,.42),amber,ray.w);
    vec3 arc=core*(14.*exp(-1.1*r)+.81*exp(-.26*r))+.29*amber*exp(-.085*r);
    gl_FragColor=vec4(arc*(life*life*decay.x),1.);
    return;
  }
  // The incandescent fleck is hottest at the front. Its exposure
  // narrows into a copper trail as the shutter closes.
  float x=clamp(ray.x,0.,ray.z);
  float t=(x+.49)/(ray.z+.49);
  vec2 line=vec2(ray.x-x,ray.y);
  float r=dot(line,line);
  float end=ray.x-ray.z;
  float lead=ray.y*ray.y+.55*end*end;
  float fresh=1.-smoothstep(.0,.21,ray.w);
  vec3 brass=mix(vec3(1.,.118,.009),vec3(1.,.332,.055),t*decay.x);
  brass+=fresh*vec3(.28,.36,.48);
  vec3 white=mix(vec3(1.,.42,.116),vec3(1.,.862,.623),fresh);
  float air=exp(-lead*.11);
  vec3 head=white*(9.2*exp(-lead*1.17)+.26*air);
  vec3 halo=brass*(.055*air+.214*exp(-r*.19));
  float tip=(.144+t*1.26)*exp(-r*(3.52-1.76*t));
  vec3 hot=(head+halo)*(.43+.715*decay.z);
  vec3 trail=brass*tip*(.82+2.85*decay.z);
  gl_FragColor=vec4((hot+trail)*decay.x*decay.y,1.);
}
