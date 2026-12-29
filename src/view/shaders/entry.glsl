// Horizontal carry in m/s, normal impulse relative to an 81 m/s entry,
// and time since impact. Track a common moving rim on both water sheets.
uniform vec4 entry;
vec2 centerOfEntry() {return entry.xy*(entry.w*.47);}
vec2 ellipse(vec2 d) {return d-entry.xy*(dot(d,entry.xy)*.0238);}
vec2 radiusSlope(float a){
  float age=entry.w;
  float r=.26+(.36+age*1.85)*entry.z;
  vec3 phases=a*vec3(5.,11.,19.)+vec3(.38,1.7,-.47)*age;
  vec3 amp=vec3(.059,.048,.027);
  return r*vec2(1.+dot(sin(phases),amp),dot(cos(phases),amp*vec3(5.,11.,19.)));
}
float azimuth(vec2 d){return dot(d,d)>.00001?atan(d.y,d.x):0.;}
