varying vec2 cloth;

float webbing(float d, float width, float pixel) {
  float r=max(.00002,.58*pixel);
  return smoothstep(-r,r,d+width)-smoothstep(-r,r,d-width);
}

void ripstop(inout vec3 body) {
  if(abs(cloth.x)<.5)return;
  float u=abs(cloth.x)-1.;
  float v=cloth.y;
  vec2 pixel=fwidth(vec2(u,v));
  float load=abs(fract(u+.5)-.5);
  float rib=abs(fract(u*2.+.5)-.5);
  float hem=min(v,1.-v);
  float weft=min(abs(v-.08),min(abs(v-.58),abs(v-.93)));
  float pitch=max(pixel.x,pixel.y*3.93);
  float tension=sin(u*7.8+v*11.2)*sin(u*4.56-v*9.4);
  float ridges=sin(43.*u+18.*v+2.4*sin(v*11.+u*2.48)+2.9*tension);
  float fibre=sin(36.*u+1.53*sin(v*26.4+u*4.3)+1.3*ridges);
  float pull=sin(103.*(load-weft*1.8)+2.2*ridges);
  body*=1.+(.079*ridges+.047*fibre+.113*pull*(1.-smoothstep(.0,.123,weft)))*(1.-smoothstep(.014,.099,pitch));
  body*=1.-.29*(1.-smoothstep(.0,.096,load))-.13*(1.-smoothstep(.0,.164,rib));
  float grid=webbing(fract(u*13.+.5)-.5,.042,13.*pixel.x)+webbing(fract(v*51.+.5)-.5,.042,51.*pixel.y);
  body*=1.-.24*grid*(1.-smoothstep(.012,.047,pitch));
  body*=1.-.31*webbing(load,.014,pixel.x)-.29*webbing(rib,.017,pixel.x*2.)-.22*webbing(weft,.0038,pixel.y);
  body+=vec3(.059,.042,.024)*webbing(load-.02,.0029,pixel.x);

  float tip=4.5-abs(u-4.5);
  float cuff=webbing(hem,.05,pixel.y);
  float patches=webbing(load,.018+.143*(1.-smoothstep(.0,.053,hem)),pixel.x)*cuff;
  float tabs=webbing(weft,.019,pixel.y)*webbing(load,.03+.057*(1.-smoothstep(.0,.016,weft)),pixel.x);
  if(cloth.x<0.)patches+=.88*tabs;
  float edge=webbing(hem,.013,pixel.y)+webbing(tip,.18,pixel.x)+patches;
  body*=1.-.22*cuff;
  body=mix(body,body*.095+vec3(.012,.014,.021),clamp(edge,0.,1.));
  // The inlet sees only reflected light inside the pressurised wing.
  if(gl_FrontFacing!=(cloth.x>0.))body*=mix(.59,.032,smoothstep(.0,.133,v));
}
