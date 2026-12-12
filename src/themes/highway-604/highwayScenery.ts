import { BOARD_FACES, ROUTE } from "./highwayRuntime";
import { PAINT, PATH } from "./highwayShaders";
import { CLOUD } from "./highwaySky";

const PLACE = /* glsl */ `
${PATH}
attribute vec4 aSlot;
varying vec3 vPos;
varying vec2 vUv;
varying float vKind, vSeed;
const float FACES[${BOARD_FACES.length}] = float[](${BOARD_FACES.map(face => `${face}.`).join(",")});
int boardIndex(float s) {
  return int(mod(floor((uTravel+s-${ROUTE.firstBoard}.)/${ROUTE.boardSpacing}.+.5),${BOARD_FACES.length}.));
}
float boardX(float id) {
  return (1.-2.*mod(id,2.))*(20.+2.*sin(id*4.));
}
void place(vec3 p) {
  vPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
}
`;

const SURFACE = /* glsl */ `
${PAINT}
varying vec3 vPos;
varying vec2 vUv;
varying float vKind, vSeed;
`;

export const BOX_VERTEX = /* glsl */ `
${PLACE}
void main() {
  float s = recycle(aSlot.x);
  float side = aSlot.y, drop = valley(s);
  vKind = aSlot.z;
  vSeed = mod(uTravel+s,PERIOD)/96.;
  vUv = uv;
  vec3 p = road(s);
  if (vKind<.5) {
    float w = max(.23,.002*max(s,0.));
    p += vec3(side*7.8,-side*7.8*bank(s)+.57,0.) + position*vec3(w,1.35,w);
  } else if (vKind<1.5) {
    float w = smoothstep(.35,2.,drop);
    p += vec3(side*5.8,-.55-.5*(drop+1.),0.)+position*vec3(1.7*w,drop+1.,2.5*w);
  } else {
    int id = boardIndex(s);
    if (FACES[id]<0.) { gl_Position = vec4(2.,0.,0.,1.); return; }
    float x = boardX(float(id))+side*5.2;
    float h = 6.-ground(s,x);
    p += vec3(x,5.-.5*h,-.42)+position*vec3(.52,h,.55);
  }
  place(p);
}
`;

export const BOX_FRAGMENT = /* glsl */ `
${SURFACE}
void main() {
  vec3 tint = candy(vSeed*.125-uSpin*.125);
  float lit = .75+.25*sin(TAU*(vSeed-uFlow*.25));
  vec3 col = mix(INK,vec3(.58,.47,.85),.6+.34*vUv.x);
  if (vKind<.5) {
    col = mix(INK,vec3(1.,.94,.81),step(.38,vUv.y));
    col = mix(col,tint*(1.+.33*lit),step(.72,vUv.y));
  }
  vec2 edge = min(vUv,1.-vUv);
  vec3 neon = tint*(vKind<.5 ? lit+.25 : 1.-smoothstep(.045,.085,min(edge.x,edge.y)));
  gl_FragColor = paint(vPos,col,neon);
}
`;

export const GEM_VERTEX = /* glsl */ `
${PLACE}
attribute vec3 aCorner;
varying vec3 vCorner;
void main() {
  float s = recycle(aSlot.x);
  float seed = mod(floor((uTravel+s)/SPAN+.5),20.);
  float f = hash(vec2(aSlot.x,seed));
  float x = (aSlot.y*(26.+61.*f)+aSlot.z);
  float size = (7.+15.*f)*aSlot.w;
  vec3 q = position*vec3(.32,1.,.32)*size;
  q.xz = turn(TAU*(f+uSpin*.25))*q.xz;
  q.x += q.y*aSlot.z*.065;
  float bob = (1.3+uMids)*sin(TAU*(uSpin*.5+f));
  q.y += size + 5.+bob;
  vCorner = aCorner;
  vUv = position.xy;
  vSeed = f;
  vKind = aSlot.w;
  place(road(s)+vec3(x,ground(s,x),0.)+q);
}
`;

export const GEM_FRAGMENT = /* glsl */ `
${SURFACE}
varying vec3 vCorner;
void main() {
  vec3 n = normalize(cross(dFdx(vPos),dFdy(vPos)));
  vec3 tint = candy(vSeed+.23*n.x+.25*vUv.y+.125*uSpin);
  vec3 col = tint*(.7+.28*n.y-.22*n.x+.13*uPulse*uChroma)+.16*smoothstep(.1,.9,vUv.y);
  vec3 edge = smoothstep(vec3(0.),1.45*fwidth(vCorner),vCorner);
  float rim = 1.-min(edge.x,min(edge.y,edge.z));
  gl_FragColor = paint(vPos,col+.19*rim,tint*(rim+.055));
}
`;

export const PANEL_VERTEX = /* glsl */ `
${PLACE}
void main() {
  float s = recycle(aSlot.x);
  vKind = aSlot.z;
  vUv = 2.*uv-1.;
  vSeed = aSlot.w;
  vec3 p;
  if (vKind<.5) {
    int id = boardIndex(s);
    vSeed = FACES[id];
    if (vSeed<0.) { gl_Position = vec4(2.,0.,0.,1.); return; }
    p = road(s)+vec3(boardX(float(id))+9.*vUv.x,7.6+3.55*vUv.y,0.);
  } else if (vKind<1.5) {
    p = uGate+vec3(vUv*17.,0.);
  } else if (vKind<2.5) {
    s = uStart+aSlot.x;
    float f = hash(vec2(aSlot.x,uVariant));
    float radius = (13.+17.*f)*(1.+.07*uBass);
    float x = aSlot.y*(radius+18.+f*43.);
    // The rotating tips sweep a disk in this plane; clear both sides of its lower arc.
    float center = ground(s,x)+radius+4.;
    for (int i=1; i<=4; i++) {
      float angle = float(i)*TAU/20.;
      float dx = radius*sin(angle);
      float hill = max(ground(s,x-dx),ground(s,x+dx));
      center = max(center,hill+radius*cos(angle)+3.);
    }
    vSeed = f;
    p = road(s)+vec3(x,center,0.)+vec3(radius*vUv,0.);
  } else if (vKind<3.5) {
    float x = aSlot.y*(33.+18.*sin(TAU*(uTravel+s)/1536.));
    p = road(s)+vec3(x+vUv.x*5.,ground(s,x)+7.+vUv.y*9.,0.);
  } else {
    s = uStart+aSlot.x;
    float x = aSlot.y*(76.+118.*aSlot.w);
    float h = -lift(s)+26.+6.*sin(TAU*(uDrift+aSlot.w));
    p = road(s)+vec3(x,h,0.)+vec3(vUv*vec2(64.,21.),0.);
  }
  place(p);
}
`;

export const PANEL_FRAGMENT = /* glsl */ `
${SURFACE}
${CLOUD}
vec4 billboard(vec2 p) {
  vec2 b = abs(p);
  float frame = min((1.-b.x)*2.54,1.-b.y);
  vec3 accent = vSeed<.5 ? LIME : vSeed<1.5 ? CYAN : PINK;
  float glint = .5+.5*cos(TAU*(p.x*.55-uSpin*1.5));
  vec3 base = INK*.64;
  if (vSeed>2.5) {
    vec2 q = p*vec2(2.54,1.);
    float a = atan(q.y,q.x);
    float ray = cos(12.*a+7.*length(q)-TAU*uSpin);
    float ripple = cos(12.*q.y+4.*sin(4.*q.x+TAU*uSpin));
    float pattern = vSeed<3.5 ? ray : ripple;
    accent = vSeed<3.5 ? candy(.12*length(q)+.5*uSpin) : mix(LIME,CYAN,.5+.5*ripple);
    base += accent*(.26+.18*pattern);
  }
  base = mix(base,accent,line(frame-.086,.033)+line(frame-.19,.012));
  vec2 text = letters(p*.5+.5,vSeed);
  vec3 face = vSeed<2.5 ? accent : mix(accent,vec3(1.),.24+.22*glint);
  vec3 col = mix(mix(base,INK*.53,text.g),face,text.r);
  col += accent*glint*(.07+.14*uMids)*uChroma*(vSeed<2.5 ? 1.-text.r : 1.);
  vec3 neon = accent*(line(frame-.09,.035)+text.r);
  return paint(vPos,col,neon);
}
vec4 gate(vec2 p) {
  float a = atan(p.y,p.x), r = length(p)*17.;
  float edge = r-RADIUS;
  float sparks = 0.;
  vec3 col = NIGHT, neon = NIGHT;
  if (uGridPortal>.5) {
    float notch = smoothstep(.24,.34,abs(fract(24.*a/TAU-uSpin)-.5));
    sparks = line(edge-1.65,.36)*notch;
    vec3 rim = mix(CORAL,MINT,.5+.5*sin(4.*a+TAU*uSpin));
    col += rim*(.28+.92*line(edge,.36)+.16*uBass);
    col += GOLD*(sparks+line(edge+.84,.075));
    neon = col;
  } else {
    float flowers = sin(18.*a+TAU*uSpin);
    float orbit = edge-2.1-.72*flowers;
    sparks = line(orbit,.15)+line(edge-1.9,.11);
    vec3 tint = candy(3.*a/TAU+.5*uSpin);
    float light = .3+.6*line(edge,.27)+.3*uBass+.16*uPulse;
    col = mix(INK,tint,light+.45*flowers)+.45*sparks;
    neon = tint*(line(edge,.15)+sparks);
  }
  if (abs(edge)>.94 && sparks<.02) discard;
  return vec4(finish(col,neon,uInside*(1.-uGridPortal),smoothstep(175.,690.,length(vPos))),1.);
}
vec4 pinwheel(vec2 p) {
  float r = length(p);
  if (r>1.) discard;
  float blades = 5.+floor(5.*vSeed);
  float theta = atan(p.y,p.x);
  float rate = vSeed>.5 ? .375 : -.5;
  float t = blades*(theta+TAU*uSpin*rate)+r*(9.+8.*vSeed);
  float rib = sin(t);
  if (rib<-.62 && r>.16 && abs(r-.94)>.013) discard;
  vec3 tint = candy(vSeed+.52*r+.125*uSpin);
  vec3 col = mix(tint,vec3(1.,.95,.65),smoothstep(.57,.62,rib));
  col = mix(col,INK,step(r,.16));
  col += tint*(line(r-.11,.026)+.17*uHighs);
  return paint(vPos,col,tint*(line(rib+.54,.12)+line(r-.94,.02)+line(r-.15,.02)));
}
vec4 door(vec2 p) {
  float arch = length(vec2(p.x,max(0.,p.y-.36)*1.8));
  if (arch>.96) discard;
  vec3 tint = candy(.42*p.y+.16*cos(7.*p.x+TAU*uSpin)+.5*uSpin);
  vec3 col = mix(tint,INK,step(.72,arch))+CYAN*line(arch-.83,.035);
  return paint(vPos,col,tint*(line(arch-.73,.04)+line(arch-.93,.03)));
}
void main() {
  if (vKind<.5) gl_FragColor = billboard(vUv);
  else if (vKind<1.5) gl_FragColor = gate(vUv);
  else if (vKind<2.5) gl_FragColor = pinwheel(vUv);
  else if (vKind<3.5) gl_FragColor = door(vUv);
  else {
    vec4 puff = cloud(vUv,vSeed*TAU,0.);
    if (puff.a<.5) discard;
    gl_FragColor = paint(vPos,puff.rgb,vec3(.02,.01,.05));
  }
}
`;
