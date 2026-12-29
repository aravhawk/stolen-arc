// The strike lights a ring around the cold injector. The dark centre
// and the pilot pin persist until there is mass flow through the valve.
vec3 nozzleLight(vec3 port, inout vec3 plate) {
  vec2 p=port.xy;
  float r=length(p);
  float width=max(length(dFdx(p)),length(dFdy(p)));
  float aa=max(.024,width*.68);
  float gap=r-.729;
  float annular=1.-smoothstep(.079-aa,.089+aa,abs(gap));
  float pin=1.-smoothstep(.026-aa,.084+aa,r);
  float casing=1.-smoothstep(.075-aa,.104+aa,abs(r-.402));
  // The stator vanes merge into their average at flight distance.
  float phase=atan(p.y,p.x+.00001)*1.90986 + r*1.21;
  float facet=1.-smoothstep(.12,.36,abs(fract(phase)-.5));
  float slots=mix(.46,facet,1.-smoothstep(.042,.175,width))*casing;
  float edge=1.-smoothstep(.009-aa,.027+aa,abs(r-.56));
  plate=vec3(.008,.014,.021)+vec3(.21,.085,.024)*(annular+.34*slots)+vec3(.13,.164,.18)*(edge+.62*pin);
  float hot=step(.01,port.z);
  float strike=clamp((port.z-.57)*2.326,0.,1.);
  float flow=max(port.z-1.,0.);
  float halo=exp(-gap*gap*41.);
  vec3 field=vec3(.21,2.13,5.94)*halo+vec3(1.37,1.76,2.82)*annular;
  vec3 light=field*(.37+.45*strike)+vec3(.23,1.17,3.44)*pin;
  light+=vec3(.04,.22,.56)*(.023+.187*slots+.142*edge);
  vec3 spark=vec3(.1,1.6,4.09)*(halo+.44*annular)+vec3(2.56,3.97,6.4)*(annular+pin);
  vec3 plume=vec3(4.74,6.52,8.73)*(1.-smoothstep(.2,1.,r)) + vec3(.42,1.6,6.2)*halo;
  if(port.z<0.)return vec3(1.44,.232,.014)*(.51*annular+.15*halo);
  return light*hot+spark*strike+plume*flow;
}