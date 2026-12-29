// Shared across the sky's distant sea and the resolved displacement grid.
// Coordinates are in the ship frame. The bow is at -240 m, stern at +60.
uniform vec4 hull;
uniform int landingSite;
float wake(vec2 water, float turbulence) {
  if(landingSite==1)return 0.;
  vec2 p=mat2(hull.z,hull.w,-hull.w,hull.z)*(water-hull.xy);
  if(landingSite==2) {
    // Four semi-submerged columns. The advancing front breaks on the
    // windward quadrant and leaves a thinner collar on the lee side.
    if(abs(p.x)>52.||abs(p.y+58.5)>51.)return 0.;
    vec2 post=vec2(p.x-25.*sign(p.x),p.y+(p.y< -58.5?82.:35.));
    float r=length(post), edge=r-6.46;
    float front=clamp(dot(post,vec2(.44,-.90))/max(.1,r),0.,1.);
    float surge=.5+.5*sin(.136*p.x-.23*p.y+clock*1.73+2.7*turbulence);
    float wash=abs(edge-.64*surge+1.12*turbulence);
    float froth=exp(-wash*(.53-.28*front))*(.75+front*(.38+.51*surge));
    float arc=sin(2.34*edge-clock*2.8+turbulence*4.);
    return min(1.,froth+.31*(.51+.48*arc)*exp(-.166*abs(edge)));
  }
  float downstream=p.y+240.;
  if(downstream<0. || downstream>2080. || abs(p.x)>736.) return 0.;
  float stern=max(p.y-58.,0.);
  float mixWidth=6.+.027*downstream;
  float bend=sin(p.y*.013-clock*.41)*min(9.,stern*.015);
  float x=abs(p.x+bend+turbulence*mixWidth);
  float side=24.*smoothstep(-16.,91.,downstream);
  float bow=exp(-abs(x-side-2.)*.095)*smoothstep(0.,41.,downstream);
  bow*=1.-smoothstep(296.,366.,downstream);
  // The bow wave diverges into the Kelvin wedge. Trailing crests fade
  // more quickly than the gas entrained by the screws.
  float run=max(0.,downstream-18.);
  float beam=x-8.-run*.331;
  float ripple=sin(beam*.35+downstream*.034-clock*2.74+turbulence*2.);
  float ridge=exp(-abs(beam)/(6.+run*.025));
  float waves=ridge*(.65+.35*ripple)*smoothstep(2.,78.,run)*exp(-.00204*run);
  float quarter=x-20.-stern*.168;
  float divergence=exp(-abs(quarter)/(5.+stern*.034))*.48*exp(-stern*.0025);
  float phase=smoothstep(-11.,31.,p.y-58.);
  float screws=exp(-abs(x-12.-.016*stern)/(6.+.03*stern));
  float aeration=1.-smoothstep(16.+.018*stern,36.+.065*stern,x);
  float surge=phase*(.39*aeration+.61*screws+divergence)*exp(-.00193*stern);
  return min(1.,.94*bow+.81*waves+surge)*(1.-smoothstep(1680.,2040.,downstream));
}
