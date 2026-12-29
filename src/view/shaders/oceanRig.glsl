// Local-space light beneath the equipment and galleries. A soft footprint
// on each floor keeps the machinery grounded as the platform rolls.
varying vec3 rigPoint;
float footprint(vec2 delta, vec2 extent) {
  return length(max(abs(delta)-extent,0.));
}
float lightPool(vec3 delta){
  return 1./(1.+dot(delta,delta));
}

vec3 topsideLight(vec3 light,vec3 paint) {
  vec3 p=rigPoint;
  float level=p.y;
  vec3 amber=vec3(1.,.385,.082);
  vec3 white=vec3(.53,.83,1.);
  float openSky=.39+.41*smoothstep(-6.,23.,level);
  vec3 spill=vec3(0.);
  // Dark contact and progressively softer shadows behind the deckhouses.
  if(level<3.) {
    float radius=1.+max(-level,0.)*.23;
    vec2 s=p.xz+vec2(-2.,-2.75);
    float d=min(footprint(s-vec2(8.,-55.),vec2(11.,10.5)),
      footprint(s-vec2(-14.28,-31.91),vec2(10.,7.)));
    d=min(d,footprint(s-vec2(19.,-34.),vec2(11.,7.4)));
    d=min(d,footprint(s-vec2(29.,-44.),vec2(5.,8.4)));
    d=min(d,footprint(s-vec2(-27.,-61.),vec2(3.4,8.1)));
    d=min(d,footprint(s-vec2(0.,-80.),vec2(24.,10.4)));
    d=min(d,abs(length(s-vec2(-31.,-33.))-1.7));
    d=min(d,abs(length(s-vec2(31.,-85.))-1.7));
    float onFloor=smoothstep(-19.,-5.,level)*(1.-smoothstep(-4.,3.,level));
    openSky*=1.-.67*onFloor*(1.-smoothstep(-.3,radius+2.1,d));
    if (level< -5.32) {
      // Most of the inter-deck receives only reflected light. Outboard
      // columns remain exposed and carry the colour down to the sea.
      float rim=max(abs(p.x)-31.5,abs(p.z+58.5)-30.);
      float under=smoothstep(-21.,-17.,level);
      openSky*=mix(1.46,mix(.37,.69,smoothstep(.6,4.,rim)),under);
      float course=mod(level+17.8,6.14);
      vec3 flood=vec3(mod(p.x+5.14,10.28)-5.14,(course-5.57)*1.4,abs(p.z+58.5)-35.5);
      spill+=lightPool(flood)*amber*under*2.;
    }
  }
  if (abs(p.x+14.28)<11.4 && abs(p.z+31.91)<8.32 && level<8.51) {
    float y=mod(level+2.,3.36);
    float x=mod(p.x+24.64,4.44)-2.22;
    float z=abs(p.z+31.91);
    openSky*=.31+.42*smoothstep(.18,1.73,y)*(1.-smoothstep(2.1,3.06,y));
    vec3 project=vec3(x*1.6,(y-2.89)*2.62,(z-7.69)*1.16);
    spill+=lightPool(project)*mix(white,amber,step(1.36,level)*step(level,4.72))*.84;
  }
  if (abs(p.x-8.)<11.8 && abs(p.z+55.)<11.3) {
    float floor=mod(level,14.16)-9.44;
    vec2 chord=abs(p.xz-vec2(8.,-55.))-vec2(8.2-.1*level);
    float spot=lightPool(vec3(chord*1.15,floor*.91));
    spill+=mix(amber,white,step(p.x,8.))*spot*1.7;
    openSky*=mix(.45,1.,smoothstep(.1,2.4,length(chord)));
    spill+=amber*.74*lightPool(vec3(chord.x*.84,(level-4.49)*1.1,(p.z+44.9)*.71));
  }
  if (p.x>4. && p.x<29. && p.z> -41. && p.z< -23.) {
    float y=level+5.;
    float edge=abs(mod(p.x-7.615,6.59)-3.295);
    float crown=smoothstep(-2.3,2.5,level);
    openSky*=.45+.51*crown;
    float power=lightPool(vec3((edge-2.8)*1.4,(y-8.61)*1.61,(p.z+26.6)*.83));
    spill+=power*white*1.48;
  }
  float distance=length(vViewPosition);
  vec3 mist=vec3(.091,.128,.163);
  vec3 outLight=light*openSky*vec3(.848,.937,1.044)+spill*(paint+.07);
  return mix(outLight,mist,1.-exp(-distance*.00144));
}
