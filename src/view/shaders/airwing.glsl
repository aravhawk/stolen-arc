// One marking set in aircraft coordinates. The folded tip moves in Y
// while the mainplane runs in X. All dimensions below are metres.
varying float airframe;
uniform sampler2D finNumbers;

float band(float d,float width) {
  float a=0.64*fwidth(d)+0.0007;
  return (1.-smoothstep(width-a,width+a,abs(d)))*min(1.,1.55*width/a);
}
float panel(vec2 d,vec2 width) {
  return band(d.x,width.x)*band(d.y,width.y);
}

void airwing(inout vec3 paint,vec3 axis,vec2 plane,float grime,float drip,float saltWear,out float weld,out float occlusion) {
  float x=abs(hullPoint.x), h=hullPoint.y, z=hullPoint.z;
  float spine=smoothstep(2.29,2.68,h);
  vec3 ink=vec3(.014,.024,.032);
  vec3 primer=vec3(.342,.062,.023);
  vec3 enamel=vec3(.7,.689,.593);
  float tail=step(x,2.38)*step(1.038,x)*step(-z,7.)*step(z,-2.825)*smoothstep(2.53,2.77,h);
  float mainplane=step(1.54,x)*step(h,2.58);
  float folded=step(4.51,x)*smoothstep(2.1,2.29,h);
  float chord=z+.951*x;
  float engine=band(x-.84,.703)*smoothstep(1.9,2.3,h)*(1.-smoothstep(2.48,2.71,h));
  float elevator=step(z,-4.242)*mainplane;
  // Hinges, removable access panels and ventilation gills. Keep panel
  // joints out of the canopy, radome and the step at the tailplane.
  vec2 uv=plane*vec2(.69,.72);
  float seamU=seam(uv.x+.124,.008);
  float seamV=seam(uv.y+.535,.008);
  float rivet=max(seam(uv.x+.098,.009)*seam(uv.y*10.,.074),seam(uv.y+.556,.007)*seam(uv.x*10.,.074));
  float bay=band(z+3.36-.044*x,.028);
  float slat=band(chord-2.76,.026)*step(2.25,x);
  float control=band(chord-1.23,.03)*step(2.9,x);
  float flap=band(x-3.17,.016)*step(z,-3.36);
  float fold=band(z+3.44+.13*h,.019)*folded;
  float stabilizer=band(z+2.79+x*.894,.018)*elevator;
  float spoiler=band(z+6.205+.109*(h-3.),.024)*tail;
  float hinges=max(max(max(bay,slat),max(flap,control))*mainplane,max(fold,max(stabilizer,spoiler)));
  float maintenance=panel(vec2(x-.83,z+2.04),vec2(.32,.84))*spine;
  float door=band(max(abs(x-.83)-.32,abs(z+2.04)-.84),.023)*spine;
  float inlet=panel(vec2(x-.809,z+3.83),vec2(.33,.49))*spine;
  float path=band(x-1.96,.032)*band(z+1.96,1.16)*mainplane;
  float skin=band(x-.02,.196)*band(z+.782,1.81)*spine;
  float anti=band(x,.79)*smoothstep(1.54,1.83,z)*smoothstep(2.,2.57,h);
  weld=max(.56*max(seamU,seamV),max(hinges,door));
  paint*=.84+.08*grime+.095*step(.5,salt(floor(uv)));
  paint*=1.-.11*maintenance-.25*skin;
  paint=mix(paint,ink,max(inlet*(1.-.34*seam(z*7.3,.14)),.86*anti));
  paint=mix(paint,ink,path);
  // Heat-darkened engine fairings and their removable wraparound clamps.
  float tailPipe=(1.-smoothstep(-5.39,-4.13,z))*engine;
  paint=mix(paint,vec3(.076,.073,.063)*(1.-.28*drip),.8*tailPipe);
  paint=mix(paint,ink,.82*band(z+5.32,.043)*engine);
  paint=mix(paint,enamel,.62*band(z+5.417,.022)*engine);
  // The fin carries its flight's stripe, rudder hinge and individual
  // stencil number. The two faces read in opposite directions.
  float top=tail*smoothstep(4.34,4.38,h);
  float sash=h+.16*(z+5.87);
  float badge=band(sash-4.53,.134)*tail;
  float stripe=band(sash-4.311,.043)*tail;
  float warning=folded*band(h-3.66,.143);
  float lower=band(x-3.967,.162)*mainplane*(1.-elevator);
  paint=mix(paint,ink,.962*max(top,max(.63*folded,.66*lower)));
  paint=mix(paint,primer,max(badge,warning));
  paint=mix(paint,enamel,max(stripe,max(band(h-3.416,.03)*folded,band(x-4.175,.031)*mainplane))*.86);
  vec2 grid=vec2(mod(airframe+.001,4.),floor((airframe+.001)*.25));
  float face=sign(plateNormal.x)*(gl_FrontFacing?-1.:1.);
  vec2 finUV=vec2((z+5.52)*face,h-3.547)/vec2(1.53,.765);
  vec2 wingUV=vec2(2.906-x,z+2.323)/vec2(1.59,.795);
  float side=step(0.,hullPoint.x);
  vec2 coord=mix(wingUV,finUV,tail);
  vec2 st=(grid+vec2(.5)+vec2(1.,-1.)*clamp(coord,vec2(-.495),vec2(.495)))*.25;
  float number=texture2D(finNumbers,vec2(st.x,1.-st.y)).a;
  number*=step(max(abs(coord.x),abs(coord.y)),.494)*max(tail,mainplane*side*step(.7,axis.y));
  paint=mix(paint,ink,number);
  vec2 id=vec2(x-2.952,z+2.327);
  float bars=panel(id,vec2(.798,.118));
  float disk=band(length(id),.485);
  float mark=band(id.y-.71*abs(id.x)+.12,.093)*band(id.x,.34);
  float heraldry=mainplane*(1.-side)*step(.7,axis.y);
  paint=mix(paint,ink,.88*max(disk,bars)*heraldry);
  paint=mix(paint,enamel,mark*heraldry*.83);
  paint*=(.64+.24*grime+.115*drip+.073*saltWear)*(1.-.72*weld-.34*rivet);
  float root=band(x-1.576,.38)*band(z+4.91,1.63)*(1.-smoothstep(2.49,2.9,h));
  occlusion=(.31+.69*smoothstep(.91,2.64,h))*(1.-.46*root)*(1.-.37*hinges);
  occlusion*=1.-.25*max(tailPipe,folded);
  occlusion*=1.-.34*number-.19*top;
}
