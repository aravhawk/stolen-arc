// Integrate in units of exit radius. A sheet of heated gas entrains
// cooler air while its pressure fronts remain fixed to the nozzle.
uniform sampler2D weather;
varying vec3 eye,place;
varying float offset;
uniform float time;
float gauss(float d){return exp2(-d*d);}
void main(){
 vec3 dir=normalize(place-eye);
 float denom=max(1e-6,dot(dir.xy,dir.xy));
 float closest=-dot(dir.xy,eye.xy)/denom;
 vec2 at=eye.xy+closest*dir.xy;
 float span=sqrt(max(0.,3.0625-dot(at,at))/denom);
 vec2 caps=(vec2(-8.,0.)-eye.z)/(abs(dir.z)<.0001?.0001:dir.z);
 float start=max(0.,max(closest-span,min(caps.x,caps.y)));
 float end=min(closest+span,max(caps.x,caps.y));
 if(end<=start)discard;
 float dt=(end-start)/20.;
 start+=dt*(.36+.28*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583)))));
 vec3 light=vec3(0.);
 float along=abs(dir.z);
 float clock=time*19.+offset;
 for(int i=0;i<20;i++){
   vec3 p=eye+dir*(start+float(i)*dt);
   float z=-p.z;
   float k=z*.125;
   vec2 sampleAt=p.xy*vec2(8.,12.)+vec2(1.38,3.8)*(z-clock);
   vec2 noise=textureLod(weather,sampleAt/256.,0.).rg-.5;
   float r=length(p.xy+noise*(.017+.234*k));
   float period=2.24*log(1.+z*.156);
   float band=abs(fract(period*2.72+.327)*2.-1.);
   float radius=(.23+.48*band)*(1.-k*.56);
   float core=gauss(r/(.103+.146*band+.064*k));
   float ridge=gauss((r-radius)/(.082+.068*k));
   float flame=.063+1.477*gauss(band*4.96);
   float shear=gauss((r-.74+.047*k)/(.086+.263*k));
   vec3 hot=vec3(3.64,1.99,.81)*core*flame;
   vec3 wall=vec3(1.88,.513,.128)*(.135*shear+.369*ridge+.13*gauss(r/.646));
   vec3 veil=vec3(.169,.171,.405)*gauss(r/(.87+.064*k))*(.086+noise.y*.104);
   light+=((hot+wall)/(1.+z*.238)+veil)*(.97+.66*noise.x+.39*noise.y)*(1.-smoothstep(.028,1.,k));
 }
 light*=dt*(1.-.915*along*along);
 gl_FragColor=vec4(light,smoothstep(.2,2.8,start+dt)*.73);
}
