uniform float clock,flash,streetLevel,impact;
varying vec3 cityPoint,cityEye;
#ifdef STREETS
  varying vec3 concrete;
#else
  varying vec4 plan;
  varying vec3 address;
#endif
float noiseAt(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z);
}
float bar(float x,float halfWidth,float footprint){
  return 1.-smoothstep(halfWidth-footprint,halfWidth+footprint,abs(x));
}
float repeatBar(float x,float width){
  float px=max(.001,.52*fwidth(x));
  float stripe=bar(fract(x+.5)-.5,width,px);
  return mix(stripe,2.*width,smoothstep(.20,.53,px));
}

#ifdef STREETS
vec3 street(vec3 n){
  if(concrete.r>.99) return concrete*1.3;
  vec3 color=concrete*(.42+.32*n.y-.25*n.x)+flash*.24;
  // Both bridge decks follow cross streets, so their lanes and traffic
  // continue through the ramps without stretching the vehicle spacing.
  bool overpass=concrete.r<.034 && n.y>.97 && cityPoint.y-streetLevel<24.;
  if((abs(cityPoint.y-streetLevel)>.05 && !overpass)||n.y<.97) return color;
  vec2 p=cityPoint.xz, lot=vec2(82.,92.);
  vec2 d=mod(p,lot)-.5*lot;
  bool ns=!overpass && abs(d.x)<abs(d.y);
  float across=ns?d.x:d.y,along=ns?p.y:p.x;
  float meter=length(fwidth(p));
  float px=max(.12,.4*meter);
  float major=1.-step(5.,abs((ns?p.x:p.y)-across+(ns?41.:-46.)));
  float way=bar(across,6.5+major,px);
  color*=.45-.33*way;
  float lane=sign(across), road=floor(ns?p.x/82.:p.y/92.);
  vec2 loc=vec2(abs(across)-5.68-major,mod(along,27.)-13.5);
  float lamp=noiseAt(vec2(road+lane*5.,floor(along/27.)));
  float bloom=exp(-.34*length(loc*vec2(1.86,.82)));
  vec3 sodium=mix(vec3(1.,.355,.055),vec3(.88,.816,.62),step(.83,lamp));
  color+=sodium*(bloom*(.14+.36*lamp)+way*(.016+.022*major));
  float car=along+lane*clock*9.5;
  vec2 traffic=vec2(floor(car/14.),road*4.+lane);
  float seed=noiseAt(traffic);
  vec2 gap=vec2(abs(across)-2.-seed,mod(car,14.)-2.-seed*10.);
  float streak=exp(-dot(gap*vec2(1.48,.39),gap*vec2(1.48,.39))/(1.+px));
  color+=mix(vec3(1.,.049,.012),vec3(.86,.79,.62),step(0.,lane))
      *streak*(.45+.42*major)*step(.63-.28*major,seed)/(1.+px);
  float wide=smoothstep(1.4,5.8,meter);
  return color+vec3(.73,.259,.035)*wide*(.047+.13*major)*way;
}
#else
vec3 building(vec3 n,vec3 view){
  float seed=floor(abs(address.x)*64.+.5)/64., style=fract(seed*.73);
  vec2 p=plan.xy;
  vec2 inset=plan.zw-abs(p);
  float edge=min(inset.x,inset.y);
  float px=max(.01,.43*length(fwidth(p)));
  if(n.y>.66 || address.x<0.){
    vec3 metal=mix(vec3(.012,.023,.036),vec3(.102,.106,.109),fract(seed*6.81));
    if(address.x<0.){
      metal*=.58;
      if(n.y<.66 && length(cityEye)<96.){
        // Folded rainscreen on the sides of rooftop service housings.
        vec2 st=vec2(abs(n.x)>abs(n.z)?p.y:p.x,cityPoint.y);
        float flute=repeatBar(st.x*5.,.061);
        float frame=max(repeatBar(st.x*.62,.029),repeatBar(st.y*.72,.027));
        vec3 rib=mix(metal*.4,metal*2.,.54+.46*sin(31.416*st.x));
        vec3 wall=mix(rib,vec3(.135,.152,.17),frame)*(1.-.66*flute);
        metal=mix(metal,wall,1.-smoothstep(48.,96.,length(cityEye)));
      }
    }
    float parapet=bar(edge,.38,px);
    float trench=bar(edge-1.26,.54,px);
    vec2 uv=style>.53 ? p.yx : p;
    float grain=noiseAt(floor(uv/3.8)+seed);
    float seam=repeatBar(uv.y*.19,.034);
    float ducts=bar(uv.x+3.5,.36,px)+.68*bar(uv.y-1.45,.26,px);
    vec2 chillers=vec2(abs(uv.x-3.24),abs(uv.y));
    float plant=bar(chillers.x,3.9,px)*bar(chillers.y,6.1,px)*step(.46,style);
    float vent=length(mod(chillers+2.,4.)-2.);
    float fans=bar(vent-1.32,.64,px);
    if(plant>0. && px<.2){
      vec2 rotor=mod(chillers+2.,4.)-2.;
      float angle=atan(rotor.y,rotor.x+.00001);
      float slats=repeatBar(vent*9.,.17)+repeatBar(angle*1.90986,.045);
      float blade=.5+.5*cos(7.*angle+vent*3.-clock*4.);
      float ventShade=.69+.52*blade-.2*slats;
      fans=mix(fans,ventShade*(1.-bar(vent-1.28,.092,px))+.36*bar(vent-1.15,.033,px), 1.-smoothstep(.075,.19,px));
    }
    float lane=repeatBar(uv.x*.27,.31);
    float solar=step(style,.23)*lane*bar(edge-8.,3.8,px);
    metal*=.52+.36*grain-.31*seam-.71*solar;
    metal+=vec3(.068,.074,.077)*(plant*(1.-fans)+.35*ducts);
    return metal*(.39+.61*n.y-.22*n.x)*(1.-.68*trench)+vec3(.084,.087,.082)*parapet;
  }
  // Meter-scale floor divisions and grouping keep the lights attached
  // to the façade. Only the unresolved part of the pattern is averaged.
  float u=abs(n.x)>abs(n.z)?p.y:p.x;
  float v=cityPoint.y-streetLevel;
  vec2 uv=vec2(u/(1.34+style*.82),v/(3.28+fract(seed)*.66));
  vec2 footprint=fwidth(uv);
  float resolve=1.-smoothstep(.38,1.2,max(footprint.x,footprint.y));
  vec2 cell=floor(uv);
  float floorNoise=noiseAt(vec2(cell.y,seed));
  float tenancy=noiseAt(vec2(floor(uv.x*.25)+seed*11.,cell.y));
  float pane=noiseAt(cell+seed*17.);
  float bay=1.-repeatBar(uv.x,.055);
  float glass=bay*(1.-repeatBar(uv.y,.126));
  float soffit=repeatBar(uv.y+.225,.07)*bay;
  float rib=repeatBar(uv.x*.25,.018);
  float service=repeatBar((uv.y+seed)*.071,.044);
  float cap=cityPoint.y+(1.-address.y)*address.z;
  float crown=bar((1.-address.y)*address.z,.71,1.3*px)*step(.3,abs(cap));
  vec3 reflected=reflect(view,n);
  float sky=exp(-abs(reflected.y-.08)*4.8);
  float tint=.5+.5*sin(dot(reflected.xz,vec2(25.,11.))+2.*reflected.y);
  vec3 silver=mix(vec3(.017,.056,.107),vec3(.073,.065,.058),style);
  vec3 dim=mix(vec3(.003,.008,.016),silver, .16+.89*sky);
  float glint=pow(max(0.,dot(reflected,normalize(vec3(-.09,.072,-1.)))),34.);
  float falloff=.34+.66*smoothstep(0.,235.,v);
  float skyBand=noiseAt(vec2(floor(reflected.x*36.),seed));
  float silhouette=smoothstep(-.16,.03,reflected.y-.10*skyBand);
  vec3 reflection=dim*(.27+1.35*tint-.48*n.x)*(.28+.96*silhouette);
  reflection+=vec3(1.,.608,.332)*glint*(.45+.5*tint);
  float warmth=fract(seed*3.71);
  vec3 room=mix(vec3(.49,.71,.91),vec3(1.,.58,.256),smoothstep(.28,.77,warmth*.58+floorNoise*.42));
  float occupancy=.109*fract(seed*13.75);
  float light=smoothstep(.636+occupancy,.856+occupancy,tenancy*.48+floorNoise*.32+pane*.2);
  light*=.43+.7*pane;
  float fins=repeatBar(uv.x*.51,.076)*step(.74,style);
  vec3 col=reflection*(.89+.41*resolve*(pane-.5))*(.21+.79*glass);
  float blinds=smoothstep(.15,.84,pane);
  vec3 interior=room*mix(.034,light,resolve)*(glass*(.36+.36*blinds)+.96*soffit);
  col+=(interior+rib*silver*.57)*(1.-.87*service);
  col+=vec3(.41,.28,.156)*crown*(.22+.43*fract(seed*13.49));
  col=mix(col,vec3(.071,.086,.096)*(1.-.64*n.x),fins*.68);
  return col*falloff;
}
#endif

void main(){
  vec3 n=normalize(cross(dFdx(cityPoint),dFdy(cityPoint)));
  float dist=length(cityEye);
  vec3 ray=cityEye/dist;
  #ifdef STREETS
    vec3 col=street(n);
  #else
    vec3 col=building(n,ray);
  #endif
  // A narrow wet glint, scored expansion joints and the light spilling
  // out of a ruptured shoulder at point-blank range on the lower roofs.
  if(impact>0. && dist<12. && n.y>.86){
    vec3 fromSuit=cityEye+cameraPosition;
    vec2 floorPoint=cityPoint.xz;
    float fleck=noiseAt(floor(floorPoint*255.));
    float groove=max(repeatBar(floorPoint.x*.82,.006),repeatBar(floorPoint.y*.82,.006));
    float shadow=1.-.78*exp(-3.2*dot(fromSuit.xz,fromSuit.xz));
    vec2 footprint=vec2(abs(fromSuit.x)-.344,fromSuit.z-.052+.203*sign(-fromSuit.x))*vec2(6.,4.8);
    float occlusion=1.-.92*exp(-dot(footprint,footprint));
    vec2 lamp=fromSuit.xz+vec2(-.23,.44);
    float spill=exp(-1.35*dot(lamp,lamp));
    float sheen=pow(1.-abs(dot(ray,n)),4.);
    vec3 paving=col*(.75+.51*fleck)+vec3(.077,.102,.13)*sheen;
    vec3 lit=paving*shadow+vec3(.148,.039,.006)*spill*(.89+.11*sin(119.*clock));
    col=mix(col,lit*occlusion*(1.-.7*groove),1.-smoothstep(8.,12.,dist));
  }
  // The marine layer pools below the roofs. Back-lit haze follows
  // the same break in the weather as the sun on the wet landing pad.
  float sun=pow(max(0.,dot(ray,normalize(vec3(-.055,.08,-1.)))),20.);
  vec3 haze=mix(vec3(.054,.099,.155),vec3(.318,.254,.214),sun);
  float marine=1.-smoothstep(streetLevel,50.,cityPoint.y);
  float air=1.-exp(-min(dist,2000.)*(.00048+marine*.00048));
  // The shared atmospheric pass already integrates the column above
  // these streets. Only the horizontal component crosses local sea mist.
  air*=1.-.65*smoothstep(.34,.96,abs(ray.y));
  col=mix(col,haze,air);
  col+=vec3(.32,.54,.82)*flash*(air*.71+.14);
  gl_FragColor=vec4(col,1.);
  #include <deck_light>
}
