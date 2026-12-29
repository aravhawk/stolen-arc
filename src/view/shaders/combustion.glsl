// Integrate emission and extinction through an expanding, rising volume.
// The noise field is frozen in world axes so a bank or camera cut does
// not rotate the fireball. The sampled ray is in the local sphere's units.
uniform sampler2D weather;
varying vec3 eye, ray;
varying float age, seed, detail, exposure;
const mat3 turn=mat3(.8,.6,0.,-.36,.48,-.8,-.48,.64,.6);
float n3(vec3 p){
  vec3 a=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec2 samplePair=textureLod(weather,(a.xy+vec2(37.,17.)*a.z+f.xy+.5)/256.,0.).rg;
  return mix(samplePair.x,samplePair.y,f.z);
}
float billows(vec3 p) {
  float s=n3(p)*.52;
  p=turn*p*2.03;
  s+=n3(p)*.26;
  p=turn*p*2.04;
  s+=n3(p)*.134;
  return s+n3(turn*p*2.12)*.086;
}
void main(){
  vec3 rd=normalize(ray);
  float t=-dot(rd,eye);
  vec3 closest=eye+rd*t;
  float d=1.-dot(closest,closest);
  if(d<=0.)discard;
  float span=sqrt(d);
  float enter=max(0.,t-span), exitAt=t+span;
  if(exitAt<=enter) discard;
  int count=detail>.5?24:(detail<-.5?10:13);
  float stepLength=(exitAt-enter)/float(count);
  float start=enter+stepLength*(.37+.26*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583)))));
  float opacity=0.;
  vec3 light=vec3(0.);
  for(int j=0;j<24;j++){
    if(j>=count || opacity>.994)break;
    vec3 p=eye+rd*(start+stepLength*float(j));
    float radius=length(p*vec3(1.,.89,1.));
    vec3 q=p*(2.44+age*.68)+vec3(44.*seed,-2.23*age,71.*seed+age*.29);
    q.xz+=.24*sin(q.y*2.6+vec2(1.,3.4)*age);
    float b=billows(q);
    float rim=radius-.55+.156*age-(b-.48)*1.26;
    float density=smoothstep(.0,.27,-rim);
    if(density<=.001)continue;
    float folds=abs(n3(q*7.3)-.5);
    float soot=billows(turn*q*2.29+vec3(-.35,2.,.42));
    float heat=.985-1.23*age-.63*radius+(b-.51)*1.84+.64*folds-.33*p.y-.81*rim-1.35*(soot-.392);
    vec3 smoke=mix(vec3(.010,.009,.008),vec3(.162,.176,.194),clamp(.44+.84*p.y-.43*p.x+.61*rim-.35*b-.31*soot,0.,1.));
    vec3 source=smoke;
    source+=vec3(1.,.128,.013)*smoothstep(.16,.67,heat)*1.57;
    source+=vec3(1.8,.72,.084)*smoothstep(.58,.975,heat);
    source+=vec3(4.6,3.64,2.)*smoothstep(.82,1.17,heat);
    float stop=clamp(1.12-1.09*soot+1.39*rim+.43*radius,.16,1.);
    source*=mix(vec3(.74,.32,.087)*stop,vec3(1.),exposure);
    float k=(1.-opacity)*(1.-exp(-stepLength*density*(9.+age*6.)));
    light+=source*k;
    opacity+=k;
  }
  float fade=1.-smoothstep(.81,1.39,age);
  gl_FragColor=vec4(light,opacity)*fade;
}
