varying vec2 screen;
uniform sampler2D bloomLarge;

float random(vec2 p) {
  return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}
#include <visor>

// View of the paired sun stops between the optical insert and pressure glass.
// The top plate closes over a tongue on the bottom one. Both meet along the
// same dogleg, so there cannot be a pinhole when the camera changes sides.
uniform vec2 stops;
void main() {
  float scale=min(lens.y/720.,lens.x/1110.);
  vec2 halfSize=lens.xy*(.5/scale);
  vec2 p=vec2(screen.x-.5,.5-screen.y)*2.*halfSize;
  float x=abs(p.x);
  float side=x/halfSize.x;
  float lip=14.-min(23.,x*.765)+clamp((x-57.)*.41,0.,9.);
  lip+=clamp((x-.408*halfSize.x)*.31,0.,10.);
  lip-=clamp((side-.623)*59.,0.,5.)+clamp((x-.671*halfSize.x)*.144,0.,24.);
  float top=-p.y+lip-(halfSize.y+43.)*stops.x;
  float low=p.y-lip-(halfSize.y+43.)*stops.y;
  bool brow=top>low;
  float d=max(top,low)+2.16;
  if(d< -56.) discard;
  float open=brow ? stops.x:stops.y;
  float gap=.5*(stops.x+stops.y);
  float z=d-(5.+open*9.);

  // Sample the grain on the moving leaf. The return picks up light
  // from the scene through the opening until the gasket meets.
  vec2 local=vec2(p.x,d);
  float tint=.5+.5*sin(local.x*.016-2.32*open+z*.012);
  float finish=random(floor(local*1.23));
  float rough=.73+.12*random(floor(local*vec2(.027,1.48)))+.15*finish;
  float b=.32+.68*tint;
  vec3 environment=mix(vec3(.61,.764,.882),vec3(.794,.51,.339),smoothstep(.55,.88,screen.x));
  float incident=.33+.41*gap;
  vec3 sky=sqrt(clamp(textureLod(bloomLarge,screen,0.).rgb,0.,1.));
  vec3 steel=(environment*(.47+.51*pow(tint,7.))+.42*sky*gap)*rough;
  vec3 gold=mix(vec3(.82,.49,.219),vec3(1.,.894,.596),pow(tint,6.))*rough;
  vec3 rubber=vec3(.022,.029,.038)*(.68+finish*.56);
  vec3 casing=rubber+steel*(.021+.014*b);
  vec3 metal=casing*(.49+.51*exp(-d*.007));
  if(z<84.) {
    float bevel=seat(z-13.4,2.6)+.92*seat(z,1.1);
    metal+=steel*(incident+.27)*(.23*seat(z-5.,5.)+.56*bevel+.125*seat(z-19.,5.5));
    metal+=steel*(.1*seat(z-40.,12.)+.32*seat(z-26.,.86));
    metal=mix(metal,rubber*.38,.73*seat(z-9.,1.5)+.71*seat(d-1.,2.14));
    metal+=gold*(.31+.27*gap)*seat(z-5.,1.19);
    float shoulder=z-45.-clamp((x-91.)*.44,0.,9.)+clamp((x-202.)*.27,0.,20.);
    metal+=steel*(.171*seat(shoulder,1.)+.057*seat(shoulder+8.7,4.7));
    metal*=1.-.68*seat(shoulder-3.,1.51);
    // A stepped machined rebate sits just aft of the two polished faces.
    float glint=max(0.,1.-abs(tint*2.-.21*gap-.38));
    metal+=steel*.34*glint*glint*seat(z-17.1,1.41);
    vec2 pad=vec2(x-.729*halfSize.x,z-34.);
    float seatWidth=18.+.21*clamp(35.-abs(pad.x),0.,35.);
    float ridge=length(vec2(max(0.,abs(pad.x)-43.),pad.y))-seatWidth;
    metal=mix(metal,casing+.095*steel,1.-smoothstep(-1.,1.,ridge));
    metal+=steel*(.25*seat(ridge,.93)+.17*seat(ridge+4.9,1.2));
    metal*=1.-.88*seat(ridge+2.37,1.24);
    vec2 hole=vec2(abs(pad.x)-44.,pad.y);
    float screw=length(hole);
    float hex=max(abs(hole.x),dot(abs(hole),vec2(.5,.866)));
    metal=mix(metal,rubber*.26,seat(screw,10.32));
    float rim=.54+.37*hole.y/max(.1,screw);
    metal+=steel*(.34*seat(screw-10.6,.94)+rim*seat(screw-6.6,2.13));
    metal=mix(metal,rubber*.24,seat(hex,3.7));

    // Two witness lines on the stop pins register when the seal takes load.
    float key=abs(pad.x)+.45*clamp(z-26.,0.,14.);
    float width=1.-smoothstep(15.,17.,key);
    float lock=width*seat(z-17.,29.);
    metal=mix(metal,casing*.38,lock);
    metal+=steel*lock*(.28*seat(key,12.)+.55*seat(key-12.5,.75)+.21*seat(key-7.8,1.11));
    float tooth=abs(pad.x-(brow?1.:-1.)*open*6.8);
    vec3 paint=vec3(1.,.589,.187)*rough*(.73+.17*b);
    metal=mix(metal,paint,seat(tooth,2.72)*seat(z-8.,18.));
    metal+=gold*seat(z-5.,1.32)*(1.-smoothstep(12.,37.,x))*.64;
    metal*=1.-.77*seat(d-1.,2.37);
  }
  float hood=exp(-max(0.,-d)*.098)*smoothstep(-56.,-43.,d);
  float alpha=smoothstep(-1.5,1.31,d);
  // The WebGPU coating sits above both layers. Apply the same
  // transmission to this second pass when the visor runs on GL.
  if(!coated && lens.w>0.)metal*=transmission();
  gl_FragColor=vec4(metal*alpha,alpha+(1.-alpha)*.17*hood);
}
