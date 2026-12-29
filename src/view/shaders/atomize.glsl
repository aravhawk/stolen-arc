uniform float clock, level;
uniform vec4 tracks[2];
uniform vec3 plasma;

// Quasi-steady pressure spray. Reconstruct the expanding sheet at the
// emitter's earlier location, then advect each fragment under linear drag.
// A dropped frame or a backwards tape seek needs no particle history.
void atomize(){
  vec4 track=seed.x<.5?tracks[0]:tracks[1];
  if(track.w<=0.){gl_Position=vec4(0.,0.,2.,1.);return;}
  bool fine=seed.w>.159;
  float age=fract(seed.y+clock*1.13)/1.13;
  float angle=seed.x*12.56637;
  vec2 radial=vec2(cos(angle),sin(angle));
  float birth=clock-age;
  float gate=.58*sin(13.*angle+1.17*sin(7.*angle)+birth*4.)+
             .42*sin(28.*angle+birth*2.4);
  float finger=smoothstep(-.78,.94,gate);
  float speed=sqrt(track.w)*(.68+.34*finger+.32*seed.z);
  float launch=3.68*speed*(.18+.71*finger+.43*seed.z*seed.z);
  float drag=fine?1.28:1.84;
  float decay=exp(-drag*age);
  float path=(1.-decay)/drag;
  float rise=launch+9.81/drag;
  float h=.031+rise*path-9.81*age/drag;
  vec2 ejection=radial*speed*(10.03-4.2*finger)+carry*.24;
  vec2 offset=track.z*(.83+.31*seed.z)*radial+ejection*path;
  vec2 spread=track.xy+offset-age*carry;
  vec3 p=vec3(spread.x,h-level,spread.y);
  vec2 speedXZ=ejection*decay-carry;
  vec3 v=vec3(speedXZ.x,rise*decay-9.81/drag,speedXZ.y);
  vec4 eye=modelViewMatrix*vec4(p,1.);
  vec3 flow=mat3(modelViewMatrix)*v;
  vec2 axis=normalize(flow.xy+vec2(.0001));
  vec2 width=vec2(axis.y,-axis.x);
  float fade=track.w*smoothstep(-.08,.09,h)*smoothstep(.0,.035,age)*
             (1.-smoothstep(.49,.874,age))*smoothstep(.56,1.77,-eye.z);
  float radius=.0022+.0062*seed.w*seed.w;
  float alpha=.33+.53*seed.z;
  float extent=radius+length(flow.xy)*(.0011+.0026*seed.w);
  float scatter=0.;
  if(!fine){
    radius=.039+.103*seed.w/.159+age*.205;
    extent=radius*(1.48+seed.z);
    alpha=.336-.173*seed.z;
    scatter=5.+11.*seed.z;
  }
  eye.xy+=width*corner.x*radius+axis*corner.y*extent;
  cloud=vec3(seed.xy*256.,scatter);
  float side=dot(radial,normalize(cameraPosition.xz+vec2(.0001)));
  float key=.5+.5*dot(radial,vec2(-.906,-.423));
  float light=exp(-.91*length(offset));
  vec3 white=mix(vec3(.016,.074,.085),vec3(.54,.76,.83),
                 .19+.26*key+.37*finger+.16*seed.w);
  white+=mix(plasma,vec3(1.),.22)*light*1.21;
  white*=fine?1.77+1.41*seed.w:1.-.62*smoothstep(-.3,.93,side);
  color=vec4(white*exposure,alpha*fade);
  gl_Position=projectionMatrix*eye;
}
