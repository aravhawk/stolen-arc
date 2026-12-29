uniform sampler2D colorTex, depthTex, softTex, bloomSmall, bloomMedium, bloomLarge;
uniform vec2 pixel, extent, depthRange;
uniform vec4 jets[4], columns[4];
uniform float clock, portrait, detail, resolve, bay,focusLimit;
uniform bool singleSample, instruments;
uniform int nozzleCount;
varying vec2 screen;

float random(vec2 p) {
  return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
}
float rangeAt(vec2 p) {
  return depthRange.x / (1.-depthRange.y*texture2D(depthTex,p).r);
}
uniform sampler2D shadeTex;
float occlusion() {
  if(detail==0.) return 1.;
  vec4 center=texture2D(shadeTex,screen);
  if(center.g==1.) return 1.;
  vec2 stepPx=1./vec2(textureSize(shadeTex,0));
  vec2 metric=vec2(12.,12./255.);
  float width=.002+.009*dot(center.gb,metric);
  float weight=4.;
  float total=4.*center.r;
  for(int j=-1;j<=1;j++){
    for(int i=-1;i<=1;i++){
      if(i==0 && j==0) continue;
      vec4 s=texture2D(shadeTex,screen+stepPx*vec2(i,j));
      float dz=dot(s.gb-center.gb,metric)/width;
      float dn=s.a-center.a;
      float k=(i==0 || j==0 ? 2. : 1.)*exp2(-dz*dz-7.*dn*dn);
      weight+=k;
      total+=k*s.r;
    }
  }
  return total/weight;
}

// Perpendicular distance from the viewing ray to each exhaust. The
// footprint grows with entrained air, then dies away at the wet deck.
vec2 refraction(vec2 uv,float depth) {
  vec3 ray=vec3((uv*2.-1.)*extent,-1.);
  float inv=1./dot(ray,ray);
  vec2 offset=vec2(0.);
  for(int i=0;i<4;i++){
    if(i>=nozzleCount) break;
    vec3 origin=jets[i].xyz;
    vec3 axis=columns[i].xyz;
    vec3 across=axis-ray*(dot(axis,ray)*inv);
    float along=-dot(origin,across)/max(.000001,dot(across,across));
    if(along<=0. || along>=columns[i].w) continue;
    vec3 p=origin+along*axis;
    float z=dot(p,ray)*inv;
    if(z<.08 || z>depth) continue;
    vec3 d=p-z*ray;
    float radius=(.073+.235*along)*jets[i].w;
    float r=dot(d,d)/(radius*radius);
    if(r>1.) continue;
    float heat=smoothstep(0.,.31,along)*(1.-smoothstep(.67,1.,along/columns[i].w));
    float phase=33.*along+dot(d,vec3(32.,-31.,9.))-clock*24.;
    vec2 wave=vec2(sin(phase+1.6*sin(phase*.39+4.*r)),cos(.92*phase-3.*r));
    offset+=heat*(1.-r)*wave;
  }
  return uv+pixel*clamp(offset,vec2(-1.),vec2(1.))*1.53;
}
vec3 bright(vec3 c) {
  float y=max(c.r,max(c.g,c.b));
  return c*smoothstep(.58,2.4,y);
}

// On single-sample targets estimate the tangent of a high contrast edge.
// Filter along that line so a fastener or a cable stays narrow. Work in
// compressed light to keep an isolated specular from whitening its neighbours.
vec4 bounded(vec3 c) {
  float k=1./(1.+dot(c,vec3(.293,.87,.137)));
  return vec4(c,1.)*k;
}
vec3 smoothEdge(vec2 p,vec3 color) {
  vec2 x=vec2(pixel.x,0.), y=vec2(0.,pixel.y);
  vec4 a=bounded(texture2D(colorTex,p-x).rgb);
  vec4 b=bounded(texture2D(colorTex,p+x).rgb);
  vec4 c=bounded(texture2D(colorTex,p-y).rgb);
  vec4 d=bounded(texture2D(colorTex,p+y).rgb);
  vec4 center=bounded(color);
  float lo=min(center.w,min(min(a.w,b.w),min(c.w,d.w)));
  float hi=max(center.w,max(max(a.w,b.w),max(c.w,d.w)));
  float contrast=hi-lo;
  if(contrast<.025) return color;
  vec2 tangent=vec2(c.w-d.w,b.w-a.w);
  float slope=length(tangent)/contrast;
  vec2 stepUV=.815*pixel*tangent/max(length(tangent),.001);
  vec4 line=.5*(bounded(texture2D(colorTex,p+stepUV).rgb)+bounded(texture2D(colorTex,p-stepUV).rgb));
  vec4 average=(a+b+c+d)*.25;
  vec4 estimate=mix(average,line,.675*smoothstep(.03,.77,slope));
  vec4 resolved=mix(center,estimate,.593*smoothstep(.025,.122,contrast));
  return resolved.rgb/resolved.w;
}
uniform sampler2D airWeather;
#include <air_light>
#include <shock>
#include <visor>
void main(){
  float depth=rangeAt(screen);
  vec2 uv=nozzleCount>0 ? refraction(screen,depth) : screen;
  vec4 water=vec4(0.);
  if(lens.w>0.){
    water=visor();
    uv+=water.xy*vec2(lens.y/lens.x,1.)*.042;
  }
  float grain = random(gl_FragCoord.xy+floor(clock*24.));
  float ao=occlusion();
  vec3 scene=texture2D(colorTex,uv).rgb;
  // Resolve in scene-linear light, before the film shoulder clips
  // subpixel speculars. The visor remains at native display resolution.
  if(singleSample) scene=smoothEdge(uv,scene);
  else if(resolve>.001){
    vec2 d=pixel*resolve;
    vec2 b=vec2(d.x,-d.y);
    scene=(scene+texture2D(colorTex,uv+d).rgb+texture2D(colorTex,uv-d).rgb+
      texture2D(colorTex,uv+b).rgb+texture2D(colorTex,uv-b).rgb)*.2;
  }
  vec4 soft=texture2D(softTex,uv);
  vec3 halfRes=soft.rgb;
  vec3 inner=texture2D(bloomSmall,uv).rgb;
  vec3 middle=texture2D(bloomMedium,uv).rgb;
  vec3 outer=texture2D(bloomLarge,uv).rgb;
  float blur=portrait*smoothstep(4.,70.,depth);
  float subject=depth;
  if(bay>0. && depth>focusLimit && soft.a<.999){
    // A pixel touching the sharp silhouette needs its original color
    // resolve even if its nearest depth sample missed the foreground.
    vec2 x=vec2(pixel.x,0.),y=vec2(0.,pixel.y);
    float nearX=min(rangeAt(screen-x),rangeAt(screen+x));
    float nearY=min(rangeAt(screen-y),rangeAt(screen+y));
    subject=min(depth,min(nearX,nearY));
  }
  if(bay>0. && subject>focusLimit) {
    // A sample on the pilot cannot contribute to the circle of
    // confusion behind it, even at the sharp rim of a polished plate.
    // Keep the iris footprint inside the sample budget through a
    // close inspection. Large discs otherwise resolve the lamp cages
    // as repeated edges when the field of view narrows.
    float radius=smoothstep(focusLimit,11.74,depth)*min(.00099,.0048*extent.y);
    vec2 offset=vec2(.8,.6);
    float weight=1.;
    for(int i=0;i<11;i++){
      offset=mat2(-.737,-.676,.676,-.737)*offset;
      vec2 at=screen+offset*radius/extent*sqrt((float(i)+1.)/11.);
      vec4 tap=texture2D(softTex,at);
      float include=step(.999,tap.a);
      scene+=tap.rgb*include;
      weight+=include;
    }
    scene/=weight;
  } else {
    scene=mix(scene,halfRes,blur*.42);
  }
  vec3 halo=.067*bright(halfRes)+.112*bright(inner)+.085*bright(middle)+.079*bright(outer);
  vec3 light=scene*ao+halo+.027*outer+airlight(screen,depth);
  light=condense(light,uv,depth);
  vec2 metric=uv-.5;
  light*=1.-.33*smoothstep(.06,.51,dot(metric,metric));
  gl_FragColor=vec4(light,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c=gl_FragColor.rgb;
  float l=dot(c,vec3(.25,.66,.09));
  c=mix(vec3(l),c,.88);
  c=mix(vec3(.007,.015,.022),c,.987);
  c+=(grain-.5)*.013;
  if(lens.w>0.)c=c*(1.-min(.98,water.w))+vec3(.914,.954,1.)*water.z;
  if(housing.z>0.) c=rimLight(c,outer);
  // Darken the perimeter under the instrument tapes in the same sRGB
  // pass. Screen coordinates keep the shade fixed through heat shimmer
  // and rain. The clear camera is still available for photos and replay.
  if(instruments) {
    vec2 edge=screen-.5;
    float top=clamp((edge.y-.31)/.19,0.,1.);
    float bottom=clamp((-.27-edge.y)/.23,0.,1.);
    float radius=length(edge/vec2(.66,.64));
    float corner=clamp((radius-.83)/.17,0.,1.);
    float shade=72.*clamp((radius-.50)/.33,0.,1.)+75.*corner;
    c=mix(clamp(c,0.,1.),vec3(2.,7.,9.)/255.,top*(94./255.));
    c=mix(c,vec3(3.,7.,12.)/255.,bottom*.4);
    c=mix(c,vec3(3.,8.-corner,13.-corner)/255.,shade/255.);
  }
  if(!coated && lens.w>0.)c=clamp(c,0.,1.)*transmission();
  gl_FragColor=vec4(c,1.);
}
