varying vec2 film;
varying vec3 radiance;
varying float size;
void main(){
 float d=length(film);
 float core=exp(-dot(film,film)/(.79*size*size));
 float haze=.148*exp(-d/(1.67+size));
 float smear=.078*exp(-abs(film.y)*1.99-abs(film.x)*.261);
 gl_FragColor=vec4(radiance*(core+haze+smear),0.);
}
