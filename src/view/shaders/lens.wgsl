// Normalized coordinates for the full visor. Its optical axis is clear.
struct Ray {
  @builtin(position) clip: vec4f,
  @location(0) p: vec2f,
}

@vertex fn vertex(@builtin(vertex_index) i: u32) -> Ray {
  let p=vec2f(f32(i & 1u)*4.-1., f32(i & 2u)*2.-1.);
  return Ray(vec4f(p,0.,1.),p);
}

@fragment fn fragment(ray: Ray) -> @location(0) vec4f {
  let v=abs(ray.p);
  let edge=v.y+.22*v.x*v.x*v.x*v.x;
  let glaze=.11*smoothstep(.21,1.72,dot(v,v))+.15*smoothstep(.9,1.19,edge);
  let gasket=.37*smoothstep(1.083,1.143,edge);
  return vec4f(0.,0.,0.,glaze+gasket);
}
