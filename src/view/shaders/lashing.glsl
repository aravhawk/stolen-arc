float cell(float x,float spacing) { return abs(mod(x+spacing*.5,spacing)-spacing*.5); }
float bevel(float x, float w, float pixel) {
  return 1.-smoothstep(w-pixel,w+pixel,abs(x));
}

// Recessed five-spoke lashing. Project through the mouth to the
// retaining bar and the deeper steel bowl so each can self-occlude.
void lashing(inout vec3 col,vec2 bay,float socket,float footprint,vec3 localSight,
             float exposed,float scratch,float oil,vec3 sky) {
  float aa=max(.001,footprint);
  vec2 parallax=localSight.xz/max(.06,localSight.y);
  vec2 slot=bay-parallax*.009;
  vec2 floorHit=bay-parallax*.052;
  float rim=bevel(socket-.098,.011,aa);
  float inside=bevel(socket,.088,aa);
  float shadow=bevel(socket-.113,.006,aa);
  float floorMask=bevel(length(floorHit),.072,aa);
  float along=length(slot);
  float angle=along>.00001?atan(slot.y,slot.x):0.;
  float bar=min(along-.007,along*sin(cell(angle-.39,1.2566371)));
  float bridge=bevel(max(0.,bar),.0115,aa)*bevel(along,.095,aa);
  float scratchLight=smoothstep(.28,.71,scratch);
  vec2 axis=bay/max(.001,socket);
  float edgeLight=.5+.5*dot(axis,vec2(-.52,-.854));
  vec3 steel=vec3(.194,.218,.225)*(.59+.7*scratchLight+.38*oil)+sky*.24;
  vec3 pit=vec3(.003,.007,.009)+vec3(.014,.024,.032)*floorMask;
  pit+=steel*bridge*(.42+.29*edgeLight);
  float opacity=exposed*(1.-smoothstep(.025,.11,aa));
  col*=1.-.72*shadow*opacity;
  col=mix(col,steel*(.26+edgeLight*1.27),rim*opacity);
  col=mix(col,pit,inside*opacity);
}
