uniform vec4 lens,lensLight;
uniform bool coated;
// Pressure glass has a clear sightline. A bevel catches the sun at
// grazing angles near the temples, above the gun and horizon lines.
vec4 beads(vec2 p,float t,float stretch) {
  float column = fract(sin(floor(p.x)*13.31)*317.17);
  vec2 moving = p+vec2(0.,t*(column+.25)+column*13.);
  float h = fract(sin(dot(floor(moving), vec2(53.2,16.7)))*463.2);
  vec2 q = fract(moving)-.5;
  // Independent offsets along and across the slipstream break up
  // parallel rivulets. Leave room for each bead's whole contact patch.
  q.y += (fract(h*36.82)-.5)*mix(.29,.56,smoothstep(.4,.95,stretch));
  q.x += .54*(fract(h*9.72)-.5)+.019*sin(q.y*16.+h*31.);
  // A sliding contact patch tapers upstream. The bright caustic
  // sits opposite the smaller glint on the outside surface.
  q.x *= 1.-.39*q.y;
  q.y *= stretch;
  float r = length(q)*mix(6.9,18.,fract(h*18.26));
  float axis = dot(normalize(q+vec2(.0001)),normalize(lensLight.xy*.7+vec2(.24,.94)));
  float hot = max(axis,0.);
  float focus = hot*hot*hot*hot;
  float glint = smoothstep(.8,1.,-axis)*(1.-smoothstep(.06,.27,abs(r-.61)));
  float shine = (.048+.69*focus)*smoothstep(.4,.82,r)+.52*glint;
  float body = (1.-smoothstep(.81,1.1,r))*smoothstep(.41,.64,h);
  return vec4(q.x,-q.y,shine,.135+.11*r+shine)*body;
}

vec4 visor(){
  vec2 pos=vec2(gl_FragCoord.x,lens.y-gl_FragCoord.y);
  vec2 p = pos.xy/lens.xy*2.-1.;
  float d = dot(p,p);
  vec4 drop = vec4(0.);
  if (d>.18 && lensLight.w>.001) {
    vec2 a = vec2((pos.x-.5*lens.x)*(1.+.086*p.y),pos.y)/lens.y;
    drop = (beads(a*14.7,lens.z*1.2,.73)+beads(a*39.,lens.z*.23,.91)*.61+
      beads(a*vec2(24.,11.75),lens.z*1.96,.56)*.48)*smoothstep(.18,.97,d)*lensLight.w;
  }
  vec2 v = abs(p);
  float edge = v.y+.22*v.x*v.x*v.x*v.x;
  float source = .36+.64*smoothstep(-.41,.93,lensLight.z);
  float highlight = source*exp(-abs(edge-1.084)*112.)*max(0.,-p.y);
  drop.z+=highlight*.19;
  return drop*lens.w;
}
// The fallback attenuates the finished image in the same order as
// the separate WebGPU glass, including the metalwork around the rim.
float transmission() {
  vec2 v=abs(screen*2.-1.);
  float edge=v.y+.22*v.x*v.x*v.x*v.x;
  float glaze=.11*smoothstep(.21,1.72,dot(v,v))+.15*smoothstep(.9,1.19,edge);
  float gasket=.37*smoothstep(1.083,1.143,edge);
  return 1.-lens.w*(glaze+gasket);
}

// Distance to the two swept aperture leaves at the native lens sample.
// The three facets at the chin meet the offset V of the closing iris.
uniform vec3 housing;
float seat(float t, float w) {
  return 1.-smoothstep(max(0.,w-.83),w+1.13,abs(t));
}
vec3 rimLight(vec3 view, vec3 sky) {
  float scale=min(lens.x/1152., lens.y/720.);
  vec2 halfSize=lens.xy*(.5/scale);
  vec2 p=(screen*2.-1.)*halfSize-housing.xy;
  vec2 v=abs(p)/halfSize;
  if(max(v.x,v.y)<.802)return view;
  bool crown=p.y>0.;
  float x=abs(p.x), y=abs(p.y);
  float arc=v.x*v.x;
  float rib=clamp((x-.48*halfSize.x)*.39,0.,9.)-clamp((x-.624*halfSize.x)*.52,0.,9.);
  float catchV=13.-min(13.,x*.72)+clamp((x-50.)*.42,0.,5.);
  float slope=arc*(23.+7.*arc);
  float top=crown?-9.+slope+.74*rib:-.4+23.*arc*arc+rib-catchV;
  float detent=abs(y-.52*halfSize.y);
  float gate=clamp(1.-max(0.,detent-21.)*.026,0.,1.);
  float cheek=clamp((v.y-.52)*67.,0.,35.);
  float side=-10.+27.*gate+1.36*cheek;
  float radius=crown?62.:78.;
  vec2 wall=halfSize-abs(p)-vec2(side,top)-5.;
  vec2 corner=radius-wall;
  float d=radius-length(max(vec2(0.),corner))-min(0.,max(corner.x,corner.y));
  if(d>42.)return view;
  vec3 bounce=sqrt(min(vec3(1.),sky*.5));
  float facing=max(0.,.5+.5*dot(normalize(p),normalize(lensLight.xy+vec2(.31,.47))));
  float incident=.483+.54*facing*facing*facing;
  vec3 rubber=vec3(.018,.023,.029);
  vec3 steel=vec3(.348,.441,.52)*incident+.63*bounce;
  vec3 gold=vec3(.9,.54,.273)*(.43+.32*incident+.51*bounce.g);
  float tangent=sin(dot(p,vec2(.036,.057))+lensLight.x*9.);
  float glint=pow(tangent*tangent,5.);
  vec3 seatLight=mix(steel,gold,.24+.76*gate);
  float keeper=(1.-smoothstep(.68,.74,v.y))*smoothstep(.924,.975,v.x);
  vec3 metal=rubber*(.81+.27*random(floor(p*1.7)));
  metal+=steel*(.41*seat(d+1.5,1.02)+.14*seat(d+11.,3.1)+.23*seat(d+16.4,1.));
  metal+=seatLight*(.29+.67*keeper+.45*glint)*seat(d+5.8,.91);
  metal+=gold*.21*seat(d+8.1,1.1)*keeper;
  if(keeper>0.){
    float screw=length(vec2(wall.x+12.,detent-12.));
    metal=mix(metal,.41*rubber,1.-smoothstep(3.1,4.86,screw));
    metal+=steel*(.34*seat(screw-4.1,.91)+.21*seat(screw-1.37,.63));
  }
  float shade=1.-smoothstep(0.,42.,d);
  vec3 glass=view*(1.-.46*shade*shade);
  glass+=steel*((.33+.52*glint)*seat(d-.33,.87)+.23*seat(d-2.4,1.3));
  glass+=steel*.091*seat(d-7.-3.*arc,.52);
  return mix(metal,glass,smoothstep(-1.,1.31,d));
}
