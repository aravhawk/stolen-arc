// Pilot-local view, world-space weather. Radiance stays linear all the way
// through the cloud integration and the sea reflection pass.
uniform mat3 basis;
uniform bool panorama;
uniform vec2 view, drift;
uniform vec3 eye;
uniform float clock, theatre, steps, shadows, rainBand;
uniform vec4 cell, strike, daylight;
uniform sampler2D grain, bolt, volume, front;
varying vec2 uv0;
const vec3 electric = vec3(.46,.72,1.);
const vec3 sun = vec3(-.018,.026,-.999499);
const vec3 warm = vec3(1.,.42,.146);
const mat3 spin=mat3(0.,.8,.6,-.8,.36,-.48,-.6,-.48,.64);

// The R and G channels hold adjacent slices of a periodic noise volume.
float n3(vec3 p) {
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 v=textureLod(grain,(i.xy+f.xy+vec2(37.,17.)*i.z+.5)/256.,0.).rg;
  return mix(v.x,v.y,f.z);
}
float turbulence(vec3 p) {
  float s=.53*n3(p);
  p=spin*p*2.08;
  s+=.25*n3(p);
  p=spin*p*2.05;
  s+=.125*n3(p);
  p=spin*p*2.07;
  s+=.062*n3(p);
  return s+.033*n3(p*2.28);
}
vec2 tile(float z,vec2 uv){
  return (vec2(mod(z,8.),floor(mod(z,64.)*.125))*66.+uv*64.+1.)/528.;
}
vec4 erosion(vec3 p) {
  p=fract(p);
  float z=p.z*64.,i=floor(z);
  vec4 a=textureLod(volume,tile(i,p.xy),0.);
  vec4 b=textureLod(volume,tile(i+1.,p.xy),0.);
  return mix(a,b,fract(z));
}
float clouds(vec3 p, bool edge) {
  p.x+=clock*12.;
  float y=p.y;
  vec3 q=p*vec3(.00078,.00122,.00081);
  float shape=n3(q*.41+vec3(-3.,8.,5.));
  float tower=smoothstep(.23,.8,shape);
  float layer=1.-abs(y-1730.-tower*438.)/(494.+858.*tower);
  float shelf=1.-abs(y-843.-430.*(shape-.5))/400.;
  float band=max(layer,.745*shelf);
  // Adjacent updrafts beside the clear tail of the storm. Their
  // windward sides can rise above the diffuse anvil.
  float lift=0.;
  if(daylight.x>0. && y>1080.){
    vec3 w=p-vec3(-970.,1570.,512.);
    vec3 e=p-vec3(1166.,1970.,-172.);
    w.x+=w.y*.16-w.z*.33;
    e.z+=e.y*.16+e.x*.31;
    w*=vec3(.00249,.00172,.00143);
    e*=vec3(.00149,.00111,.00161);
    float profile=min(dot(w,w),dot(e,e));
    if(profile<4.4){
      float billow=n3(p*.0044)+.427*n3(spin*p*.0126);
      lift=daylight.x*(1.-smoothstep(.14,2.37,profile+2.19*(billow-.703)));
      band=max(band,lift);
    }
  }
  if(band<-.07) return 0.;
  float hole=1.-smoothstep(.23,1.,length((p.xz-vec2(219.,-117.))/vec2(1480.,1470.)));
  float opening=1.-smoothstep(.15,1.,length((p.xz-vec2(-1210.,-9000.))/vec2(2300.,6200.)));
  q.y+=.23*n3(q*1.23);
  q.x+=.17*q.y;
  float mass=.55*n3(q)+.236*n3(spin*q*2.17)+.144*n3(q*4.51);
  float d=mass+.273*band+.213*(tower-.44)-.676-.242*hole-.302*opening;
  if(lift>0.) d=max(d,.31*lift+.351*mass-.378);
  if(d<-.22)return 0.;
  vec3 samplePoint=spin*(q*.42)+vec3(.09*band,.013*clock,.013*shape);
  vec4 v=erosion(samplePoint);
  float cells=dot(v,vec4(.51,.28,.147,.063));
  d+=(cells-.494)*(.485+.6*lift);
  if(edge && d>-.1 && d<.36) {
    vec4 fine=erosion(samplePoint*1.79+q*.4+vec3(0.,-.034*clock,.04*shape)+.263*lift*v.gba);
    d+=(.148+.27*lift)*(dot(fine,vec4(.43,.30,.18,.09))-.513);
    if(shadows>1.5){
      vec4 grit=erosion(samplePoint*7.61+v.gba*.151+vec3(0.,-.061*clock,.08*shape));
      d+=.128*(dot(grit,vec4(.491,.29,.154,.065))-.511);
      if(shadows>2.5) d+=.074*(n3(spin*q*58.1+v.rgb*1.63)-.5);
    }
  }
  return smoothstep(-.036,.18,d)*smoothstep(-.061,.226,band);
}

// The distant front carries the high-frequency scattering and the solar
// gap. Match the photographed break in the overcast to the ocean lobe.
// Compress the lower sky in elevation to bring the shelf close to the sea.
vec3 stratosphere(vec3 ray,float high,float mu) {
  float beta=asin(clamp(ray.y,-1.,1.));
  float elevation=max(0.,beta);
  float theta=atan(ray.x,-ray.z);
  float v=max(-.05,beta*.63662);
  float projection=.238+.762*3.9*v/(1.+2.9*v);
  float gust=n3(vec3(ray*13.+vec3(.006*clock,0.,0.)))-.5;
  float u=theta*.15915494+.5061+.013*gust*projection;
  vec2 uv=vec2(u,projection+.031*gust*v);
  vec3 sampleColor=textureLod(front,uv,clamp(log2(1.59*view.y),0.,3.)).rgb;
  float luminance=dot(sampleColor,vec3(.28,.59,.13));
  float density=smoothstep(.32,.83,luminance);
  vec3 scud=pow(sampleColor,vec3(5.8))*vec3(.452,.604,.774);
  float sunward=pow(mu,7.);
  float mie=.000076/pow(max(.0004,1.00049-mu),1.34);
  float rayleigh=.75*(1.+mu*mu);
  vec3 zenith=mix(vec3(.017,.045,.081),vec3(.019,.097,.183),high);
  vec3 horizon=mix(vec3(.086,.136,.185),vec3(.51,.453,.381),high);
  float path=exp(-elevation*6.4);
  vec3 bg=rayleigh*mix(zenith,horizon,path);
  bg+=warm*(mie*(.48+.38*high)+.227*sunward*path);
  vec3 overcast=scud*(.56+.83*sunward)+vec3(.007,.016,.031);
  float weight=textureSize(front,0).x>1?.911-.46*high:.21;
  vec3 sky=mix(bg,overcast,weight);
  float breakLight=smoothstep(.32,.75,luminance);
  float radiance=.049+1.72*pow(density,3.);
  sky+=warm*radiance*pow(mu,213.)*exp(-elevation*5.7);
  sky+=warm*mie*(.16+.16*breakLight);
  sky+=warm*(1.-smoothstep(.004,.005,length(ray-sun)))*5.8*(.24+breakLight);
  sky+=vec3(.059,.086,.118)*exp(-elevation*31.)*(.31+density);
  return sky;
}
#include <ship_wake>
// At altitude, individual crests are below the pixel footprint. Integrate
// the sheen of long swell groups and their wakes instead of treating every
// noise texel like a fully resolved specular reflector.
vec3 openSea(vec3 p,vec3 d,vec3 horizon,float mu) {
  float dist=p.y/max(-d.y,.0001);
  vec2 xz=p.xz+dist*d.xz;
  float lod=clamp(log2(max(1.,dist*.00068)),0.,7.);
  vec2 g=mat2(.935,.354,-.354,.935)*xz;
  vec2 flow=g-vec2(1.26,4.14)*clock;
  vec2 primary=textureLod(grain,(flow*vec2(.026,.084))/256.,max(0.,lod-1.7)).xy-.5;
  vec2 secondary=textureLod(grain,(flow*vec2(.094,.28)+primary*.84)/256.,max(0.,lod-.44)).xy-.5;
  vec2 cell=textureLod(grain,flow*vec2(.002,.005)/256.,0.).xy;
  float chop=dot(primary,vec2(.64,.34))+dot(secondary,vec2(.46,.28));
  float lane=n3(vec3(g*.00084,clock*.031));
  float foam=smoothstep(.19,.59,chop+.1*cell.y)*(.081+.37*cell.x);
  float screen=n3(vec3(xz*.00039,14.+clock*.02))*.72+.28*lane;
  float shaft=smoothstep(.53,.89,screen);
  vec3 sea=mix(vec3(.003,.011,.021),vec3(.019,.053,.067),clamp(.12+lane*.64+cell.x*.26+chop*.31,0.,1.));
  sea*=.51+.68*screen+.29*shaft;
  sea+=foam*vec3(.039,.078,.086);
  vec2 local=xz-vec2(drift.x,-drift.y);
  float churn=wake(local,chop);
  float gas=.54+.46*smoothstep(-.28,.36,chop+secondary.y*.64);
  sea+=vec3(.119,.17,.197)*churn*gas;
  float spec=pow(mu,48.)*exp(4.*d.y);
  sea+=warm*(.04+.41*shaft+foam*1.58)*spec;
  float forward=pow(mu,8.);
  vec3 mist=mix(vec3(.061,.109,.171),vec3(.235,.227,.231),forward);
  float haze=1.-exp(-dist*(.000062+.000052*lane));
  sea=mix(sea,mist,.83*haze);
  return mix(sea,mix(vec3(.104,.151,.195),horizon,.44),exp(d.y*25.));
}

void main() {
  vec3 rd=normalize(basis*vec3((2.*uv0-1.)*view,-1.));
  if(panorama) {
    // Spend more vertical samples around the ocean horizon than at zenith.
    vec2 uv=uv0*2.-1.;
    float longitude=uv.x*3.14159265;
    float latitude=uv.y*(.42+.58*abs(uv.y))*1.57079633;
    rd=vec3(cos(longitude)*cos(latitude),sin(latitude),sin(longitude)*cos(latitude));
  }
  vec3 origin=eye+vec3(drift.x,0.,-drift.y);
  float high=smoothstep(1100.,3600.,origin.y);
  float mu=max(dot(sun,rd),0.);
  float storm=daylight.x, gold=daylight.y;
  vec3 bg=stratosphere(rd,high,mu);
  if(rd.y<0.) bg=mix(bg,openSea(origin,rd,bg,mu),smoothstep(0.,.023,-rd.y));

  float slant=pow(mu,5.);
  bg+=gold*vec3(1.,.452,.134)*(.051+.592*slant)*exp(-abs(rd.y-.021)*6.75);
  float vertical=abs(rd.y)<.00001?.00001:rd.y;
  float nearEdge=(355.-origin.y)/vertical;
  float farEdge=(3380.-origin.y)/vertical;
  float begin=max(0.,min(nearEdge,farEdge));
  float end=min(18900.,max(nearEdge,farEdge));
  float rayLength=max(0.,end-begin);
  float ramp=(.67+.26*storm)*smoothstep(3600.,16500.,rayLength);
  float jitter=textureLod(grain,gl_FragCoord.xy/256.,0.).r;
  // Four neighbouring rays visit disjoint quarters of a step. Interleave
  // the sub-intervals in 4x4 tiles and scramble their phase at the borders.
  if(storm>0.){
    float quarter=fract(dot(floor(gl_FragCoord.xy),vec2(.5,.75)));
    vec2 block=floor(gl_FragCoord.xy*.25);
    float rotation=textureLod(grain,(block+.5)/256.,0.).g;
    float group=fract(dot(floor(gl_FragCoord.xy*.5),vec2(.75,.5))+.25*floor(rotation*4.));
    jitter=mix(jitter,quarter+.25*group+.0625*jitter,storm);
  }
  float transmission=1.;
  vec3 sum=vec3(0.);
  float scatter=.276+.67*pow(mu,8.)+.72*pow(mu,84.);
  vec3 charge=vec3(cell.x,1140.,cell.z);
  float channelRange=(cell.z-origin.z)/(abs(rd.z)>.0001?rd.z:.0001);
  float path=1.;
  // At the edge of night the low sun lights the tops through a longer
  // column of cloud. Keep this path in the reflected panorama as well.
  float dawn=daylight.z;
  float grazing=dawn+gold;
  vec3 toward=normalize(sun+mix(vec3(-.3,.369,0.),vec3(-.075,.116,0.),grazing));
  vec3 solar=mix(warm,vec3(1.,.66,.4),high);
  solar=mix(solar,vec3(3.968,1.981,.714),dawn);
  solar=mix(solar,vec3(2.796,1.238,.178),gold);
  vec3 skyBounce=mix(vec3(.89,.83,.71),vec3(.25,.39,.75),grazing)*(1.-.51*gold);
  vec3 haze=mix(vec3(.057,.094,.148),vec3(.33,.329,.336),high);
  haze=mix(haze,vec3(.105,.147,.198)+vec3(.671,.348,.095)*slant,gold);
  for(int i=0;i<68;i++) {
    if(float(i)>=steps || rayLength<=0. || transmission<.009) break;
    float u=(float(i)+.5+(jitter-.5)*(.75+.25*storm))/steps;
    float ds=rayLength*(1.+ramp*(2.*u-1.))/steps;
    float t=begin+rayLength*u*(1.+ramp*(u-1.));
    vec3 pos=origin+rd*t;
    float density=clouds(pos,true);
    float fade=1.-smoothstep(4220.,12900.,t);
    density*=mix(fade,1.,high)*smoothstep(0.,.215,abs(rd.y)+.16*high+.115*min(1.,origin.y/560.));
    if(density>.001) {
      float shadow=clouds(pos+toward*56.,false)*(shadows<1.5?5.2:1.94);
      if(shadows>1.5) shadow+=clouds(pos+toward*(272.+grazing*113.),false)*2.62;
      if(shadows>2.5) shadow+=clouds(pos+toward*(812.+grazing*801.),false)*2.92;
      float altitude=smoothstep(390.,3190.,pos.y);
      float powder=1.-.67*exp(-density*4.3);
      float forward=exp(-shadow)*powder;
      float skyLight=exp(-.41*shadow);
      vec3 ambient=mix(vec3(.004,.008,.019),vec3(.087,.156,.236),altitude*altitude);
      vec3 lit=ambient*(1.15-.82*density)+vec3(.017,.036,.065)*skyLight;
      float exposure=mix(1.,.061+1.21*smoothstep(.565,1.,altitude)*skyLight,grazing);
      lit*=1.-.17*gold;
      lit+=solar*forward*scatter*(.16+2.71*altitude)*exposure;
      lit+=skyBounce*skyLight*altitude*(.118+.23*scatter);
      lit+=cell.w*electric*6.71*exp(-distance(pos,charge)*.00171);
      if(strike.w>.001) {
        vec3 offset=(pos-strike.xyz)*vec3(1.,.41,1.);
        lit+=strike.w*electric*1.55*exp(-length(offset)*.00398);
      }
      float occlude=1.-exp(-density*ds*.013*(1.-smoothstep(9300.,18700.,t)));
      float fog=1.-exp(-t*.000079);
      sum+=transmission*occlude*mix(lit,haze,fog*.69);
      transmission*=1.-occlude;
      if(t<channelRange) path=transmission;
    }

  }
  // Keep cool skylight on the sea even in the gaps in the warm deck.
  bg*=mix(vec3(1.),vec3(.562,.827,1.153),gold);
  vec3 col=sum+transmission*bg;
  if (rainBand>0.) {
    vec3 streak=vec3(rd.xz*17.,clock*.028+rd.y*1.6);
    streak.x+=rd.y*3.2+clock*.04;
    float curtain=smoothstep(.29,.692,turbulence(streak));
    vec3 fog=mix(vec3(.068,.106,.149),vec3(.22,.165,.131),pow(mu,8.));
    col=mix(col,fog,rainBand*.182*curtain*exp(-abs(rd.y-.054)*10.));
    col+=rainBand*warm*pow(mu,50.)*exp(-abs(rd.y-.031)*18.)*(.026+.087*(1.-curtain));
  }
  // Atmospheric scatter follows the direction of the storm. Only the
  // resolved bolt needs to be clipped against its projection plane.
  if(cell.w>.0001) {
    vec3 bearing=charge-origin;
    float cosine=dot(bearing,rd)/max(1.,length(bearing));
    col+=electric*cell.w*.018*smoothstep(-.33,.38,cosine);
  }
  if (cell.w>.0001 && channelRange>0.) {
    vec3 plane=origin+rd*channelRange;
    vec2 uv=vec2((plane.x-cell.x)/1040.+.5,plane.y/1635.);
    float contact=length(vec2((plane.x-cell.x)*.78,plane.y));
    float flare=exp(-contact/119.)*.79+.52*exp(-contact/34.);
    vec2 coord=vec2((clamp(uv.x,.001,.999)+cell.y)/3.,clamp(uv.y,0.,1.));
    float level=clamp(log2(channelRange*.00017),0.,3.);
    float visibility=exp(-channelRange*.000104)*pow(path,.55);
    float channel=textureLod(bolt,coord,level).a;
    float streamer=step(0.,uv.y)*(1.-smoothstep(.48,.98,uv.y));
    float light=flare*.7+channel*streamer*6.6;
    col+=electric*cell.w*light*visibility;
  }
  if(strike.w>.001) {
    vec2 direction=strike.xz-origin.xz;
    float dist=length(direction);
    // Project on the horizontal normal of the channel. Normalising
    // rd.xz at the poles would concentrate the glow into a sharp cone.
    vec2 bearing=direction*inversesqrt(1.+dot(direction,direction));
    float ahead=dot(bearing,rd.xz);
    float side=dot(vec2(-bearing.y,bearing.x),rd.xz);
    float glare=.041+.222*exp(-6.2*side*side)*smoothstep(-.143,.59,ahead)
                    +.328*exp(-94.*side*side)*smoothstep(.018,.722,ahead);
    col+=electric*strike.w*glare*exp(-dist*.012);
  }
  if(theatre==1.){
    float orbital=daylight.w;
    float limb=exp(-abs(rd.y+.041)*31.);
    vec3 rim=vec3(.057,.136,.346)+warm*.372*pow(mu,6.);
    col=mix(col,col*vec3(.219,.316,.511)+rim*limb*transmission,orbital);
  }else if(theatre==2.){
    col=col*vec3(1.48,1.02,.67)+vec3(.049,.024,.011);
    col+=warm*exp(-abs(rd.y)*4.)*.27;
  }else if(theatre==3.){
    col=col*vec3(.27,.31,.47)+vec3(.113,.041,.028)*exp(-abs(rd.y)*6.);
  }
  if(theatre==0.) col*=mix(vec3(.51,.72,.96),vec3(.952,.971,.915),gold);
  gl_FragColor=vec4(col,transmission);
}
