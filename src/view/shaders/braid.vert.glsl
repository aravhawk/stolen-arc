varying vec3 cable;
varying vec3 irradiance;
#if NUM_DIR_LIGHTS > 0
  struct DirectionalLight {vec3 direction; vec3 color;};
  uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
#endif
// The normal stream carries the tangent, and signed U carries the radius.
// Leave room on either side for the pixel filter, even at oblique angles.
void main(){
  vec3 p=(modelViewMatrix*vec4(position,1.)).xyz;
  vec3 axis=normalize(normalMatrix*normal);
  vec3 radial=cross(axis,p);
  vec2 lateral=radial.xy/max(.0000001,length(radial.xy));
  float edge=sign(uv.x)*(1.56*abs(uv.x)+.004*abs(p.z));
  p.xy+=lateral*edge;
  gl_Position=projectionMatrix*vec4(p,1.);
  cable=vec3(edge,abs(uv.x),uv.y);
  vec3 face=cross(axis,vec3(lateral,0.));
  vec3 energy=vec3(.177,.228,.312);
  for (int i=0;i<NUM_DIR_LIGHTS;i++){
    vec3 d=directionalLights[i].direction;
    float rim=length(cross(axis,d));
    vec3 halfAngle=d-normalize(p);
    halfAngle/=max(.000001,length(halfAngle));
    float glint=clamp(1.-abs(dot(halfAngle,axis)),0.,1.);
    energy+=directionalLights[i].color*(.031*rim+.065*max(0.,dot(d,face))+.134*pow(glint,16.));
  }
  irradiance=energy;
}
