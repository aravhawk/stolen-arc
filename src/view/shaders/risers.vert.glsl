varying vec3 thread;
varying vec3 light;
#if NUM_DIR_LIGHTS > 0
  struct DirectionalLight {vec3 direction; vec3 color;};
  uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
#endif

// Each instance spans a measured harness or cell attachment pair. A
// ribbon faces the camera about this fixed axis, including in a tumble.
void main(){
  mat4 line=modelViewMatrix*instanceMatrix;
  vec3 axis=line[1].xyz/max(.000001,length(line[1].xyz));
  vec3 p=line[3].xyz+line[1].xyz*position.y;
  vec3 side=cross(axis,p);
  vec2 crosswise=side.xy/max(.000001,length(side.xy));
  float radius=length(line[0].xyz);
  float edge=position.x*(radius*1.55+.005*abs(p.z));
  p.xy+=edge*crosswise;
  thread=vec3(edge,radius,position.y);
  gl_Position=projectionMatrix*vec4(p,1.);
  vec3 face=cross(axis,vec3(crosswise,0.));
  vec3 energy=vec3(.167,.184,.201);
  for(int i=0;i<NUM_DIR_LIGHTS;i++){
    vec3 d=directionalLights[i].direction;
    energy+=directionalLights[i].color*(.139*max(0.,dot(face,d))+.079*length(cross(axis,d)));
  }
  light=instanceColor*energy;
}
