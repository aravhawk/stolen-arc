uniform vec4 waves[WAVES];
uniform float span, amplitude, clock;
varying vec2 uv0;
void main(){
  vec4 field=vec4(0.);
  for(int j=0;j<WAVES;j++){
    vec4 wave=waves[j];
    vec2 gradient=wave.xy/span;
    float k=length(gradient);
    float phase=dot(wave.xy,uv0)-clock*sqrt(9.81*k)+wave.w;
    float h=wave.z*sin(phase);
    field+=vec4(gradient*(wave.z*cos(phase)), h, h*k);
  }
  // Unit-range encoding also works on normalized fixed-point targets.
  gl_FragColor=.5+.5*field/vec4(1.,1.,amplitude,1.);
}
