import * as T from 'three'

// The previous flight sits in the same depth buffer as the live one.
// Keep the area around the pilot and the instrument tapes quiet even
// when the camera is looking directly along the recorded trajectory.
export function trace(skin: boolean) {
  return new T.ShaderMaterial({
    defines: skin ? { SUIT: 1 } : {},
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      #ifndef SUIT
      attribute vec2 stamp;
      #endif
      varying vec3 eye;
      varying vec3 screen;
      varying vec2 ink;
      void main(){
        eye=(modelViewMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*vec4(eye,1.);
        screen=gl_Position.xyw;
        #ifdef SUIT
        float rim=1.-abs(dot(normalize(eye),normalize(normalMatrix*normal)));
        ink=vec2(.048+.145*rim*rim,0.);
        #else
        ink=stamp;
        #endif
      }
    `,
    fragmentShader: `
      varying vec3 eye;
      varying vec3 screen;
      varying vec2 ink;
      void main(){
        vec3 center=viewMatrix[3].xyz;
        vec2 ray=eye.xy/max(.01,-eye.z);
        float offset=length(ray-center.xy/max(.01,-center.z));
        float fade=smoothstep(.107,.232,offset)*smoothstep(1.12,2.54,-eye.z);
        vec2 ndc=abs(screen.xy)/max(.01,screen.z);
        fade*=1.-smoothstep(.64,.86,ndc.x)*(1.-smoothstep(.16,.47,ndc.y));
        fade*=1.-smoothstep(.69,.92,ndc.y);
        fade*=1.-smoothstep(140.,430.,-eye.z);
        #ifdef SUIT
        float alpha=ink.x*fade;
        #else
        float line=abs(fract(ink.y)-.5);
        float edge=min(.45,max(.008,fwidth(ink.y)));
        float alpha=.39*fade*ink.x*(1.-smoothstep(.31-edge,.31+edge,line));
        #endif
        gl_FragColor=vec4(.56,.8,.86,alpha);
      }
    `,
  })
}
