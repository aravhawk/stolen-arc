uniform float elapsed, impulse, exposure;
uniform vec2 carry;
attribute vec4 seed;
varying vec4 color;
varying vec2 corner;
varying vec3 cloud;

#include <atomize>
#include <entry_profile>

// The collapsing air cavity drives a central jet after a much faster
// expanding curtain. Narrow corrugations peel the curtain into fingers.
void main(){
  corner=position.xy*2.;
  if(elapsed==0.) {
    atomize();
    return;
  }
  float angle=6.2831853*seed.x;
  vec2 radial=vec2(cos(angle),sin(angle));
  float gate=sin(angle*11.+sin(7.*angle)*1.2)*.54+.46*sin(19.*angle+1.4);
  float finger=smoothstep(-.6,.94,gate);
  // One in five particles shears off the collapsing rim. Vary the
  // departure angle with the same fingers as the main curtain.
  if(gl_InstanceID%5==0) {
    float slope=dot(radial,ellipse(radial));
    float width=radiusSlope(angle).x*inversesqrt(slope);
    float t=elapsed*seed.y*.86;
    float throwSpeed=(.86+finger*2.13+seed.z*2.4)*impulse;
    float rise=(throwSpeed+impulse)*t-4.905*t*t;
    vec2 d=radial*(width*(1.172+.19*seed.w)+throwSpeed*t*.85);
    d+=centerOfEntry()+entry.xy*t*.13;
    vec3 p=vec3(d.x,rise+.117*impulse,d.y);
    vec4 eye=modelViewMatrix*vec4(p,1.);
    vec3 vel=vec3(radial.x*throwSpeed,throwSpeed+impulse-9.81*t,radial.y*throwSpeed);
    vec3 v=mat3(modelViewMatrix)*vel;
    vec2 axis=normalize(v.xy+vec2(.0001));
    float diameter=.004+.014*seed.z;
    bool mist=seed.w<.329;
    if(mist) diameter=(.042+.095*seed.z+.246*t)*(.49+.51*impulse);
    eye.xy+=vec2(axis.y,-axis.x)*corner.x*diameter+axis*corner.y*(diameter*1.42+length(v)*.004);
    cloud=vec3(seed.xw*256.,mist?8.+9.*seed.z:0.);
    float light=.13+.61*seed.y+.23*dot(radial,vec2(-.8,-.6));
    vec3 tint=mix(vec3(.16,.316,.381),vec3(.96,1.08,1.135),light);
    float alpha=(mist?.344:.92)*(1.-smoothstep(.39,1.1,seed.y))*(.38+.62*finger);
    color=vec4(tint*exposure,alpha);
    gl_Position=projectionMatrix*eye;
    return;
  }
  float speed=.47+.50*finger+.18*seed.y;
  bool jet=seed.z<.21;
  bool fine=seed.w>.205;
  float delay=jet?.134+seed.y*.204:seed.y*.319;
  float age=elapsed-delay;
  if(age<=0.){gl_Position=vec4(0.,0.,2.,1.);return;}
  float drag=fine?1.3:.78;
  float decay=exp(-age*drag);
  float path=(1.-decay)/drag;
  float band=jet?seed.z/.21:(seed.z-.21)/.79;
  float elevation=jet?1.56-.31*band:.19+band*(.57+.51*finger);
  float launch=impulse*speed*(jet?25.:18.8)*(fine?1.11:.92);
  vec2 horizontal=radial*(.692*launch*cos(elevation))+carry;
  float rise=launch*sin(elevation)+9.81/drag;
  vec3 v=vec3(horizontal.x*decay,rise*decay-9.81/drag,horizontal.y*decay);
  vec2 spread=radial*(jet?.08:.31)+horizontal*path;
  vec3 p=vec3(spread.x,rise*path-9.81*age/drag,spread.y);
  vec4 eye=modelViewMatrix*vec4(p,1.);
  vec3 flow=mat3(modelViewMatrix)*v;
  vec2 axis=normalize(flow.xy+vec2(.0001));
  vec2 width=vec2(axis.y,-axis.x);
  float distanceFade=smoothstep(-.13,.26,p.y)*smoothstep(.0,.042,age);
  float radius=.0035+.0105*seed.w*seed.w;
  float alpha=.43+.43*seed.y;
  float extent=radius+length(flow.xy)*(.0007+.0023*seed.z);
  float scatter=0.;
  if(!fine){
    radius=(.059+.21*seed.w/.205+age*.324)*impulse;
    extent=radius*(1.72+seed.z);
    alpha=.58-.29*seed.y;
    scatter=5.+11.*seed.y;
  }
  eye.xy+=width*corner.x*radius+axis*corner.y*extent;
  cloud=vec3(seed.xy*256.,scatter);
  float rim=.5+.5*dot(radial,vec2(-.91,-.414));
  float front=dot(radial,normalize(cameraPosition.xz+vec2(.0001)));
  float shadow=mix(1.,.39,smoothstep(-.1,.85,front)*(1.-.39*finger));
  float light=smoothstep(.07,4.5,p.y)*.69+.31*rim;
  light+=.17*(1.-smoothstep(0.,1.2,p.y));
  vec3 white=mix(vec3(.033,.116,.146),vec3(.94,1.08,1.28),light);
  white*=fine?1.11+1.02*seed.w:shadow*(.73+.38*seed.z);
  color=vec4(white*exposure,alpha*distanceFade);
  gl_Position=projectionMatrix*eye;
}
