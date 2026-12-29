// A flush steel turntable inside the deck elevator. Coordinates are metres,
// local on the moving segment and in the bay frame beyond the bearing.
uniform sampler2D grain, mirrorImage;
uniform float mirrorStrength;
varying vec2 point, lane, passage;
varying vec3 viewRay;
varying vec4 projected;

float sampleGrain(vec2 p) {return texture2D(grain,p/256.).r;}
#include <lashing>

void main(){
  float r=length(lane);
  if(passage.y<0.) discard;
  float dr=max(.0001,fwidth(r)*.53);
  float circular=atan(point.y,point.x+.00003);
  float angle=atan(lane.y,lane.x+.00003);
  float inside=1.-smoothstep(.615-dr,.615+dr,r);
  vec2 p=mix(lane,point,inside);
  float oil=sampleGrain(p*8.5);
  float grit=sampleGrain(p*257.);
  float scuff=sampleGrain(p*vec2(10.,240.));
  float machining=sampleGrain(vec2(r*273.,(r<.615?circular:angle)*8.));
  float pool=exp(-r*r*.39);
  float light=.034*exp(-r*r*.069)+.075*pool;
  vec3 steel=vec3(.006,.009,.011)+light*vec3(.72,.91,1.);
  steel*=.69+.24*oil+.34*grit+.22*scuff;
  // Mill scale and expansion joints on the fixed plates.
  vec2 seam=abs(mod(lane+vec2(.78,.52),vec2(1.56,1.04))-vec2(.78,.52));
  vec2 width=max(vec2(.0001),.58*fwidth(lane));
  float edge=max(bevel(.78-seam.x,.004,width.x),bevel(.52-seam.y,.004,width.y));
  steel*=1.-.58*edge;
  float guide=bevel(abs(lane.x)-1.02,.018,width.x);
  steel=mix(steel,vec3(.388,.194,.048),guide*(.68+.49*grit)*pool);
  // Replaceable steel wear surface with a turned lip, a shadow gap and
  // recessed bolts on independent hole circles either side of the bearing.
  vec3 shoePlate=vec3(.135,.154,.16)*(.42+.61*machining+.26*grit+.21*oil);
  float track=bevel(r-.654,.053,dr);
  vec3 base=mix(steel,shoePlate,inside);
  base=mix(base,vec3(.018,.023,.026)*(.6+.8*machining),track);
  base+=vec3(.27,.284,.282)*bevel(r-.699,.006,dr);
  base+=vec3(.172,.194,.204)*bevel(r-.611,.008,dr);
  base*=1.-.836*bevel(r-.628,.014,dr);
  base*=1.-.48*bevel(r-.471,.003,dr);
  float pitch=3.14159265/10.;
  float hatch=bevel(cell(angle,pitch),.062,dr*1.8);
  base=mix(base,vec3(.37,.126,.018),hatch*bevel(r-.665,.015,dr)*(.42+.71*grit));
  float bolt=length(vec2(r-.544,.544*cell(circular,pitch)));
  base*=1.-.92*bevel(bolt,.014,dr);
  base+=vec3(.187,.186,.173)*bevel(bolt-.009,.0026,dr);
  float notch=bevel(cell(circular,.5*pitch),.006,dr*1.8)*bevel(r-.581,.012,dr);
  base*=1.-.73*notch;
  // Softbox and edge lights reflected by brushed metal.
  float scatter=.25+.5*scuff+.23*grit;
  float direct=1.-smoothstep(1.38,2.61,abs(passage.x+(.5-oil)*.316));
  float lightPath=exp(-.138*passage.y)*(.146+.854*direct);
  float bar=1.-.48*bevel(cell(passage.x,.97),.05,.03+.007*passage.y);
  float reflection=exp(-.47*abs(passage.y-5.37));
  base+=lightPath*vec3(.081,.156,.24)*(.31+scatter+reflection*1.85)*bar;
  // Recessed floor drains beside the yellow lanes. Sampling by the
  // projected tooth pitch prevents stippling at grazing angles.
  float drain=bevel(abs(lane.x)-1.254,.089,width.x);
  float grille=bevel(cell(lane.y,.064),.012,width.y);
  base*=1.-drain*(.77-.66*grille)*(1.-smoothstep(.043,.11,width.y));
  base+=.128*bevel(abs(abs(lane.x)-1.254)-.094,.005,width.x)*pool;
  float glint=exp(-pow(abs(lane.x+.49-.22*lane.y)*6.,2.));
  float fill=exp(-abs(lane.x-.7-.19*lane.y)*6.);
  base+=scatter*pool*(vec3(.194,.126,.076)*glint+vec3(.173,.24,.296)*fill);
  // Lift door contact shadows fall across the recessed track.
  float contact=abs(abs(passage.x)-2.14);
  float post=exp(-2.7*contact-1.47*abs(passage.y-11.8));
  float jamb=exp(-2.5*abs(abs(passage.x)-1.614)-2.23*abs(passage.y-11.81));
  base*=1.-min(.83,.72*post+.78*jamb);
  float gate=exp(-abs(abs(passage.x)-1.45)*4.-abs(passage.y-12.31)*2.);
  base+=vec3(.45,.157,.035)*gate*(.38+.8*scatter)*.69;
  float side=sign(point.x);
  vec2 shoe=point+vec2(-.19*side,.076*side+.047);
  shoe.x+=.13*side*shoe.y;
  float feet=dot(shoe,shoe*vec2(44.,24.));
  float tread=dot(shoe,shoe*vec2(221.,80.));
  base*=1.-.72*exp(-feet);
  base*=1.-.385*exp(-r*r*2.1);
  if(mirrorStrength>0. && projected.w>.0){
    vec2 uv=projected.xy/projected.w;
    vec2 crop=smoothstep(vec2(0.),vec2(.028),min(uv,1.-uv));
    vec2 grainRay=mix(vec2(.008,.065),vec2(.007,.022),inside);
    vec2 offset=(vec2(grit,mix(scuff,machining,inside))-.5)*grainRay;
    vec3 reflection=textureLod(mirrorImage,uv+offset,1.21+.88*oil+.61*(1.-inside)).rgb;
    float fresnel=.064+.936*pow(1.-abs(normalize(viewRay).y),4.);
    float cover=mirrorStrength*crop.x*crop.y*(mix(.866,.132,inside)+pool*(.11+.48*inside))*fresnel*scatter;
    base=mix(base,reflection,min(1.,cover));
  }
  // Four hardpoints at fixed plate junctions around the turntable,
  // then the coarser grid of the surrounding hangar deck.
  vec2 tie=mod(abs(lane)+vec2(.78,1.04),3.12)-1.56;
  tie=mix(-tie,tie,step(vec2(0.),lane));
  float socket=length(tie);
  float footprint=max(width.x,width.y);
  if(socket<.15 && footprint<.11) {
    vec3 metal=base;
    lashing(metal,tie,socket,footprint,viewRay,1.,grit,oil,vec3(.04,.057,.078));
    float lights=.37+.58*pool+.6*lightPath;
    float coverage=.76*(1.-smoothstep(.115,.15,socket));
    base=mix(base,metal*lights,coverage);
  }
  gl_FragColor=vec4(base*(1.-.94*exp(-tread)),1.);
}
