uniform float clock,flash,transmission;
uniform vec2 zone;
uniform vec4 viewport;
attribute vec4 emitter,energy;
varying vec2 film;
varying vec3 radiance;
varying float size;
void main(){
  vec3 center=emitter.xyz;
  vec3 flux=energy.rgb;
  if(energy.w==1.) flux*=flash;
  if(energy.w==2.){
    center.xz*=zone.x-.047;
    vec3 signal=mix(vec3(1.,.245,.029),vec3(.293,.79,.592),zone.y);
    float seq=.51+.49*cos(8.*atan(center.z,center.x)-clock*5.);
    flux*=signal*(.79+seq*.47);
  }
  vec3 eye=(modelViewMatrix*vec4(center,1.)).xyz;
  if(eye.z>-.1||max(max(flux.r,flux.g),flux.b)==0.){
    gl_Position=vec4(0.,0.,2.,1.);
    return;
  }
  float distance=length(eye);
  if(energy.w==3.){
    // Optical landing aid lenses point aft.
    float facing=max(0.,dot(modelViewMatrix[2].xyz,-eye/distance));
    flux*=smoothstep(.14,.66,facing);
  }
  float px=-2.*eye.z/(viewport.w*projectionMatrix[1][1]);
  float radius=emitter.w/px;
  size=max(.683,min(radius*.69,2.66));
  float aperture=min(1.,pow(radius*2.42,1.61));
  float scatter=exp(-.0018*distance);
  radiance=flux*scatter*aperture*transmission*(1.+.32*(1.-smoothstep(.18,.9,radius)));
  // Bias by the physical lens depth. The frame and parked air wing can
  // occlude the light. The same rule applies to its reflection.
  eye*=1.-min(.48,emitter.w*1.46/distance);
  vec4 clip=projectionMatrix*vec4(eye,1.);
  float skirt=8.+6.*size;
  film=position.xy*skirt;
  clip.xy+=film*clip.w*2./viewport.zw;
  gl_Position=clip;
}
