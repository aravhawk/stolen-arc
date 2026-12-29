// The gas flare and condensate plumes use the sky's adjacent noise
// slices. Integrate through the wind-sheared volume in platform space,
// so the mirror and the dive camera see the same boiling silhouette.
uniform sampler2D weather;
uniform float time, flash, transmission;
varying vec3 sight, entry;
varying float gas, seed;
float densityAt(vec3 q){
  vec3 cell=floor(q),f=fract(q);
  f=f*f*(3.-2.*f);
  vec2 pair=textureLod(weather,(cell.xy+f.xy+vec2(37.,17.)*cell.z+.5)/256.,0.).rg;
  return mix(pair.x,pair.y,f.z);
}
void main(){
  vec3 dir=normalize(sight);
  vec3 face=mix(vec3(-1.28,0.,-.55),vec3(.34,1.,.27),step(vec3(0.),dir));
  vec3 edge=(face-entry)/(dir+1.e-7);
  float span=min(edge.x,min(edge.y,edge.z));
  if(span<.0001) discard;
  float stepLength=span/20.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
  vec3 p=entry+dir*stepLength*mix(.24,.76,jitter);
  vec4 sum=vec4(0.);
  for(int j=0;j<20;j++){
    float y=max(.0,p.y);
    float shear=y*sqrt(y);
    vec2 radial=p.xz+vec2(1.03,.261)*shear;
    float d=length(radial);
    float width=.023+.23*sqrt(y);
    if(d<1.71*width){
      vec3 q=vec3(radial.x,y,radial.y)*7.72;
      q.y-=time*(1.88+gas*2.15);
      q.x+=.31*time+seed;
      q.xz+=vec2(.62,.79)*densityAt(q*.82);
      float body=densityAt(q)*.62+densityAt(q.zyx*2.31)*.38;
      float cell=densityAt(q*4.74)*.62+densityAt(q.zxy*10.43)*.38;
      float n=body*.69+cell*.31;
      float rim=1.-d/width+1.93*(n-.51);
      float fade=1.-smoothstep(.47,.97,y);
      float density=smoothstep(.09,.6,rim)*fade*(.28+.82*n);
      float heat=gas*(1.-smoothstep(.028,.41,y+.32*(.57-n))) * smoothstep(.19,.83,rim);
      heat*=.59+.63*smoothstep(.27,.68,cell);
      vec3 soot=mix(vec3(.008,.011,.016),vec3(.107,.12,.139),n*rim+.35*n);
      vec3 steam=mix(vec3(.12,.149,.174),vec3(.57,.672,.71),n*rim);
      vec3 color=mix(steam,soot,gas)*(1.+flash*2.37);
      color+=vec3(1.,.082,.005)*heat*5.;
      color+=vec3(4.4,1.69,.16)*smoothstep(.24,.94,heat);
      color+=vec3(6.15,5.42,2.66)*smoothstep(.69,.98,heat);
      float k=(1.-sum.a)*(1.-exp(-stepLength*density*(3.9+gas*7.+heat*56.)));
      sum+=vec4(color,1.)*k;
      if(sum.a>.986)break;
    }
    p+=dir*stepLength;
  }
  gl_FragColor=sum*transmission;
}
