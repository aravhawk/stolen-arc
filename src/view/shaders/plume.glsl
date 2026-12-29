// Integrate through a finite exhaust volume in nozzle space. Compression
// structures stand in the flow. Only the shear layer travels downstream.
varying vec3 pos;
uniform vec3 eye, tint;
uniform vec4 plane;
uniform float clock;

float lobe(float x) { return exp2(-x*x); }

vec3 intensity(vec3 p) {
  float z=max(0.,-p.y);
  float k=z/2.94;
  // The pressure fronts are fixed in the nozzle frame. The colder gas
  // convects through them and spreads out beyond the last bright cell.
  float flow=z*11.-clock*21.;
  float phase=10.76*log(1.+.303*z)+.278+.007*sin(17.*clock);
  float travel=z*14.3-clock*29.;
  float x=sin(flow*.617+1.1*sin(travel*.286)),y=cos(flow+.48*sin(travel*1.128));
  p.xz+=.061*k*(.38+.62*k)*vec2(x,y);
  float r=length(p.xz);
  float a=sin(dot(p.xz,vec2(22.,29.))+travel+1.9*x);
  float b=cos(dot(p.xz,vec2(-41.,16.))+flow*.63+2.1*y);
  float shear=(a+b)*.5;

  float fan=abs(2.*fract(phase+.5)-1.);
  float bulge=fan*(1.71-.71*fan);
  float z0=lobe(z*22.);
  float press=1.-smoothstep(.32,1.84,z);
  float cells=press*(1.-smoothstep(.24,1.48,z));
  float rim=.006+.05*bulge;
  float front=lobe((r-rim)/(.007+.005*z));
  float axis=lobe(r/(.013+.013*fan+.013*z0));
  float white=axis*press*(.036+11.2*lobe(3.38*fan)+3.65*z0)+.03*front*cells;
  vec3 hot=vec3(1.,.965,.91)*white;
  // Illumination spreads laterally downstream as the centreline cools.
  float width=(.043+.013*z+.056*k*k)*(1.+(.049+.168*k)*shear);
  float veil=lobe(r/width);
  float core=lobe((r-.047-.046*z)*68.);
  vec3 hue=mix(tint*tint,tint,.31+.205*k);
  vec3 gas=hue*(.37*veil*(1.0+.56*k*shear)+.071*core*(1.+.4*shear));
  gas+=press*(front*.45+veil*(1.-fan)*.21)*vec3(.13,.69,1.61);
  return (hot+gas)*(1.-smoothstep(.125,.97,k))/(1.+.476*z);
}
void main(){
  vec3 dir=normalize(pos-eye);
  float denom=max(.00001,dot(dir.xz,dir.xz));
  float t0=-dot(eye.xz,dir.xz)/denom;
  vec2 closest=eye.xz+t0*dir.xz;
  float halfSpan=sqrt(max(0.,.09-dot(closest,closest))/denom);
  vec2 caps=(vec2(0.,-2.94)-eye.y)/(abs(dir.y)<.0001?.0001:dir.y);
  float a=max(max(0.,min(caps.x,caps.y)),t0-halfSpan);
  float b=min(max(caps.x,caps.y),t0+halfSpan);
  float gap=dot(plane,vec4(eye,1.));
  float slope=dot(plane.xyz,dir);
  if(slope>.00001)a=max(a,-gap/slope);
  else if(slope<-.00001)b=min(b,-gap/slope);
  else if(gap<0.)discard;
  // Bound the side rays by the widest cross section they can
  // traverse. The gas is narrow at the face and expands aft.
  float zEnd=clamp(-eye.y-dir.y*(dir.y<0.?b:a),0.,2.94);
  float radius=min(.3,.146+.079*zEnd+.01*zEnd*zEnd);
  float h=sqrt(max(0.,radius*radius-dot(closest,closest))/denom);
  a=max(a,t0-h);
  b=min(b,t0+h);
  if(b<=a) discard;
  vec3 radiance=vec3(0.);
  // Concentrate samples near the axis in a side view, where the compressed
  // core can be much thinner than a uniform step through the proxy.
  float center=clamp(t0,a,b);
  float bend=.53*smoothstep(.04,.43,denom);
  // Long views down the bore cross several pressure cells.
  int steps=denom<.25?30:20;
  float ds=(b-a)/float(steps);
  for(int i=0;i<steps;i++){
    float d=a+ds*(.5+float(i))-center;
    float u=d/max(.00001,d<0.?center-a:b-center);
    float curve=bend*u*u;
    float t=center+d*(1.-bend+curve);
    radiance+=intensity(eye+dir*t)*(1.-bend+3.*curve);
  }
  gl_FragColor=vec4(radiance*ds*18.,1.);
}
