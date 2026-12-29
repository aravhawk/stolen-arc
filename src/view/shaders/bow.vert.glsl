// Relative wind carries the fine fraction down the hull while the heavier
// spray follows a ballistic arc. Sample the moving sea at the release point.
uniform float clock,alt,theatre,flash;
uniform vec4 swell[3];
#include <stem>
uniform float phase[3];
uniform vec2 drift;
attribute vec4 seed;
varying vec2 st;
varying vec4 ink;
varying vec3 cloud;

void main() {
  float side = gl_InstanceID%2==0 ? 1. : -1.;
  float run = 4.+285.*pow(seed.x,1.6);
  float bow = exp(-.013*run);
  float width=beam(run);
  mat2 sea = mat2(hull.z,-hull.w,hull.w,hull.z);
  vec2 release = hull.xy+sea*vec2(side*(width+.23),run-240.);
  float vapor=step(.778,seed.w);
  float lift=(2.4+6.6*seed.z)*(.94+.83*bow);
  float life=mix(.204*lift,1.1+1.4*seed.z,vapor);
  float k=fract(clock/life+seed.y),age=k*life;
  vec2 rest=release+vec2(drift.x,-drift.y);
  float h=0.;
  float speed=0.;
  for (int i=0; i<3;i++){
    vec4 w=swell[i];
    float omega=sqrt(9.81*w.z);
    float theta=w.z*dot(w.xy,rest)+phase[i]+omega*age;
    h+=w.w/w.z*sin(theta);
    speed-=w.w/w.z*omega*cos(theta);
  }
  float t=clock-age;
  vec3 front=stemWave(vec2(width,run-240.),t);
  float strike=sin(run*.31-t*2.13)+.54*cos(.57*run-t*6.418+seed.w);
  float impact=clamp(.38+.067*h+.19*speed+.22*strike+.18*bow,.079,1.);
  h+=front.x*.39;
  float lateral=(5.+8.5*seed.z)*(1.+.37*bow);
  float resistance=mix(.33,.74,vapor);
  float reach=(1.-exp(-age*resistance))/resistance;
  vec2 water=release+sea*vec2(side*lateral*reach,age*(8.+seed.w*6.));
  float up=mix((lift*age-4.905*age*age),sin(k*3.14159)*(1.67+4.83*bow)+.65*k,vapor);
  vec4 p=viewMatrix*vec4(water.x,h+up*(.49+.51*impact)-alt,water.y,1.);
  float opacity=smoothstep(.0,.105,k)*(1.-smoothstep(.48,.994,k))*impact;
  if(vapor>.5) {
    float size=(3.8+5.76*k+2.02*bow)*(.71+.29*seed.z);
    p.xy+=position.xy*vec2(1.29,1.28)*size;
    cloud=vec3(seed.xy*164.+vec2(-.45,.64)*age,.36*size);
    opacity*=(.168+.237*bow)*(.89+.25*strike);
  } else {
    vec2 v=sea*vec2(side*lateral*exp(-age*resistance),8.+6.*seed.w);
    vec3 delta=mat3(viewMatrix)*vec3(v.x,lift-9.81*age,v.y);
    vec2 tangent=delta.xy*p.z-p.xy*delta.z;
    tangent/=max(.0001,length(tangent));
    float radius=max(.015+seed.z*.052,min(.142,-p.z*.00069));
    p.xy+=tangent*position.x*length(delta)*.036+vec2(tangent.y,-tangent.x)*position.y*radius*2.;
    opacity*=.79+.29*seed.w;
    cloud=vec3(0.);
  }
  st=uv;
  float light=(theatre==3.?.43:1.)*(.62+.6*bow+.68*flash);
  opacity*=smoothstep(.3,2.,-p.z)*(1.-smoothstep(325.,615.,-p.z));
  ink=vec4(mix(vec3(.8,.886,.981),vec3(.34,.48,.595),vapor)*light,opacity);
  gl_Position=opacity>.001?projectionMatrix*p:vec4(2.,2.,2.,1.);
}
