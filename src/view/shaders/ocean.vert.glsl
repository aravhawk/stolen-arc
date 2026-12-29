uniform float clock, alt, tide;
uniform vec4 channel;
uniform int landingSite;
uniform vec2 drift;
uniform vec4 swell[3];
uniform float phase[3];
uniform vec4 tracks[2];
#include <entry_profile>
varying vec3 water, normalWave;
varying float crest;
varying vec2 rest;

#include <stem>
#include <fields>
// Horizontal Gerstner displacement as well as elevation. The swell
// normals are reconstructed per fragment beyond the resolved grid.
void wave(vec2 d,float k,float steep,float shift,inout vec3 p,inout vec3 dx,inout vec3 dz) {
  float theta = k*dot(rest,d)+shift;
  float s = sin(theta), c = cos(theta);
  p += steep/k*vec3(d.x*c,s,d.y*c);
  vec3 slope = steep*vec3(-d.x*s,c,-d.y*s);
  dx += slope*d.x;
  dz += slope*d.y;
  crest += steep*s;
}
// The pressure depression returns its displaced volume to a raised rim.
// Differentiate that same profile for the reflected sky, including the
// dispersive surface wave leaving the edge of the cavity.
void exhaust(vec4 track,inout vec3 p,inout vec3 dx,inout vec3 dz){
  vec2 v=p.xz-track.xy;
  float r=length(v);
  float q=r/track.z, q2=q*q;
  float cavity=exp(-q2);
  float depth=.198*track.w/(.77+track.z);
  float slope=2.*q*cavity/track.z;
  float k=9.4;
  float phase=k*r-sqrt(9.81*k)*clock;
  float envelope=.058*track.w*exp(-.69*r);
  float ripple=envelope*sin(phase);
  p.y+=depth*(q2-1.)*cavity+(1.-cavity)*ripple;
  float grad=depth*slope*(2.-q2)+slope*ripple+
             (1.-cavity)*(k*envelope*cos(phase)-.69*ripple);
  vec2 rise=grad*v/max(.001,r);
  dx.y+=dot(rise,dx.xz);
  dz.y+=dot(rise,dz.xz);
}
// The first pressure pulse opens a cavity and feeds a collar of water.
// (q²-1) exp(-q²) has zero net volume. The anisotropic metric stretches
// the collar in the direction of the glancing blow.
void cavity(inout vec3 p,inout vec3 dx,inout vec3 dz) {
  float age=entry.w;
  vec2 d=p.xz-centerOfEntry();
  if(dot(d,d)>144.)return;
  vec2 rim=radiusSlope(azimuth(d));
  float width=rim.x;
  vec2 slope=ellipse(d);
  float q2=dot(d,slope)/(width*width);
  if(q2>12.)return;
  float pressure=entry.z*(1.-.54*age)*exp(-q2);
  float depth=pressure*1.23;
  p.y+=depth*(q2-1.);
  vec2 tangent=vec2(-d.y,d.x)/max(.000001,dot(d,d));
  slope-=q2*width*rim.y*tangent;
  vec2 grad=(2.*depth*(2.-q2)/(width*width))*slope;
  dx.y+=dot(grad,dx.xz);
  dz.y+=dot(grad,dz.xz);
  crest+=.23*pressure*q2;
}
void main(){
  vec3 p=position, dx=vec3(1,0,0), dz=vec3(0,0,1);
  crest=0.;
  float radius=length(p.xz);
  rest=p.xz+vec2(drift.x,-drift.y);
  float nearField=1.-smoothstep(42.,218.,radius);
  for(int i=0;i<3;i++) {
    vec4 w=swell[i];
    float resolve=1.-smoothstep(3.2,10.,radius*w.z/6.283185);
    wave(w.xy,w.z,w.w*resolve,phase[i],p,dx,dz);
  }
  dx=mix(vec3(1.,0.,0.),dx,nearField);
  dz=mix(vec3(0.,0.,1.),dz,nearField);
  float spacing=.047+.073*max(abs(p.x),abs(p.z));
  vec2 grid=log2(spacing*float(textureSize(rollers,0).x)/chart.xy);
  vec4 wind=windField(rest,grid);
  p.y+=wind.z;
  p.xz+=wind.xy*.51;
  mat2 axes=mat2(hull.z,hull.w,-hull.w,hull.z);
  vec3 wake=landingSite==0?stemWave(axes*(p.xz-hull.xy),clock):vec3(0.);
  p.y+=wake.x;
  vec2 slope=transpose(axes)*wake.yz;
  dx.y+=slope.x;
  dz.y+=slope.y;
  crest+=max(0.,wake.x)*.047;
  // Anchor the radar and jets to the orbiting surface. Only the local
  // patch at the nozzles is sheltered from the shorter wind waves.
  float coupling=1.-smoothstep(2.,11.,alt);
  p.y-=tide;
  p=mix(p,position,coupling*(1.-smoothstep(.62,10.6,radius)));
  if(tracks[0].w>0.) exhaust(tracks[0],p,dx,dz);
  if(tracks[1].w>0.) exhaust(tracks[1],p,dx,dz);
  if(entry.w>0.) cavity(p,dx,dz);
  if(channel.z>0.){
    float behind=-dot(p.xz,channel.xy);
    float width=2.+alt*.164+max(0.,behind)*.078;
    float flank=abs(dot(p.xz,vec2(-channel.y,channel.x)))-width;
    float tail=smoothstep(-16.,2.,behind)*(1.-smoothstep(32.,146.,behind));
    float bow=exp(-flank*flank*.26)-.57*exp(-flank*flank*.04);
    p.y-=channel.z*tail*bow*2.3;
  }
  p.y-=alt;
  water=p;
  normalWave=normalize(cross(dz,dx));
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
