// Intersect the eye ray with the projected beam in deck coordinates.
// The mask ends on the first visible surface, even in a steep bank.
uniform mat4 floodView;
uniform vec3 floodOrigin, floodAxis;
uniform float floodWidth, floodPower;

vec3 airlight(vec2 pixelUV, float depth) {
  if(floodPower==0.) return vec3(0.);
  vec3 eye=floodView[3].xyz;
  vec3 eyeRay=mat3(floodView)*vec3((pixelUV*2.-1.)*extent,-1.);
  float scale=length(eyeRay);
  vec3 rd=eyeRay/scale;
  vec3 offset=eye-floodOrigin;
  float cosine=dot(rd,floodAxis);
  float along=dot(offset,floodAxis);
  float start=0.,end=depth*scale;
  if(abs(cosine)>.0001) {
    vec2 caps=(vec2(.64,182.)-along)/cosine;
    start=max(start,min(caps.x,caps.y));
    end=min(end,max(caps.x,caps.y));
  } else if(along<.64||along>182.) return vec3(0.);
  if(end<=start) return vec3(0.);
  vec3 p=offset-floodAxis*along;
  vec3 v=rd-floodAxis*cosine;
  float r=.39+floodWidth*along,k=cosine*floodWidth;
  float a=dot(v,v)-k*k, b=dot(p,v)-r*k, c=dot(p,p)-r*r;
  float d=b*b-a*c;
  if(abs(a)<.000001) {
    if(b>0.) end=min(end,-c/(2.*b));
    else if(b<0.) start=max(start,-c/(2.*b));
    else if(c>0.) return vec3(0.);
  } else if(d<=0.) {
    if(a>0.) return vec3(0.);
  } else {
    float root=sqrt(d);
    if(a>0.||cosine>0.) start=max(start,(-b-root)/a);
    if(a>0.||cosine<0.) end=min(end,(-b+root)/a);
  }
  if(end<=start) return vec3(0.);
  // Mie forward scattering through advected rain and spray. Integrate
  // extinction on both the outgoing path and the return to the eye.
  const float g=.458;
  float phase=(1.-g*g)*.07957747*pow(1.+g*g+2.*g*cosine,-1.5);
  float ds=(end-start)/10.;
  float light=0.;
  for(int j=0;j<10;j++){
    float t=start+(float(j)+.5)*ds;
    float z=along+cosine*t;
    vec3 delta=p+v*t;
    float radius=.39+z*floodWidth;
    float belt=dot(delta,delta)/(radius*radius);
    vec3 world=eye+rd*t;
    vec2 coord=(world.xz+world.y*vec2(.7,1.43)-clock*vec2(3.14,5.71))*.0017;
    float haze=textureLod(airWeather,coord,0.).r+textureLod(airWeather,coord*3.67,0.).g*.49;
    float transmittance=exp(-.0043*(t+z));
    float field=(1.-smoothstep(.02,1.,belt))*(1.-smoothstep(112.,182.,z));
    light+=field*transmittance*(.27+.91*haze)/(z*z+92.);
  }
  return vec3(.592,.81,1.)*(light*ds*phase*floodPower*.00534);
}
