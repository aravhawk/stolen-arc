varying vec3 thread;
varying vec3 light;

void main(){
  // Integrate the fibre over this pixel. A distant cord fades before
  // each side of it starts skipping alternating rows of samples.
  float pixel=max(.000001,length(vec2(dFdx(thread.x),dFdy(thread.x))));
  float tie=smoothstep(.462,.478,abs(thread.z));
  float halfWidth=thread.y*(1.+.39*tie);
  float f=pixel*.844;
  float coverage=smoothstep(-f,f,thread.x+halfWidth)-smoothstep(-f,f,thread.x-halfWidth);
  float roll=1.-.23*clamp(abs(thread.x)/max(halfWidth,pixel),0.,1.);
  gl_FragColor=vec4((1.-.82*tie)*light*roll,coverage);
}
