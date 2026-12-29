varying vec3 cityPoint, cityEye;
#ifdef STREETS
  varying vec3 concrete;
#else
  attribute vec4 plot, profile, style;
  varying vec4 plan;
  varying vec3 address;
#endif

void main(){
  #ifdef STREETS
    cityPoint=position;
    concrete=color;
  #else
    // The same index buffer forms a chamfered spandrel, a tapering
    // office tower, or a sloping crown. Local plans stay in metres.
    vec2 p=position.xz;
    vec2 norm=sign(p)*mix(vec2(.5-profile.w),vec2(.5),step(vec2(.45),abs(p)));
    vec2 size=plot.zw*mix(1.,profile.z,position.y);
    plan=vec4(norm*size,.5*size);
    mat2 yaw=mat2(style.x,style.y,-style.y,style.x);
    cityPoint.xz=plot.xy+yaw*plan.xy;
    cityPoint.y=mix(profile.x,profile.y-norm.x*style.w,position.y);
    address=vec3(style.z,position.y,profile.y-profile.x);
  #endif
  vec4 eye=modelViewMatrix*vec4(cityPoint,1.);
  cityEye=eye.xyz*mat3(modelViewMatrix);
  gl_Position=projectionMatrix*eye;
  #include <deck_project>
}
