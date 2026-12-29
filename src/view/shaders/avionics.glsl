// Filter the edge as well as the coverage of subpixel struts.
float bayBand(float v, float halfWidth, float aa) {
  return (1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(v)))*min(1.,1.58*halfWidth/aa);
}

// Follow the sightline from the windscreen into the gunship. The rear
// mounts follow an elliptical ring about the airframe's vertical axis.
// Intersect it in local metres so the bank, nose and light move together.
vec3 bridgeBay(vec3 p, vec3 eye, float paneWidth) {
  vec3 n=normalize(vec3(1.33*p.x,4.1,p.z-12.7));
  vec3 ray=normalize(-eye-.12*n);
  vec2 origin=vec2(p.x,(p.z-12.7)*.81);
  vec2 along=vec2(ray.x,ray.z*.81);
  float a=dot(along,along), b=dot(origin,along);
  float disc=b*b-a*(dot(origin,origin)-14.44);
  if (disc<=0. || b>=0.) return vec3(0.);
  float t=(-b-sqrt(disc))/max(.001,a);
  vec2 hit=origin+along*t;
  float level=p.y+ray.y*t;
  float x=atan(hit.x,hit.y)*3.8;
  float aa=clamp(paneWidth*(1.+.11*t),.012,.238);
  vec3 steel=vec3(.066,.099,.135);
  vec3 amber=vec3(1.,.24,.046);
  vec3 gold=vec3(.9,.61,.357);
  float bar=level-5.64+.083*abs(x);
  float post=abs(fract((x+.124*bar)*.36)-.5)*2.778;
  float arch=bayBand(post-.069,.029,aa);
  float wall=bayBand(bar,.048,aa);
  float lamp=bayBand(bar+.106,.021,aa)*bayBand(x+.629,.342,aa);
  vec3 light=steel*(.027+.36*wall+.21*arch);
  light+=gold*(lamp+.083*exp(-5.*length(vec2(.55*(x+.628),bar+.118))));
  light*=bayBand(level-4.85,1.21,aa);

  // The paired instrument hoods stand clear of the rear frame.
  vec3 middle=p+ray*(.63*t);
  float across=atan(middle.x,(middle.z-12.7)*.81)*4.45;
  float ax=abs(across);
  float comb=middle.y-4.37+.042*ax;
  float hood=bayBand(ax+max(0.,comb-.38)*.88-1.44,.85,aa)
            *smoothstep(-.2,.1,comb)*(1.-smoothstep(.805-aa,.805+aa,comb));
  float chamfer=abs(ax-1.44)+.88*max(0.,comb-.38);
  float rim=max(bayBand(chamfer-.847,.04,aa),bayBand(comb-.785,.032,aa));
  float spill=exp(-3.7*abs(across+1.63));
  vec3 top=steel*(.036+.68*rim+.31*bayBand(chamfer-.516,.114,aa));
  top+=gold*spill*rim*.173;
  float slat=bayBand(comb-.634,.012,aa);
  float chin=bayBand(chamfer-.488,.029,aa);
  float shield=bayBand(comb-.42,.14,aa)*bayBand(chamfer,.46,aa);
  top+=steel*(.49*slat+.38*chin+shield*(.11+.29*spill));
  top+=vec3(.022,.051,.055)*shield*.46;
  vec3 cabin=mix(light,top,hood);

  // The forward coaming hides the bottom of each hood.
  vec3 panel=p+ray*max(.34,.265*t);
  float sill=panel.y-4.552+.084*abs(panel.x)+.021*(20.-panel.z);
  float rib=bayBand(sill-.12,.039,aa);
  vec3 desk=steel*(.013+.39*rib+.14*bayBand(sill+.063,.025,aa));
  float pos=panel.x+.19*(panel.y-4.55);
  float cell=floor(pos*7.);
  float scale=salt(vec2(cell,8.));
  float slot=bayBand(sill-.03,.021,aa)*bayBand(fract(pos*7.)-.5,.213,min(.48,aa*7.));
  float bank=bayBand(abs(pos)-1.26,.306,aa)+bayBand(pos+3.71,.114,aa);
  desk+=mix(amber,gold,scale*scale)*slot*(.28+scale*scale)*bank;
  desk+=steel*bayBand(abs(pos)-2.38,.59,aa)*bayBand(sill-.028,.018,aa)*.24;
  vec3 result=mix(desk,cabin,smoothstep(.14-aa,.14+aa,sill));
  return result*smoothstep(0.,1.45,disc)*(1.-smoothstep(.184,.5,paneWidth));
}
