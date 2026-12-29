// The displacement wave travels with the stem, independently of the
// wind waves. Its height and slope fall away together off the beam.
uniform vec4 hull;
float beam(float s) {
  return 13.*clamp(s/29.,0.,1.)
        +7.*clamp((s-29.)/56.,0.,1.)
        +3.*clamp((s-85.)/72.,0.,1.)
        -6.*clamp((s-270.)/29.,0.,1.);
}
vec3 stemWave(vec2 local,float time) {
  float s=local.y+240., x=abs(local.x);
  if(s<0.||s>323.||x>95.) return vec3(0.);
  float leading=exp(-.012*s);
  float slope=s<29.?.44828:(s<85.?.125:(s<157.?.04167:(s<270.?0.:-.207)));
  float spread=3.38+s*.028;
  float t=s*.116-time*1.54;
  float q=(x-beam(s)-1.4-.019*s-.83*sin(t))/spread;
  float envelope=smoothstep(0.,12.,s)*(1.-smoothstep(268.,323.,s));
  float height=(.78+3.18*leading)*exp(-.71*q*q)*envelope*(.92+.13*cos(t)+.18*sin(.039*s-time*.92));
  float dx=-1.42*height*q/spread;
  return vec3(height,dx*sign(local.x),-dx*(slope+.019+.0963*cos(t)));
}
