// Integrate the visible column of condensed droplets. The incoming ray
// uses view-space depth, so an arm or a turbine caps it at the surface.
uniform mat4 shockView;
uniform vec2 shockMist;
uniform vec3 shockSun,shockTint;

float dropletNoise(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 uv=i.xy+vec2(37.,17.)*i.z+f.xy;
  vec2 q=textureLod(airWeather,(uv+.5)/256.,0.).rg;
  return mix(q.x,q.y,f.z);
}

vec3 condense(vec3 light,vec2 uv,float limit){
  if(shockMist.x<=0.) return light;
  vec3 view=vec3((2.*uv-1.)*extent,-1.);
  // In these coordinates the Mach surface has radius equal to its
  // distance from the apex. The pressure front sits inside an oblate cap.
  vec3 origin=shockView[3].xyz;
  vec3 ray=mat3(shockView)*view;
  // Resolve the two sides of the thin inner front independently.
  // Take screen derivatives before any ray misses the fog volume.
  const float kappa=.847;
  float slope=dot(ray.xz,ray.xz)-ray.y*ray.y*kappa*kappa;
  float chord=dot(origin.xz,ray.xz)-origin.y*ray.y*kappa*kappa;
  float cap=dot(origin.xz,origin.xz)-origin.y*origin.y*kappa*kappa;
  float disc=chord*chord-slope*cap;
  vec3 wind=normalize(ray);
  float heading=smoothstep(.097,.522,abs(wind.y));
  float blur=max(.0000001,fwidth(disc))*mix(18.,3.11,heading);
  vec3 e=origin-vec3(0.,.504,0.),v=ray;
  e.y*=1.94;
  v.y*=1.94;
  float a=dot(v,v),b=dot(e,v),c=dot(e,e)-.866;
  float h=b*b-a*c;
  if(h<=0.) return light;
  float root=sqrt(h);
  float start=max(0.,(-b-root)/a), end=min(limit,(-b+root)/a);
  if(end<=start)return light;
  float steps=mix(10.,14.,detail);
  float ds=(end-start)/steps;
  vec3 at=origin+(start+ds*.5)*ray;
  float meters=length(view);
  float depthScale=ds*meters;
  vec3 stepRay=ds*ray;
  vec3 sum=vec3(0.);
  float column=0.;
  for(int i=0;i<14;i++){
    if(float(i)>=steps)break;
    vec3 p=at+float(i)*stepRay;
    float r=length(p.xz);
    float dist=r-p.y;
    if(dist<-.316 || dist>.116 || p.y<.14 || p.y>.817 || r<.218 || r>.764) continue;
    vec2 radial=p.xz/r;
    // Thin, wind-sheared filaments at the pressure jump. Broader
    // turbulent eddies in the re-expanding air behind the jump.
    vec3 q=vec3(radial.x*p.y*12.22,3.776-9.024*p.y+shockMist.y*7.,radial.y*p.y*12.22);
    q.x+=.29*cos(q.z+shockMist.y*.76);
    float band=dropletNoise(q*.6+2.5);
    float eddy=dropletNoise(q);
    float wisps=dropletNoise(q*2.11);
    float cloudlet=eddy*.629+wisps*.371;
    float incidence=abs(dot(wind.xz,radial)-wind.y);
    float trace=dropletNoise(vec3(radial*42.,(p.y-shockMist.y*1.7)*1.83));
    float grain=dropletNoise(q*6.);
    float along=p.y-.468+.153*(cloudlet-.5)+.081*(band-.5);
    float d=dist+.018+.014*(trace-.51)+.014*(cloudlet-.48);
    float run=incidence*length(stepRay);
    // Stretch a sub-step crest across the interval it occupies and
    // preserve its integral as the camera rotates through the front.
    float variance=.000078+.107*run*run;
    float edge=.0096*inversesqrt(variance)*exp2(-.74*d*d/variance);
    float distanceToFan=d+.201*p.y;
    float tail=exp2(-238.*distanceToFan*distanceToFan);
    float span=exp2(-54.*along*along);
    float crest=1.41*edge*span*(.33+1.42*grain);
    float wake=.43*tail*exp2(-63.*along*along)*smoothstep(.17,.64,cloudlet);
    float cutoff=smoothstep(.218,.369,r)*(1.-smoothstep(.58,.764,r));
    float humidity=.129+.871*smoothstep(.18,.56,band);
    float incidenceWeight=smoothstep(.025,.38,incidence);
    float cloud=crest*(.66+.31*incidenceWeight)+wake*1.58*(.039+.961*incidenceWeight);
    cloud*=cutoff*humidity*(.57+.84*trace+.45*grain)*smoothstep(.17,.695,cloudlet);
    float sun=.5+.5*dot(radial,shockSun.xz);
    vec3 diffuse=mix(vec3(.337,.416,.548),vec3(1.039,1.06,1.13),clamp(.19+.61*sun+1.59*d,0.,1.));
    float separation=(limit-start-(float(i)+.5)*ds)*meters;
    float openAir=.076+.924*smoothstep(.65,3.46,separation);
    openAir*=mix(1.13,.684,smoothstep(.28,1.13,incidence));
    cloud*=openAir*(.82+.45*incidenceWeight);
    sum+=cloud*diffuse*(.53+cloudlet+.39*edge)*mix(vec3(1.),shockTint,0.350*(.46+.54*sun));
    column+=cloud;
  }
  // The sheet of rapid expansion is very thin. Integrate the peak
  // analytically at the intersection with the Mach surface so its
  // crest doesn't crawl between the samples in the softer wake.
  if(disc>-blur && (abs(slope)>.000001 || disc>0.)){
    float q=-chord-(chord<0.?-1.:1.)*sqrt(max(0.,disc));
    vec2 hits=disc>0.?vec2(cap/q,abs(slope)>.000001?q/slope:-1.):vec2(-chord/slope);
    for(int i=0;i<2;i++){
      float t=hits[i];
      if(t<=start||t>=end)continue;
      vec3 p=origin+t*ray;
      if(p.y<.11 || p.y>.83)continue;
      vec2 radial=p.xz/(p.y*kappa);
      float cosine=abs(dot(wind.xz,radial)-wind.y*kappa);
      float f=dropletNoise(p*vec3(18.,9.,18.)-vec3(0.,5.6*shockMist.y,0.));
      float k=dropletNoise(vec3(radial*37.,p.y*3.-4.2*shockMist.y));
      float along=p.y-.473+.101*(f-.5)+.058*(k-.5);
      float tip=exp2(-38.*along*along)*smoothstep(.14,.36,p.y)*(1.-smoothstep(.523,.814,p.y));
      float glare=mix(.313,1.,heading)*(.27+.81*f)*smoothstep(.035,.40,(end-t)*meters)*smoothstep(.045,.39,(t-start)*meters);
      float rim=glare*tip*exp2(-cosine*8.4)*(.45+.96*k)*smoothstep(-blur,blur,disc)/depthScale;
      column+=rim;
      sum+=rim*vec3(.86,1.,1.183)*(.73+.28*k);
    }
  }
  // Optical depth integrated in metres, followed by single scattering.
  float weight=1.-exp(-shockMist.x*column*depthScale*1.7);
  return mix(light,sum/max(column,.00001),weight);
}
