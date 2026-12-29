// Stray return from the inside of the smoked combiner. With the
// projector disconnected the liner and outer visor are plain glass.

float panelStroke(vec2 p, vec2 r) {
  vec2 d=abs(p)-r;
  return max(d.x,d.y);
}

vec3 combinerLight(vec2 p,float level,float power,float incidence) {
  float px=max(length(dFdx(p)),length(dFdy(p)));
  float aa=max(.28,.77*px);
  float visible=smoothstep(.54,1.,power)*smoothstep(.23,.85,incidence)*(1.-smoothstep(1.24,2.68,px));
  float x=abs(p.x);
  // The fixed datum stays in the pilot's eye line. The horizon moves
  // over it and breaks into discrete ten-degree pitch marks.
  float datum=max(abs(p.y-3.-x*.5)-.46,x-6.4);
  float tip=panelStroke(vec2(x-10.7,p.y-6.25),vec2(4.4,.4));
  float horizon=panelStroke(vec2(x-43.,level),vec2(18.,.37));
  float hook=panelStroke(vec2(x-25.,level+1.6),vec2(.36,1.6));
  float pitch=panelStroke(vec2(x-37.,mod(level+8.,16.)-8.),vec2(5.3,.39));
  float stroke=min(min(horizon,hook),min(datum,tip));

  // Positive X is the pilot's left. Slide the altitude and speed
  // tapes through the fixed indices in units of one graduation.
  float scale=(p.y-8.)/4.87;
  float tape=scale+(p.x>0.?ladder.x:ladder.y);
  float major=1.-smoothstep(.12,.63,abs(mod(tape+2.5,5.)-2.5));
  vec2 q=vec2(x-86.2,(fract(tape+.5)-.5)*4.87);
  float marks=panelStroke(q,vec2(2.47+2.2*major,.335+.12*major));
  float tooth=max(marks,(abs(scale)-4.1)*4.87);
  float index=panelStroke(vec2(x-79.3,p.y-8.),vec2(2.1,.61));

  // Project the wing of the closure gauge away from the central sight.
  const float shift=41.3, top=-1.84, r=12.55;
  vec2 bow=vec2(abs(p.x-shift),p.y-top+r);
  float h=length(bow)-r;
  // The arc ends at cos(1.24) of the radius, matching the two jaws.
  float sweep=max(abs(h)-.394,r*.3248-bow.y);
  float d=bow.x*ladder.w-bow.y*ladder.z;
  float catchLine=max(panelStroke(vec2(d,h),vec2(.63,2.31)), -bow.y);
  float notch=max(abs(p.y-top-3.4)-1.15,bow.x-1.43-.92*(p.y-top-3.4));
  float color=min(min(index,catchLine),notch);

  // Make room for the gauge when the helmet banks across the horizon.
  float room=max(abs(p.x-shift)-r-1.,p.y-top-6.);
  stroke=max(stroke,-room);
  pitch=max(pitch,-room);
  float mask=min(stroke,min(tooth,sweep));
  float rule=1.-smoothstep(-aa,aa,mask);
  float jaw=(1.-smoothstep(-aa,aa,sweep))*smoothstep(-aa,aa,d);
  float penumbra=1.-smoothstep(-.47,2.1,mask);
  float minor=(1.-smoothstep(-aa,aa,pitch))*(1.-smoothstep(1.,1.8,px));
  float pointer=1.-smoothstep(-aa,aa,color);
  vec3 ink=vec3(.002,.128,.161)*(.79*rule+.29*minor+.16*penumbra+.4*jaw)
          +vec3(.248,.091,.006)*pointer;
  return ink*visible;
}
