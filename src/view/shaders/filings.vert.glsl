uniform float clock;
uniform vec4 viewport;
uniform float gravity;
uniform vec4 terminal[2];
attribute vec4 seat, impulse, current;
varying vec4 track;
varying vec3 decay;

// Linear drag towards the local air velocity, integrated analytically
// so a scrubbed frame and a live latch have the same shutter interval.
vec3 trajectory(float age) {
  float tau=impulse.w;
  vec3 air=current.xyz-vec3(0.,gravity*tau,0.);
  return seat.xyz+air*age+(impulse.xyz-air)*(tau*(1.-exp(-age/tau)));
}
void main(){
  float age=clock-seat.w;
  float life=current.w;
  if(age<0.||age>life){
    gl_Position=vec4(0.,0.,2.,1.);
    return;
  }
  // A negative drag time marks the fixed end of a discharge. Its
  // world position follows the moving seal until the arc dies out.
  if(impulse.w<0.){
    vec4 socket=impulse.w==-1.?terminal[0]:terminal[1];
    vec4 center=projectionMatrix*modelViewMatrix*vec4(socket.xyz,1.);
    if(socket.w!=impulse.y||center.w<.072){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float radius=clamp(.00159*viewport.w*projectionMatrix[1][1]/center.w,1.12,7.);
    vec2 v=position.xy*7.;
    center.xy+=2.*(center.w*radius)*v/viewport.zw;
    gl_Position=center;
    track=vec4(v,-1.,age/life)*center.w;
    decay=vec3(impulse.x*smoothstep(0.,.0055,age),0.,0.);
    return;
  }
  float shutter=(.00204+life*.018)/(1.+.0051*length(current.xyz));
  vec4 head=projectionMatrix*modelViewMatrix*vec4(trajectory(age),1.);
  vec4 tail=projectionMatrix*modelViewMatrix*vec4(trajectory(max(0.,age-shutter)),1.);
  if(min(head.w,tail.w)<.072){
    gl_Position=vec4(0.,0.,2.,1.);
    return;
  }
  vec2 delta=(head.xy/head.w-tail.xy/tail.w)*.5*viewport.zw;
  float lengthPx=length(delta);
  vec2 axis=lengthPx>.0001?delta/lengthPx:vec2(1.,0.);
  float ageRatio=age/life;
  // Inertia, colour and luminous width share the same cooling time.
  float mass=smoothstep(.061,.223,life);
  float grain=fract(impulse.w*84.5+life*97.);
  float size=.0001+life*(.002+.00345*grain);
  float px=.5*size*projectionMatrix[1][1]*viewport.w/head.w;
  float radius=clamp(px*(.83-.32*ageRatio)+.31+.23*mass+.153*grain,.51,1.56);
  float k=position.x*.5+.5;
  vec2 offset=vec2(k*lengthPx+position.x*6.4*radius,position.y*6.4*radius);
  vec2 screen=tail.xy/tail.w+2.*(axis*offset.x+vec2(-axis.y,axis.x)*offset.y)/viewport.zw;
  vec4 clip=mix(tail,head,k);
  clip.xy=screen*clip.w;
  gl_Position=clip;
  // Undo perspective interpolation for a streak measured in pixels.
  track=vec4(offset/radius,lengthPx/radius,ageRatio)*clip.w;
  float radiant=(.68+grain*.57)*(1.-smoothstep(21.,87.,head.w));
  decay=vec3(1.-ageRatio,radiant,mass);
}
