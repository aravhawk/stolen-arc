// Wet non-skid, driven radially by the exhaust stagnation pressure. The
// fine mist loses horizontal speed faster than the ballistic drops.
uniform vec4 ports[4];
uniform float cutoff, sprayTime;
uniform vec3 jetTint;
attribute vec4 seed;
varying vec2 st;
varying vec4 ink;
varying vec3 cloud;
void main() {
  // One pair in eight follows the trim jet on its side.
  int port = gl_InstanceID % 2;
  if(gl_InstanceID % 16 < 2 && ports[port+2].w>0.)port+=2;
  vec4 jet = ports[port];
  float vapor = step(.86,seed.w);
  float after = max(0.,cutoff);
  float fuel = sqrt(jet.w);
  float phase = 6.2831853*seed.x;
  vec2 ray = vec2(cos(phase),sin(phase));
  float lift=(1.03+2.82*seed.z*seed.z)*(.39+.61*fuel);
  float life = mix(lift*.204,.67+.45*seed.z,vapor);
  float age=life*fract((sprayTime-after)/life+seed.y)+after;
  float k=age/life;
  float drag = mix(2.2,4.7,vapor);
  float horizontal=(6.+10.*seed.w+1.7*sin(phase*7.))*(.44+.56*fuel);
  float r = .079+.095*jet.z+horizontal*(1.-exp(-age*drag))/drag;
  float up = lift*age-4.905*age*age;
  up=mix(up,(.24+.44*seed.w)*sin(3.141593*k)+.17*k,vapor);
  vec2 drift = vec2(1.08,1.51)*age*age;
  vec3 p = vec3(jet.x+ray.x*r+drift.x,.022+up,jet.y+ray.y*r+drift.y);
  vec4 camera = modelViewMatrix*vec4(p,1.);
  float fade=clamp((1.-k)*4.,0.,1.)*smoothstep(0.,.044,k);
  float opacity=fade*fuel;
  vec3 brightness=mix(vec3(.87,.955,1.),vec3(.39,.535,.662),vapor);
  brightness+=jetTint*(1.6-.8*vapor)*exp(-r*.78-after*14.);
  st=uv;
  if(vapor>.5) {
    float size=(.65+1.55*k)*(.62+.38*seed.z);
    camera.xy+=position.xy*vec2(1.57,.71)*size;
    cloud=vec3(seed.xy*81.+vec2(-.32,.05)*age,size);
    opacity*=.147*(1.-.44*k);
  } else {
    vec2 v=ray*horizontal*exp(-age*drag);
    vec3 flight=mat3(modelViewMatrix)*vec3(v.x,lift-9.81*age,v.y);
    vec2 tangent=flight.xy*camera.z-camera.xy*flight.z;
    tangent/=max(.00001,length(tangent));
    float radius=max(.0039+.0056*seed.w,-camera.z*.00083);
    camera.xy+=tangent*position.x*clamp(length(flight)*.008,.017,.117)+
      vec2(tangent.y,-tangent.x)*position.y*radius*2.;
    opacity*=.66+.33*seed.z;
    cloud=vec3(0.);
  }
  opacity*=smoothstep(.7,2.85,-camera.z)*exp(-after*1.45);
  ink=vec4(brightness,opacity);
  gl_Position = opacity>.001 ? projectionMatrix*camera : vec4(2.,2.,2.,1.);
}
