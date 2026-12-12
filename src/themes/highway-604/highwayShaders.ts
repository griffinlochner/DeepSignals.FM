import { ROUTE, SECTIONS } from "./highwayRuntime";

export const COMMON = /* glsl */ `
#define TAU 6.28318530718
const vec3 CYAN = vec3(71.,247.,255.) / 255.;
const vec3 LIME = vec3(156.,255.,87.) / 255.;
const vec3 PINK = vec3(255.,127.,161.) / 255.;
const vec3 INK = vec3(.12,.075,.28);
const vec3 MINT = vec3(.10,1.,.78);
const vec3 CORAL = vec3(1.,.18,.46);
const vec3 GOLD = vec3(1.,.83,.38);
const vec3 NIGHT = vec3(.065,.021,.14);
const float SPAN = ${ROUTE.span}.;
const float PERIOD = ${ROUTE.period}.;
const float WIDTH = ${ROUTE.halfWidth}.;
uniform float uEye;
const float RADIUS = 13.;
uniform float uTravel, uFlow, uSpin, uDrift, uDay, uWire, uChroma, uColor;
uniform float uBass, uMids, uHighs, uPulse;
uniform float uStart, uVariant, uBridge, uDescent, uSaucer;
uniform vec4 uProfile;
uniform vec4 uPhase;
uniform vec3 uGate;
uniform float uInside, uPortal, uGridPortal;
uniform sampler2D uLetters;

mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c,s,-s,c);
}
vec3 candy(float t) {
  return .66 + .34 * cos(TAU * (t + vec3(.0,.67,.34)));
}
float hash(vec2 p) {
  vec3 v = fract(p.xyx * vec3(.1031,.103,.0973));
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}
`;

export const PATH = /* glsl */ `
${COMMON}
const vec4 AMP = vec4(${ROUTE.amplitude.join(",")});
const vec4 FREQ = vec4(${ROUTE.frequency.join(",")});
float lift(float s) {
  float t = s - uStart;
  if (uDescent>.5 && t>uProfile.y) {
    float duration = uProfile.z-uProfile.y;
    float f = clamp((t-uProfile.y)/duration,0.,1.);
    float ramp = ${ROUTE.descentRamp}./duration;
    return uProfile.w*(f<ramp ? 1.-f*f/ramp : (1.-f)*(1.-f)/(1.-ramp));
  }
  return uProfile.w * smoothstep(0.,uProfile.x,t) * (1.-smoothstep(uProfile.y,uProfile.z,t));
}
vec4 pathWave(float s) {
  vec4 wave = AMP*sin(uPhase+FREQ*s);
  float t = s-uStart;
  float weight = uDescent*smoothstep(0.,380.,t)*(1.-smoothstep(650.,${SECTIONS.descent.length}.,t));
  float bend = 31.*sin(.011*(t-520.))*(uVariant<.5 ? -1. : 1.);
  return mix(wave,vec4(bend,0.,0.,0.),weight);
}
vec3 road(float s) {
  vec4 wave = pathWave(s)-pathWave(0.);
  return vec3(wave.x+wave.y, wave.z+wave.w+lift(s)-lift(0.)-uEye, -s);
}
float bank(float s) {
  vec2 k = AMP.xy * FREQ.xy * FREQ.xy;
  // Keep one initialized result: ANGLE's D3D compiler mishandles nested returns
  // when this function is inlined into the instanced scenery branches.
  float curvature = -dot(k,sin(uPhase.xy+FREQ.xy*s));
  if (uDescent>.5) {
    const float r = ${ROUTE.bankSample}.;
    vec2 delta = pathWave(s+r).xy+pathWave(s-r).xy-2.*pathWave(s).xy;
    curvature = (delta.x+delta.y)/(r*r);
  }
  return ${ROUTE.bank} * clamp(curvature/(k.x+k.y),-1.,1.);
}
float valley(float s) {
  float t = mod(uTravel+s,1536.);
  float gorge = smoothstep(470.,560.,t) * (1.-smoothstep(755.,860.,t));
  float viaduct = smoothstep(560.,650.,s-uStart)*(1.-smoothstep(840.,960.,s-uStart));
  return 17.*max(gorge,viaduct*uDescent) + uBridge*lift(s);
}
// The near shoulder follows the bank under the deck; outer hills have their own ridgelines.
float ground(float s, float x) {
  float l = abs(x), d = uTravel+s;
  float a = TAU * d / 768.;
  float slow = TAU * d / PERIOD;
  float hills = 15.*sin(.036*x + 2.*a+3.*slow) + 8.*sin(.06*x - 3.*a+5.*slow) + 17.*cos(.019*x + a-slow);
  float roll = 3.8*sin(.081*x + 4.*a) + 2.*cos(.105*x - 5.*a);
  float h = smoothstep(10.,55.,l)*(roll+3.) + smoothstep(24.,155.,l)*(hills+24.);
  h += smoothstep(120.,340.,l)*(27.+24.*sin(.028*x-2.*a));
  h -= bank(s)*clamp(x,-WIDTH,WIDTH)*(1.-smoothstep(10.,26.,l));
  h -= valley(s) + uDescent*lift(s)*smoothstep(10.,105.,l);
  return h-.38;
}
float recycle(float place) {
  return mod(place-uTravel+${ROUTE.behind}.,SPAN)-${ROUTE.behind}.;
}
`;

export const PAINT = /* glsl */ `
${COMMON}
float line(float x, float w) {
  float aa = max(.0001, fwidth(x)*.5);
  return clamp((w+aa-abs(x))/(2.*aa),0.,1.) * min(1.,w/aa);
}
float grid(float x) {
  float fw = max(fwidth(x),.0001);
  float r = abs(fract(x+.5)-.5)/fw;
  return (1.-smoothstep(.35,1.35,r)+.28*exp(-.7*r))*(1.-smoothstep(.16,.55,fw));
}
vec3 haze() {
  return mix(vec3(1.,.91,.76),vec3(1.,.68,.79),.5-.5*cos(TAU*uDay));
}
// Project each visible surface back onto the portal plane. Only rays passing through the
// aperture see the opposite world. At the crossing all forward rays are already inside.
float reality(vec3 p) {
  if (uPortal < .5 || p.z >= uGate.z) return uInside;
  float r = length(p.xy*(uGate.z/p.z)-uGate.xy);
  float through = (1.-smoothstep(RADIUS-.45,RADIUS+.15,r)) * smoothstep(-690.,-450.,uGate.z);
  return mix(uInside,1.-uInside,through);
}
// A surge can still be fading outside the distant gate. Normalize by the
// combined wire weight applied in finish so the aperture only fades once.
vec3 wirePalette(vec3 surge, vec3 zone, float alt) {
  return mix(surge,zone,alt/max(.0001,max(uWire,alt)));
}
vec3 finish(vec3 col, vec3 neon, float alt, float fog) {
  col = mix(col,haze(),fog);
  vec3 shifted = vec3(col.g, col.b*.78+.09, col.r*.68+col.g*.36+.06);
  shifted += vec3(.12,-.08,.34)*(1.-smoothstep(.2,.55,col.g));
  shifted = mix(shifted, floor(shifted*8.+.5)/8.,.56);
  col = mix(col,shifted,alt*(1.-uGridPortal));
  float gridZone = alt*uGridPortal;
  vec3 horizon = mix(vec3(.012,.006,.054),NIGHT,gridZone);
  col = mix(col,mix(neon,horizon,fog),max(uWire,gridZone));
  float grey = dot(col,vec3(.26,.63,.11));
  return mix(vec3(grey),col,uColor*mix(.32,1.,uChroma)) * mix(.87,1.,uChroma)*mix(.89,1.,uColor);
}
vec4 paint(vec3 p, vec3 col, vec3 neon) {
  return vec4(finish(col,neon,reality(p),smoothstep(175.,690.,length(p))),1.);
}
vec2 letters(vec2 uv, float index) {
  return texture2D(uLetters,vec2(uv.x,(5.-index+uv.y)/6.)).rg;
}
`;

export const ROAD_VERTEX = /* glsl */ `
${PATH}
varying vec3 vPos, vDeck;
void main() {
  float s = position.z - mod(uTravel,3.);
  float x = position.x*WIDTH;
  vPos = road(s) + vec3(x,-x*bank(s)-position.y,0.);
  vDeck = vec3(x,s+uTravel,position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos,1.);
}
`;

export const ROAD_FRAGMENT = /* glsl */ `
${PAINT}
varying vec3 vPos, vDeck;
void main() {
  float alt = reality(vPos);
  float x = abs(vDeck.x), d = vDeck.y;
  float fw = fwidth(d);
  float dash = mix(line(mod(d,16.)-8.,3.55),.44,smoothstep(3.,14.,fw));
  float lane = line(x-2.65,.105) * dash;
  float edge = line(x-7.02,.10);
  float stripe = line(x-7.67,.285);
  float wave = .5+.5*sin(TAU*(d/48.-uFlow*.5));
  vec3 tint = candy(d/768.+.2*sign(vDeck.x)+.125*uSpin);
  float lamp = (.13+.32*uBass+.16*uPulse)*uChroma;
  float flow = .5+.5*sin(TAU*(d/128.-uSpin*.5)+.105*x*x+1.2*uBass);
  vec3 wash = mix(vec3(.08,.34,.53),vec3(.51,.18,.56),flow);
  float bloom = (.08*uBass+.075*uPulse)*wave;
  vec3 asphalt = mix(vec3(.21,.20,.37),wash+bloom,(.64+.24*uBass)*uChroma);
  asphalt = mix(asphalt,vec3(.46,.43,.63),smoothstep(0.,88.,-vPos.z));
  vec2 grain = floor(vec2(vDeck.x,mod(d,96.))*9.);
  asphalt += .022*cos(2.4*x) + .012*hash(grain)*(1.-smoothstep(.05,.24,fw));
  asphalt += tint * (.12+lamp)*exp(-.85*(WIDTH-x));
  vec3 col = mix(asphalt,vec3(1.,.98,.85),max(edge,lane));
  col = mix(col,tint*(1.+lamp*wave),stripe);
  float longitudinal = grid(vDeck.x/2.), crossbar = grid(d/4.);
  float rail = stripe + .3*exp(-3.*abs(x-7.7));
  vec3 neon = vec3(.02,.008,.075) + tint*(longitudinal+.75*crossbar)*(.85+lamp);
  neon += CYAN*(lane+edge) + PINK*rail;
  if (uGridPortal>.5) {
    vec3 zone = NIGHT*.55 + CORAL*(.48*longitudinal+rail) + GOLD*(lane+edge);
    zone += vec3(.55,.26,1.)*crossbar*(.48+lamp*wave);
    neon = wirePalette(neon,zone,alt);
  }
  if (vDeck.z>.001) {
    col = mix(INK,tint,.28+.6*step(.76,vDeck.z));
    neon = tint * (line(vDeck.z-.1,.09)+line(vDeck.z-.92,.08)+grid(d/8.));
  }
  gl_FragColor = vec4(finish(col,neon,alt,smoothstep(175.,690.,length(vPos))),1.);
}
`;

export const LAND_VERTEX = /* glsl */ `
${PATH}
varying vec3 vPos, vLand;
varying float vLight;
void main() {
  float s = position.z-mod(uTravel,6.), x = position.x;
  float h = ground(s,x);
  vPos = road(s)+vec3(x,h,0.);
  vec3 n = normalize(vec3(h-ground(s,x+1.),1.,ground(s+1.,x)+road(s+1.).y-vPos.y));
  vLight = dot(n,normalize(vec3(-.65,.77,.35)));
  vLand = vec3(x,uTravel+s,h+valley(s));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos,1.);
}
`;

export const LAND_FRAGMENT = /* glsl */ `
${PAINT}
varying vec3 vPos, vLand;
varying float vLight;
void main() {
  float alt = reality(vPos);
  float x = abs(vLand.x), d = vLand.y;
  float bands = .22*smoothstep(.25,.32,vLight)+.36*smoothstep(.58,.63,vLight)+.42*smoothstep(.84,.87,vLight);
  float light = mix(clamp(vLight,0.,1.),bands,.38+.62*alt);
  vec3 grass = mix(vec3(.07,.55,.49),vec3(.76,1.,.31),light);
  grass += vec3(.05,.025,-.045)*sin(.15*x + TAU*d/192.);
  grass = mix(grass,vec3(.42,.86,.7),.38*smoothstep(60.,260.,x));
  grass *= .68+.32*smoothstep(7.6,10.5,x);
  float lines = max(grid(vLand.x/9.6),grid(d/12.));
  vec3 tint = candy(.46+d/768.+vLand.z*.008+uSpin*.125);
  vec3 neon = vec3(.018,.006,.05)+tint*lines*(.85+.43*uBass+.24*uPulse);
  if (uGridPortal>.5) {
    vec3 contour = mix(MINT,vec3(.43,.34,1.),smoothstep(3.,43.,vLand.z));
    vec3 zone = NIGHT*(.38+.62*light)+contour*lines*(.78+.28*uBass+.14*uPulse);
    neon = wirePalette(neon,zone,alt);
  }
  gl_FragColor = vec4(finish(grass,neon,alt,smoothstep(140.,680.,length(vPos))),1.);
}
`;
