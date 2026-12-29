uniform vec3 power; // seconds from impact, pulse strength, height over water
attribute vec4 source, sink; // endpoints in metres, branch order / current in w
varying vec3 chord;
varying vec2 flux;

vec3 disturbance(float seed) {
  vec3 p=fract(seed*vec3(.10557,.099953,.073621));
  p+=dot(p,p.yzx+24.613);
  return fract((p.yzz+p.xyx)*p.zyx)-.5;
}

// Each octave displaces new midpoints only. The same seed and the same
// knots survive both the camera move and the second return stroke.
vec3 leaderPoint(float t, vec4 detail, float seed) {
  vec3 offset=vec3(0.);
  float weight=1.;
  for(int i=0;i<4;i++){
    float tile=t/weight;
    float reach=1.-abs(fract(tile)*2.-1.);
    offset+=disturbance(seed+floor(tile)+1./weight)*(detail[i]*reach*weight);
    weight*=.5;
  }
  return offset;
}

void main(){
  gl_Position=vec4(2.,2.,2.,1.);
  float above=power.z+max(source.y,sink.y);
  float leader=power.x<0. ? smoothstep(-power.x*215.-7.,-power.x*215.+4.,source.y) : 1.;
  if(above<0. || leader==0.)return;
  vec3 a=(modelViewMatrix*vec4(source.xyz,1.)).xyz;
  vec3 b=(modelViewMatrix*vec4(sink.xyz,1.)).xyz;
  float chordLength=distance(a,b);
  if(max(-a.z,-b.z)+.64*chordLength<.19)return;

  // Introduce finer detail continuously as each span grows past a few pixels.
  float angle=chordLength/max(1.2,min(length(a),length(b)));
  vec4 detail=smoothstep(.00447,.00894,angle*vec4(1.,.5,.25,.125));
  float segments=detail.w>0. ? 16. : detail.z>0. ? 8. : detail.y>0. ? 4. : detail.x>0. ? 2. : 1.;
  if(position.z>=segments)return;
  if(segments>1.){
    vec2 f=(position.z+vec2(0.,1.))/segments;
    float scale=chordLength*mix(.355,.52,step(.5,source.w));
    float seed=float(gl_InstanceID)*17.+103.;
    vec3 v=b-a;
    b=a+v*f.y+mat3(modelViewMatrix)*leaderPoint(f.y,detail,seed)*scale;
    a=a+v*f.x+mat3(modelViewMatrix)*leaderPoint(f.x,detail,seed)*scale;
  }
  if(max(-a.z,-b.z)<.19)return;
  if(a.z>-.19) a=mix(a,b,(a.z+.19)/(a.z-b.z));
  if(b.z>-.19) b=mix(b,a,(b.z+.19)/(b.z-a.z));

  // Use both endpoint depths and soften the focus inside six metres.
  // A fork crossing the lens must not project a full-screen white bar.
  vec2 ds=b.xy/b.z-a.xy/a.z;
  vec2 tangent=ds/max(.000001,length(ds));
  vec3 p=mix(a,b,position.y);
  float range=length(p);
  float current=sink.w*mix(1.,.57,step(.5,source.w));
  float radius=(.0103+.0136*current)*sqrt(sink.w);
  float width=max(radius,.00089*abs(p.z));
  float norm=clamp(1.6*radius/width,.244,1.);
  float screenRadius=max(radius*inversesqrt(a.z*b.z+5.86*5.86),.00089);
  float edge=position.x*11.;
  float span=length(ds)/screenRadius;
  float along=position.y*(span+18.)-9.;
  p.xy-=p.z*screenRadius*(vec2(-tangent.y,tangent.x)*edge-tangent*(position.y-.5)*18.);
  chord=vec3(edge,along,span)*-p.z;

  float fade=smoothstep(.66,2.41,range)*exp(-range*.002);
  float farField=smoothstep(4.,31.,range);
  float amplitude=power.y*(current+mix(.014,.103,farField)*(1.-current))*leader*fade;
  if(source.w>.5)amplitude*=mix(.104,1.05,farField)*exp(-max(0.,power.x)*5.);
  flux=vec2(amplitude*norm,sink.w);
  gl_Position=projectionMatrix*vec4(p,1.);
}
