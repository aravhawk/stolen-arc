// A non-skid deck in local metres. All paint and inset lamps move with the
// same plane that the flight computer samples for its ignition solution.
uniform sampler2D grain, stripes, mirrorImage;
uniform float mirrorStrength;
varying vec4 reflectionUV;
uniform vec2 zone;
uniform vec4 rail;
uniform vec3 pilot;
uniform float clock, storm, cutoff, skid;
uniform vec4 ports[4];
uniform vec3 jetTint;
uniform vec3 floodOrigin,floodAxis;
uniform float floodPower,floodWidth;
varying vec3 localSight;
varying vec2 local;
varying vec3 sight;
varying vec3 deckNormal;

float noise(vec2 p){ return texture2D(grain,p/256.).x; }
float stripe(float x,float w) {
  float a=max(.002,.6*fwidth(x));
  return 1.-smoothstep(w-a,w+a,abs(x));
}
#include <lashing>
// A dispersing wave train from each drop. Keep it in deck coordinates
// so the reflected plane rolls with the ship. Suppress waves smaller
// than the pixel footprint to avoid a glittering horizon.
vec2 pocks(vec2 p,float detail,float wet){
  if(detail<.002||wet<.015)return vec2(0.);
  vec2 uv=p*3.36;
  vec2 cellUV=floor(uv);
  float phase=textureLod(grain,(cellUV+.5)/256.,0.).r;
  float t=fract(clock*1.17+phase);
  if(t>.64)return vec2(0.);
  vec2 center=.32+.36*fract(vec2(47.115,93.941)*phase);
  vec2 d=(fract(uv)-center)/3.36;
  float r=length(d);
  float front=t*.149;
  float band=r-front;
  float wave=sin(band*186.)*exp(-6260.*band*band);
  wave-=.51*sin(band*113.)*exp(-3333.*(band+.031)*(band+.031));
  float amplitude=.182*smoothstep(.0,.117,t)*(1.-smoothstep(.14,.64,t));
  return d/max(.002,r)*(wave*amplitude*detail*wet);
}
void main() {
  vec2 p=local;
  vec2 d=p-pilot.xy;
  float dist=length(sight);
  float r=length(p), a=atan(p.y,p.x);
  vec4 aggregate=texture2D(grain,p*(146./256.));
  float friction=aggregate.r;
  vec4 scuff=texture2D(grain,mat2(.997,.076,-.076,.997)*p*vec2(.1875,.063));
  float detail=1.-smoothstep(12.,48.,dist);
  float flake=max(aggregate.a,scuff.a);
  float cut=smoothstep(.06,.72,flake)*detail;
  vec2 tooth=(aggregate.gb-.5+.54*(scuff.gb-.5))*detail;
  float damp=.46*noise(p*.64)+.31*noise(p*1.77)+.23*noise(p*5.1);
  float oil=smoothstep(.417,.715,damp);
  float scratch=noise(p*vec2(29.,1.3));
  float spray=noise(p*vec2(7.,23.)-clock*vec2(.34,1.21));
  float seam=max(stripe(cell(p.x+.8,5.42),.014),stripe(cell(p.y,4.85),.014));
  vec2 bay=mod(p+vec2(step(3.05,mod(p.y+1.525,6.1))*1.53,0.)+1.525,3.05)-1.525;
  float socket=length(bay);
  float exposed=smoothstep(4.6,5.2,r);
  float wells=stripe(socket,.087)*exposed;
  float age=.42*scuff.r+.25*friction+.29*scratch+.04*damp;
  float chips=1.-smoothstep(.196,.31,age);
  float wear=clamp(1.-detail*(.089+.33*(.5-friction)+.8*chips)-.934*cut,.018,1.);
  vec3 base=mix(vec3(.043,.053,.061),vec3(.013,.019,.027),oil);
  base*=(.66+.47*friction+.19*scratch)*(1.-.52*cut);
  base*=1.-.4*seam-.77*wells;
  #ifdef HELIPAD
  vec4 markings=texture2D(stripes,.5+p/64.);
  #else
  vec4 markings=texture2D(stripes,vec2((p.x+42.)/84.,(p.y+249.)/324.));
  #endif
  base=mix(base,markings.rgb*.34,markings.a*wear);
  float radius=zone.x;
  float clockface=cell(a,3.14159265/12.);
  float annulus=stripe(r-radius,.121)*smoothstep(.019,.054,clockface);
  float shortBar=stripe(r-radius+.53,.14)*stripe(clockface*r,.061);
  float centerRing=stripe(r-3.42,.096)*(1.-stripe(min(abs(p.x),abs(p.y)),.5));
  float crossbar=max(stripe(abs(p.x)-1.17,.263)*stripe(p.y,1.85),stripe(p.x,1.22)*stripe(p.y,.254));
  #ifdef HELIPAD
  float taxi=0., edge=0.;
  #else
  float taxi=max(stripe(abs(p.x)-14.56,.099),stripe(abs(p.x)-14.85,.043));
  float edge=max(stripe(abs(p.x)-28.3,.13),stripe(abs(p.x)-27.99,.034))*step(-41.,p.y);
  #endif
  float yellow=max(taxi,max(annulus,shortBar));
  base=mix(base,vec3(.64,.357,.082),yellow*wear);
  base=mix(base,vec3(.49,.52,.49),max(edge,max(centerRing,crossbar))*wear);
  float railGloss=0.;
  vec2 px=max(vec2(.001),fwidth(p)*.62);
  bool catapult=false;
  #ifndef HELIPAD
  float runway=stripe(abs(p.x)-2.15,.69)*smoothstep(16.,60.,-p.y);
  base*=1.-runway*.68*scratch;


  // Resolve the machined slot inside the baked markings at deck level.
  // The shoe rides on the two polished lands on either side of the gap.
  float across=abs(abs(p.x)-rail.x);
  float along=(p.x>0.?rail.y:rail.z)-p.y;
  catapult=across<.836 && along>=-2.14 && along<rail.w;
  if(across<1.74 && along>=-4. && along<rail.w) {
    float guide=bevel(across-1.08,.071,px.x);
    float endMark=bevel(cell(along+1.55,10.),.59,px.y)*bevel(across-1.08,.24,px.x);
    base=mix(base,vec3(.276,.273,.249),wear*max(guide,endMark));
  }
  if(across<.74 && along>=-2.14 && along<rail.w) {
    float fade=1.-smoothstep(.045,.21,max(px.x,px.y));
    float slot=bevel(across,.546,px.x);
    float plate=bevel(across-.285,.192,px.x);
    float lip=bevel(across-.117,.036,px.x);
    float butt=bevel(cell(along,2.6),.011,px.y);
    vec2 bolt=vec2(across-.36,cell(along-.27,2.6));
    float well=bevel(length(bolt),.047,max(px.x,px.y));
    float scratchLine=bevel(across-.441,.008,px.x);
    float scuff=.64+.57*scratch+.11*friction-.24*damp;
    vec3 shoe=mix(vec3(.003,.005,.007),vec3(.079,.095,.106)*scuff,plate);
    shoe+=vec3(.22,.207,.19)*(lip+.21*scratchLine)*scuff;
    shoe*=1.-.86*max(well,butt);
    railGloss=plate*(.19+.38*lip)*(1.-max(well,butt))*fade;
    base=mix(base,shoe,slot*fade);
    float under=bevel(along,1.07,.315)*bevel(across,.258,.159);
    base*=1.-under*.79;
    railGloss*=1.-under;
  }

  #endif
  // The impingement points also drive the wet-film slope, atomized
  // water and residual gravity waves after the cutoff.
  vec2 ripple=vec2(0.);
  float foam=0., light=0., after=max(0.,cutoff);
  if(ports[0].w+ports[1].w>0. && dot(d,d)<196.){
    for(int i=0;i<4;i++){
      vec4 port=ports[i];
      if(port.w<=0.)continue;
      vec2 offset=p-port.xy;
      float footprint=max(.013,length(offset));
      vec2 direction=offset/footprint;
      float size=(i<2?.101:.047)+.12*port.z;
      float f=footprint/size;
      float energy=port.w*exp(-after*20.);
      float rings=port.w*exp(-.61*footprint-after*2.6);
      float trailing=footprint-after*4.8;
      float crest=exp(-abs(trailing-.26)*5.4);
      float disturbance=sin(footprint*17.-clock*48.+(spray+2.*scratch)*1.5);
      float water=rings*(crest+disturbance*.51);
      ripple+=direction*water;
      foam+=rings*(.71*crest+.51*pow(abs(disturbance),6.))*smoothstep(.28,.79,spray);
      light+=energy*(6.7*exp(-f*f*1.3)+1.31*exp(-f*.79)+.32*exp(-footprint*1.37));
      light+=energy*oil*exp(-abs(offset.x)*4.7-abs(offset.y)*.73)*step(0.,offset.y)*.48;
    }
  }
  vec3 V=normalize(sight);
  float rainGain=1.-smoothstep(.008,.039,max(px.x,px.y));
  vec2 rain=pocks(p,rainGain,oil);
  vec2 grit=tooth*(.284-.194*oil)+rain;
  vec3 N=normalize(deckNormal+vec3(grit.x,0.,grit.y)+vec3(spray-.5,0.,scratch-.5)*(.017+.05*oil)+vec3(ripple.x,0.,ripple.y)*.116);
  vec3 R=reflect(-V,N);
  float viewAngle=clamp(dot(N,V),0.,1.);
  float metal=smoothstep(.21,1.,cut)*.51;
  float rough=clamp(.56-.45*oil+.22*(.5-scratch)-.09*metal,.058,.79);
  float f0=mix(.065,.427,metal);
  float fresnel=(f0+(1.-f0)*pow(1.-viewAngle,4.))*(.41+.59*oil);
  base*=1.-.66*metal;
  float facing=pow(max(0.,-R.z),26.);
  vec3 horizon=mix(vec3(.078,.124,.172),vec3(.79,.519,.284),facing);
  vec3 sky=mix(vec3(.048,.071,.108),horizon,exp(-abs(R.y)*6.));
  sky+=vec3(.32,.55,.86)*storm*.59;
  float cover=0.;
  if(mirrorStrength>0. && reflectionUV.w>.0){
    vec2 coord=reflectionUV.xy/reflectionUV.w;
    vec2 vignette=smoothstep(vec2(0.),vec2(.017),min(coord,1.-coord));
    float polished=.57*oil+.43*smoothstep(.28,.65,scratch);
    vec2 drift=vec2(friction-.5,spray-.5)*vec2(.016,.046)*(1.17-.69*polished);
    drift+=ripple*vec2(.021,.033);
    float mip=.4+(1.-polished)*2.6+smoothstep(8.,90.,dist);
    drift+=grit*vec2(.033,.057)+rain*vec2(.081,.122);
    mip+=detail*(rough-.35);
    vec4 mirrored=textureLod(mirrorImage,coord+drift,mip);
    float k=mirrorStrength*vignette.x*vignette.y;
    cover=clamp(mirrored.a,0.,1.)*k;
    sky=sky*(1.-cover)+mirrored.rgb*k;
    fresnel+=.095*cover*polished;
  }
  float glint=(1.-cover)*pow(max(0.,dot(R,normalize(vec3(-.055,.11,-1.)))),260.);
  vec3 col=base*(.55+.18*facing+.22*storm)+(fresnel+railGloss)*sky;
  col+=vec3(1.,.56,.31)*glint*oil*(.19+spray*.21);
  float footprint=max(px.x,px.y);
  if(socket<.15 && exposed>0. && footprint<.11 && !catapult){
    lashing(col,bay,socket,footprint,localSight,exposed,scuff.r,oil,sky);
  }
  float droplet=dot(rain,rain);
  col+=vec3(.47,.58,.63)*droplet*(4.1+15.*facing);
  float lamps=stripe(r-radius+.047,.079)*stripe(clockface*r,.26);
  float foot=max(px.x,px.y);
  float resolve=1.-smoothstep(.005,.039,foot);
  float prism=cos(clockface*r*438.37);
  float optic=mix(1.,.76+.2*prism+.125*cos((r-radius)*176.),resolve);
  float seq=.51+.49*cos(8.*a-clock*5.);
  vec3 guidance=mix(vec3(1.,.245,.029),vec3(.293,.79,.592),zone.y);
  col+=guidance*(lamps*optic*(3.2+seq*2.)+exp(-abs(r-radius)*3.)*.072);
  #ifndef HELIPAD
  col+=vec3(1.,.346,.093)*stripe(abs(p.x)-14.7,.055)*stripe(cell(p.y,5.),.142)*2.2*mix(1.,.81+.27*cos(cell(p.y,5.)*486.),resolve);
  #endif
  if (floodPower>0.) {
    vec3 ray=vec3(p.x,0.,p.y)-floodOrigin;
    float along=dot(ray,floodAxis);
    vec3 spread=ray-floodAxis*along;
    float width=.39+floodWidth*max(along,0.);
    float match=dot(spread,spread)/(width*width);
    if(along>0. && match<1.){
      float falloff=(1.-smoothstep(.02,1.,match))*floodPower/(along*along+92.);
      vec3 L=normalize(-ray),H=normalize(L+normalize(localSight));
      float micro=mix(24.,142.,oil);
      float gloss=pow(max(0.,H.y),micro)*(.052+.2*oil);
      col+=vec3(.77,.909,1.)*falloff*L.y*(base*.91+gloss*(.43+friction*.81));
    }
  }
  float h=max(.09,pilot.z);
  col*=1.-.65*exp(-dot(d,d)/(.26+h*.69))/(1.+h*.69);
  if(abs(pilot.z)<=1.8 && dot(d,d)<20.) {
    for(int i=0;i<2;i++){
      vec2 sole=p-ports[i].xy;
      vec2 ellipse=sole*vec2(1.,.49);
      col*=1.-.84*exp(-dot(ellipse,ellipse)*78.-abs(pilot.z)*5.);
      if(skid>.001){
        // Project the incandescent fragments toward the reflected eye
        // and break their highlight across patches of wet non-skid.
        vec2 v=V.xz/max(.001,length(V.xz));
        float along=dot(sole,v);
        float across=dot(sole,vec2(-v.y,v.x));
        float hot=exp(-length(sole)*5.5)+
          exp(-abs(across)*7.-abs(along)*1.8)*smoothstep(-.05,.24,along)*oil;
        col+=vec3(2.6,.64,.11)*skid*hot*(.24+friction+.57*spray);
      }
    }
  }
  col+=mix(jetTint,vec3(1.),.31)*light*(.56+.73*friction);
  col+=vec3(.51,.68,.77)*foam;
  // A spacing of five metres can project to less than one pixel.
  // Integrate groups of landing lights and broad paint runs together.
  float metres=max(length(dFdx(p)),length(dFdy(p)));
  float farDeck=smoothstep(.63,2.6,metres);
  #ifndef HELIPAD
  float lateral=abs(p.x);
  float track=exp(-abs(lateral-14.67)/max(.82,.51*metres));
  float bulbs=mix(.51,1.,smoothstep(.18,.87,cos(p.y*1.2566)));
  float edgeLamps=exp(-abs(lateral-27.97)/max(.76,.54*metres));
  #endif
  float fan=exp(-abs(length(p)-radius)/max(.86,.57*metres));
  vec3 distant=base*vec3(.39,.57,.74)*.41+vec3(.007,.012,.015);
  #ifndef HELIPAD
  distant+=bulbs*track*vec3(.135,.064,.015);
  distant+=edgeLamps*vec3(.043,.13,.22)*(.52+.43*bulbs);
  #endif
  distant+=guidance*fan*.49;
  col=mix(col,distant,farDeck);
  float mist=1.-exp(-min(260.,dist)*.0022);
  gl_FragColor=vec4(mix(col,vec3(.164,.189,.203),mist*.51*(1.-farDeck*.85)),1.);
  #include <deck_light>
}
