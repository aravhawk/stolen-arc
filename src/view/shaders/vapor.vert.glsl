attribute vec4 centerSize;
attribute vec4 trail;
varying vec4 v;
void main(){
  vec4 p=viewMatrix*vec4(centerSize.xyz,1.);
  vec3 axis=mat3(viewMatrix)*trail.xyz;
  // Project the tangent for orientation only. Extending a flat
  // billboard by its apparent length diverges at the eye plane,
  // even for a trail tens of metres outside the camera frustum.
  vec2 span=axis.z*p.xy-p.z*axis.xy;
  float magnitude=length(span);
  float projected=magnitude/max(.05,abs(p.z));
  float weight=smoothstep(.19,.85,projected/centerSize.w);
  if(trail.w<0.){
    // Isolated wakes begin at a nozzle. Preserve both spatial
    // endpoints, including the change of depth across the strip.
    p.xyz+=axis*position.y;
    vec2 across=vec2(span.y,-span.x)/max(.0001,magnitude);
    p.xy+=across*position.x*centerSize.w*(.46+uv.y);
    weight=-1.;
  } else if(weight>0.){
    vec2 along=span/magnitude;
    vec2 across=vec2(along.y,-along.x);
    // Keep the physical axis and depth of the overlapping strips
    // so the near plane clips them before perspective division.
    p.xy+=across*position.x*centerSize.w;
    p.xyz+=mix(vec3(along*centerSize.w,0.),2.*axis,weight)*position.y;
  } else p.xy+=position.xy*centerSize.w;
  gl_Position=projectionMatrix*p;
  v=vec4(uv,trail.w,weight);
}
