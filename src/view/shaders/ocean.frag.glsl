uniform float clock, fire, shock, flash, alt, theatre;
uniform vec2 drift;
uniform vec4 cell, strike;
uniform vec4 tracks[2], channel;
#include <entry_profile>
uniform vec3 plasma;
uniform sampler2D grain, sky;
uniform vec4 swell[3];
uniform float phase[3];
varying vec2 rest;
uniform mat3 basis;
uniform vec2 view;
varying vec3 water, normalWave;
varying float crest;

vec2 chop(vec2 p) { return texture2D(grain,p/256.).rg-.5; }
float bands(vec2 p) {
  return .56*chop(p).x+.3*chop(p*2.61).y+.14*chop(p*7.03).r;
}
#include <ship_wake>
#include <fields>
// Fade unresolved phase variation into the roughness distribution of
// the water. This prevents narrow periodic highlights beating at the horizon.
float filtered(float angle){
  vec2 footprint=vec2(dFdx(angle),dFdy(angle));
  return exp(-.102*dot(footprint,footprint));
}
// Wind tears the newly aerated layer into bright edges and darker
// lenses of water. Advect it toward the stern in the hull frame. Use
// the footprint measured before branching to avoid noisy mip selection.
vec2 film(vec2 p,float footprint) {
  return textureLod(grain,p/256.,max(0.,log2(footprint))).rg-.5;
}
vec3 brokenWater(vec3 col,vec2 wp,float lens,float profile,vec2 slope,float light,float churn) {
  float range = 1.-smoothstep(.48,2.4,lens);
  if(churn*range<.003) return col;
  vec2 track=mat2(hull.z,hull.w,-hull.w,hull.z)*(wp-hull.xy);
  if(landingSite==2){
    vec2 foam=film((track+1.9*slope)*.51-clock*vec2(.13,-.23),.5*lens);
    float bubbles=film(track*1.93+foam+clock*.27,lens*1.93).r;
    float white=smoothstep(.16,.92,churn+.77*foam.y+.43*bubbles+profile*.23);
    return mix(col,vec3(.285,.392,.421)*(.54+.45*light+foam.x*.41),range*white*churn);
  }
  float run=track.y+240.;
  float flank=abs(track.x);
  float bow=1.-smoothstep(16.,218.,run);
  float lane=flank-23.-.036*run;
  vec2 current=vec2(flank-(.058+bow*.26)*run,track.y-12.14*clock);
  vec2 shear=film(current*vec2(.13,.076),.13*lens);
  current+=shear*2.14+slope*1.71;
  vec2 cell=film(current*vec2(.51,.291),.51*lens);
  vec2 vein=film((current+cell*.763)*vec2(1.47,.86),1.47*lens);
  vec2 bubbles=film(current*vec2(4.5,2.89)+vein*1.43,4.5*lens);
  float gas=.47*shear.x+.28*cell.y+.174*vein.x+.115*bubbles.y;
  float lace=1.-smoothstep(.02,.128+.057*lens,abs(gas-.026));
  float crest=profile+.53*gas+.17*vein.y;
  float flaw=.83*churn+1.17*gas+.32*cell.x+.37*crest;
  float streak=exp(-.11*abs(lane+.83*shear.y))*smoothstep(63.,118.,run)*(1.-smoothstep(274.,344.,run));
  float volume=clamp(.98*churn+streak*.243,0.,1.);
  float breakage=smoothstep(.39,1.08,flaw+.27*streak);
  float density=volume*clamp(.111+breakage*.784+.39*lace+.296*vein.x+.38*bubbles.y,0.,1.);
  vec3 wet=vec3(.005,.089,.105)*(.91+.42*gas+.25*light);
  vec3 foam=vec3(.462,.595,.654)*(.71+.44*gas+.15*lace+.24*light+.21*crest+.17*bubbles.x);
  // The overhanging flight deck occludes the sky on the inner face of
  // the bow wave. Reopen the mixing layer behind the stern.
  float shade=(1.-smoothstep(21.,48.,flank+.25*crest+shear.y*5.))*
              smoothstep(-7.,58.,run)*(1.-smoothstep(274.,338.,run));
  foam*=1.-.68*shade;
  col=mix(col,wet,.38*volume*range)*(1.-.42*shade*range);
  return mix(col,foam,range*density);
}
void main() {
  vec2 p=rest;
  float distanceToEye=length(cameraPosition-water);
  vec3 V=normalize(cameraPosition-water);
  float footprint=max(length(dFdx(p)),length(dFdy(p)));
  float hazeLod=smoothstep(1.46,31.,footprint);
  vec2 flow=mat2(.813,.582,-.582,.813)*p;
  vec2 stepA=flow*vec2(.046,.123)-clock*vec2(.092,.39);
  vec2 swellNoise=chop(stepA);
  vec2 stepB=mat2(.675,-.738,.738,.675)*flow*vec2(.171,.382)+clock*vec2(.131,-.53)+swellNoise*.81;
  vec2 stepC=flow*vec2(.49,1.74)-clock*vec2(.69,1.2)+chop(stepB)*1.01;
  vec2 capillary=chop(stepC*vec2(2.47,4.)+swellNoise)-.35*chop(stepB*2.74+clock*.14);
  float farField=smoothstep(42.,218.,length(water.xz));
  vec2 longSlope=vec2(0.);
  float swellHeight=0.;
  for(int i=0;i<3;i++) {
    vec4 w=swell[i];
    float theta=w.z*dot(w.xy,p)+phase[i];
    float energy=filtered(theta)*w.w;
    longSlope+=energy*w.xy*cos(theta);
    swellHeight+=energy*sin(theta);
  }
  vec2 level=log2(max(.001,footprint)*float(textureSize(rollers,0).x)/chart.xy);
  vec4 wind=windField(p,level);
  vec2 normalXZ=swellNoise*.22+.264*chop(stepB)+.219*chop(stepC)+
          .145*chop(stepC*2.466+clock*.49)+.085*chop(stepC.yx*8.1);
  normalXZ+=farField*(.22*capillary-longSlope)-wind.xy;
  float current=bands(stepB+swellNoise*.76);
  float churn=wake(water.xz,current);
  float profile=mix(crest,swellHeight,farField)+.68*wind.w;
  float whitecaps=smoothstep(.257,.58,profile+current*.53+.14*swellNoise.x);
  whitecaps*=.3+.7*smoothstep(-.19,.34,current+.6*capillary.x);
  whitecaps*=1.-.58*smoothstep(.22,.81,footprint);
  vec3 N=normalize(normalWave+vec3(normalXZ.x,0.,normalXZ.y));
  vec3 R=reflect(-V,N);
  float facing=clamp(dot(N,V),0.,1.);
  float fresnel=.023+.977*pow(1.-facing,5.);
  vec3 L=normalize(vec3(-.018,.026,-.999499));
  vec3 sun=mix(vec3(1.,.61,.31),vec3(.88,.38,.135),step(1.5,theatre));
  vec2 dx=dFdx(N.xz),dy=dFdy(N.xz);
  float variance=min(.092,.081*(dot(dx,dx)+dot(dy,dy))+.012*hazeLod);
  // Integrate a narrow lobe and the broader underlying sheen over the
  // projected slope footprint. Conserve energy as either lobe broadens.
  float reflectSun=max(0.,dot(R,L));
  float shape=1.+variance*256.;
  float broad=1.+variance*52.;
  float glimmer=.42*pow(reflectSun,78./broad)/broad+3.46*pow(reflectSun,1280./shape)/shape;
  glimmer*=smoothstep(-.15,.076,dot(N,V))*(1.-.83*hazeLod);
  vec3 env=mix(vec3(.016,.034,.059),vec3(.136,.191,.241),exp(-abs(R.y)*6.8));
  vec3 reflected=transpose(basis)*R;
  vec2 projected=.5+.5*reflected.xy/(view*max(.01,-reflected.z));
  vec2 border=abs(projected-.5);
  float weight=(1.-smoothstep(.24,.5,max(border.x,border.y)))*smoothstep(.0,.086,R.y);
  env=mix(env,texture2D(sky,projected).rgb,.49*weight);
  if (flash>.001) {
    vec3 charge=normalize(vec3(cell.x,749.,cell.z)-vec3(p.x,0.,p.y));
    vec3 discharge=normalize(vec3(strike.x,max(18.,strike.y*.36),strike.z)-vec3(p.x,0.,p.y));
    float remote=cell.w*pow(max(0.,dot(charge,R)),52.);
    float nearFlash=strike.w*pow(max(0.,dot(discharge,R)),15.);
    env+=vec3(.4,.69,1.)*(flash*.063+remote*1.94+nearFlash*3.65);
  }
  vec3 diffuse=mix(vec3(.001,.008,.015),vec3(.007,.063,.069),max(0.,profile+.29));
  float through=pow(max(0.,dot(V,-L)),5.)*smoothstep(.007,.27,profile)*max(0.,N.y);
  diffuse+=vec3(.009,.116,.092)*through;
  vec3 col=mix(diffuse,env,fresnel*.81);
  col+=sun*glimmer*(.065+.42*fresnel)*(.76+.8*capillary.x);
  float radius=length(water.xz);
  vec2 jetNoise=chop(p*3.19+vec2(clock,-clock*3.7));
  float froth=bands(p*11.2+jetNoise*1.5-clock*.8)+.3*bands(p*28.+clock*3.2);
  float wakeCrests=bands((p+jetNoise*.12)*vec2(2.85,4.7)+vec2(2.,.68)*clock);
  float jet=sin(radius*7.1-clock*16.+wakeCrests*9.+froth*7.+swellNoise.y*3.);
  float ripple=jet*.063+froth+.37*wakeCrests;
  float pressure=max(tracks[0].w,tracks[1].w);
  float wash=fire*exp(-.39*radius)*(1.-.78*pressure);
  float fogFoam=mix(.39,1.,smoothstep(.48,2.4,footprint));
  whitecaps+=fogFoam*churn*(.22+.78*smoothstep(-.29,.372,current+.36*swellNoise.y));
  col+=vec3(.019,.086,.114)*churn;
  whitecaps+=wash*clamp(.14+smoothstep(.14,.47,ripple+.26*current)+.61*smoothstep(.19,.51,froth-.35*jetNoise.x),0.,1.);
  whitecaps*=.89+.64*froth;
  col=mix(col,vec3(.027,.127,.176),wash*(.13+.6*abs(froth)));
  if(shock>0. && radius<18.){
    vec2 fromHit=water.xz-centerOfEntry();
    float stretch=sqrt(max(0.,dot(fromHit,ellipse(fromHit))));
    float width=radiusSlope(azimuth(fromHit)).x;
    float edge=stretch/width;
    float front=8.*(1.-shock)*(.42+.58*entry.z);
    float band=stretch-front+current*.68+froth*.32;
    float swell=edge-1.36+.2*froth+.16*wakeCrests;
    float crestFoam=exp(-swell*swell*4.7);
    float surf=smoothstep(-.26,.33,froth+current+.28*jetNoise.x);
    whitecaps+=crestFoam*(.27+surf*.79)*(.35+.65*entry.z);
    col+=vec3(.051,.203,.229)*crestFoam*(.65+.71*jetNoise.y);
    col*=.39+.61*smoothstep(.27,1.11,edge);
    whitecaps+=shock*(1.23+froth+current)*exp(-abs(band)*2.4);
    float entrained=1.-smoothstep(-.36,.93,band);
    col+=vec3(.026,.157,.18)*entrained*smoothstep(.1,1.43,edge);
    whitecaps+=entrained*clamp(.49+.73*jetNoise.x+1.43*froth+.81*current,0.,1.);
  }
  col+=vec3(.271,.356,.41)*whitecaps*(.883+.51*current);
  col=brokenWater(col,water.xz,footprint,profile,N.xz,clamp(.74*N.y+.42*N.z,0.,1.),churn);
  vec3 nozzle=normalize(vec3(-water.x,max(alt-.7,.3),-water.z));
  float highlight=pow(max(dot(nozzle,R),0.),11.);
  col+=vec3(.15,.4,.8)*wash*(.037+1.91*highlight+current*current*.32+.46*whitecaps);
  if(pressure>0. && radius<13.){
    for(int i=0;i<2;i++){
      vec4 track=tracks[i];
      vec2 v=water.xz-track.xy;
      float r=length(v);
      float edge=r/track.z+.48*jetNoise.x+.24*froth;
      float volume=track.w*exp(-.77*r);
      float rim=smoothstep(.41,1.17,edge)*exp(-.88*abs(edge-1.3));
      float foam=volume*(rim+.64*smoothstep(-.18,.28,froth+.52*current+.16*jet));
      vec3 lamp=normalize(vec3(-v.x,max(.16,alt-.98),-v.y));
      float mirror=pow(max(dot(lamp,R),0.),14.);
      col+=vec3(.23,.34,.38)*foam*(.96+.44*jetNoise.x+.37*froth);
      col+=mix(plasma,vec3(1.),.1)*volume*(.018+1.22*mirror+.13*rim+.21*foam);
      col+=mix(plasma,vec3(1.),.39)*track.w*exp(-3.2*edge*edge)*1.5;
    }
  }
  if(channel.z>0.) {
    float behind=-dot(water.xz,channel.xy);
    float lateral=dot(water.xz,vec2(-channel.y,channel.x));
    float outer=abs(lateral)-(2.+alt*.164+max(0.,behind)*.078);
    float spray=exp(-outer*outer*.054)*smoothstep(-17.,3.,behind)*(1.-smoothstep(41.,165.,behind));
    float shine=channel.z*spray*(.5+smoothstep(-.37,.5,froth+wakeCrests));
    col+=vec3(.41,.55,.67)*shine;
    float sun=exp(-.000096*pow(abs(lateral+48.+.16*behind),2.));
    col+=channel.w*vec3(.8,.661,.477)*sun*(.3+1.77*current*current+whitecaps);
    vec2 projected=vec2(lateral-alt*.87,behind+alt*1.67);
    float shadow=length(projected*vec2(.423,.18));
    col*=1.-.64*(1.-smoothstep(.4,1.28,shadow))*channel.w;
  }
  vec3 ray=transpose(basis)*(-V);
  vec2 screen=.5-.5*ray.xy/(view*ray.z);
  vec3 haze=texture2D(sky,screen).rgb;
  float fog=1.-exp(-max(0.,distanceToEye-79.)*.000345);
  fog=mix(fog,1.,smoothstep(550.,1790.,alt));
  fog=mix(fog,1.,smoothstep(2360.,3890.,distanceToEye));
  float night=theatre==3.?.49:1.;
  gl_FragColor=vec4(mix(col*night,haze,fog),1.);
}
