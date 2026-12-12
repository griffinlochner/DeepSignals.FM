import { PAINT } from "./highwayShaders";

export const SKY_VERTEX = /* glsl */ `
uniform mat3 uBasis;
uniform vec2 uTan;
varying vec3 vRay;
void main() {
  vRay = uBasis*vec3(position.xy*uTan,-1.);
  gl_Position = vec4(position.xy,1.,1.);
}
`;

export const CLOUD = /* glsl */ `
// Union of a low cushion and three billows, with a scalloped cool underside.
vec4 cloud(vec2 p, float seed, float twist) {
  float r = length(p);
  if (r>1.08) return vec4(0.);
  p = turn(twist*(6.5*r-4.4+sin(TAU*uSpin+seed))) * p;
  float body = min(length((p+vec2(.02,.10))*vec2(.39,1.))-.32,
                   length(p-vec2(-.12,.09))-.43);
  body = min(body,length(p-vec2(.37,.035))-.32);
  body = min(body,length(p+vec2(.61,.04))-.31);
  body = min(body,length(p-vec2(.71,-.075))-.24);
  float spiral = cos(2.*atan(p.y,p.x)+9.*r+TAU*uSpin);
  body = mix(body,r-.61-.23*spiral,twist);
  float shade = smoothstep(-.18,-.14,p.y+.09*sin(10.*p.x)+.09*spiral*twist);
  vec3 base = mix(vec3(.74,.65,1.),vec3(1.,.74,.82),.5+.5*sin(TAU*uDrift+seed+uHighs));
  vec3 col = mix(base,vec3(1.,.975,.91),.62*shade+.34*smoothstep(-.2,.35,p.y));
  col = mix(col,vec3(1.),.75*smoothstep(-.050,0.,body));
  return vec4(col,1.-smoothstep(-.012,.012,body));
}
`;

export const SKY_FRAGMENT = /* glsl */ `
${PAINT}
${CLOUD}
uniform float uSpread;
varying vec3 vRay;

vec3 planet(vec3 sky, vec2 q, float seed, bool rings) {
  float r = length(q);
  if (r>2.35) return sky;
  q = turn(-.34-.09*sin(TAU*uDrift))*q;
  float z = sqrt(max(0.,1.-r*r));
  float stripe = q.y-.16*z+.04*sin(6.*q.x+TAU*uSpin*.5+seed);
  float light = dot(vec3(q,z),vec3(-.43,.64,.55));
  vec3 body = mix(vec3(.52,.27,.89),vec3(1.,.63,.67),.5+.5*sin(7.*stripe+seed));
  body = mix(body,vec3(1.,.85,.49),.68*smoothstep(.65,.78,cos(15.*stripe+seed)));
  body *= .71+.19*smoothstep(-.18,-.12,light)+.2*max(0.,light);
  body += .28*pow(1.-z,3.);
  body = mix(body,vec3(1.,.95,.8),smoothstep(.95,.99,r));
  body = mix(body,PINK*(line(r-.98,.017)+.55*grid(stripe*4.)),uWire);
  sky = mix(sky,body,1.-smoothstep(.98,1.,r));
  if (rings && (q.y<0. || r>1.)) {
    float b = length(q*vec2(1.,3.85));
    float ring = line(b-1.54,.20)+line(b-1.92,.115)+line(b-2.14,.028);
    vec3 color = mix(CYAN,vec3(1.,.95,.51),.5+.5*cos(14.*b));
    color = mix(color,PINK,smoothstep(1.7,1.91,b));
    sky = mix(sky,color*(.91+.15*cos(46.*b+TAU*uSpin)),clamp(ring,0.,1.));
  }
  return sky;
}

vec3 whirl(vec3 sky, vec2 p, float phase, bool wheel) {
  float r = length(p);
  if (r>1.25) return sky;
  float angle = atan(p.y,p.x)+TAU*phase;
  float arms = wheel ? cos(9.*angle+6.*r) : cos(3.*angle-10.*log(r+.18));
  float a = wheel ? smoothstep(-.12,.12,arms) : pow(.5+.5*arms,2.)*(1.-smoothstep(.26,1.18,r));
  vec3 tint = mix(PINK,vec3(1.,1.,.81),.5+.5*sin(11.*r+phase*TAU));
  sky = mix(sky,tint,(.8+.2*uHighs)*a*(1.-smoothstep(.88,1.,r)));
  return sky+vec3(1.,.94,.65)*(.48*exp(-6.*r)+.52*exp(-28.*r));
}

vec3 fleet(vec3 sky, vec2 p, float seed) {
  float cell = floor(p.x);
  float id = hash(vec2(mod(cell,8.),seed));
  vec2 q = vec2(fract(p.x)-.5,p.y-.25*sin(TAU*(id+uDrift)));
  float amount = smoothstep(.64,.98,sin(TAU*(id+uDrift*(1.+seed*.25+floor(id*5.)*.125))));
  vec4 puff = cloud(q*vec2(2.25,1.25),id*9.,amount);
  return mix(sky,puff.rgb,.94*puff.a*(1.-uWire));
}

vec3 encounter(vec3 sky, vec2 p) {
  float t = -uStart/uProfile.z;
  if (uSaucer<.5 || t<0. || t>1.) return sky;
  float x = mix(-1.42,1.42,t)*(uVariant<.5 ? 1. : -1.);
  vec2 q = (p-vec2(x*uSpread,.26+.07*sin(TAU*t*2.)))/(.11+.08*sin(3.14159*t));
  q = turn(.18*cos(TAU*t))*q;
  float beam = (1.-smoothstep(.3,.46,abs(q.x)/(1.-q.y))) * smoothstep(-2.,-.5,q.y)*step(q.y,-.1);
  sky = mix(sky,candy(q.x+.25*uSpin),.48*beam);
  float dome = length((q-vec2(0.,.04))*vec2(1.,1.16));
  float saucer = length(q*vec2(1.,4.5));
  float rim = length((q+vec2(0.,.06))*vec2(1.,6.));
  sky = mix(sky,mix(CYAN,INK,smoothstep(.24,.49,dome)),1.-smoothstep(.47,.49,dome));
  sky = mix(sky,mix(vec3(.29,.14,.53),vec3(.99,.72,1.),smoothstep(-.08,.15,q.y)),1.-smoothstep(.97,1.,saucer));
  sky = mix(sky,LIME,line(rim-.96,.065));
  float windows = length(vec2(fract(q.x*4.+uSpin)-.5,5.*q.y));
  return mix(sky,vec3(1.,.97,.51),step(windows,.21)*step(abs(q.x),.82));
}

void main() {
  vec3 dir = normalize(vRay);
  vec2 p = vec2(atan(dir.x,-dir.z),asin(clamp(dir.y,-1.,1.)));
  float dusk = .5-.5*cos(TAU*uDay);
  vec3 zenith = mix(vec3(.15,.64,1.),vec3(.58,.38,1.),dusk);
  vec3 middle = mix(vec3(.29,.94,1.),vec3(1.,.58,.71),dusk);
  middle = mix(middle,vec3(.73,.68,1.),.42-.42*cos(TAU*uDay*2.));
  vec3 sky = mix(haze(),mix(middle,zenith,smoothstep(.12,.72,p.y)),smoothstep(.0,.32,p.y));
  vec2 sun = p-vec2(.12+.14*sin(TAU*uDay),.16+.04*cos(TAU*uDay));
  float r = length(sun);
  sky = mix(sky,vec3(1.,.96,.62),.58*exp(-6.*r));
  sky += .07*max(0.,cos(22.*atan(sun.y,sun.x)+TAU*uSpin*.25))*exp(-5.*r);
  sky = mix(sky,vec3(1.,1.,.84),1.-smoothstep(.072,.076,r));
  sky = mix(sky,candy(9.*r),.22*line(r-.33,.038));
  sky = mix(sky,vec3(.009,.004,.038)+vec3(.045,.01,.075)*exp(-9.*abs(p.y)),uWire);
  vec2 stars = p*20.;
  float seed = hash(floor(stars));
  vec2 star = abs(fract(stars)-.5);
  float glint = max(0.,1.-min(star.x,star.y)*26.-max(star.x,star.y)*3.);
  sky += vec3(1.,.96,.83)*step(.79,seed)*glint*(.67+.33*sin(TAU*(uSpin*2.+seed))+.4*uHighs);
  float spread = uSpread;
  float scale = mix(.67,1.,spread);
  sky = whirl(sky,turn(-.42)*(p-vec2(.58*spread,.44))*vec2(5.6,9.)/scale,uSpin*.375,false);
  sky = whirl(sky,turn(.45)*(p-vec2(-.88*spread,.24))*vec2(8.,14.),-uSpin*.5,false);
  sky = whirl(sky,(p-vec2(.84*spread,.265))/.073,uSpin*.3125,true);
  sky = planet(sky,(p-vec2(-.47*spread+.032*sin(TAU*uDrift),.365+.032*cos(TAU*uDrift)))/(.126*scale),0.,true);
  sky = planet(sky,(p-vec2(.395*spread,.26+.018*sin(TAU*uDrift*2.)))/.047,2.,false);
  sky = planet(sky,(p-vec2(-.18*spread,.22+.045*cos(TAU*uDrift)))/.031,4.,false);
  sky = fleet(sky,vec2(p.x*2.05+8.*uDrift*.125+.3,(p.y-.20)*7.5),1.);
  sky = fleet(sky,vec2(p.x*1.5-8.*uDrift*.125+.1,(p.y-.62)*5.8),2.);

  vec2 eq = p-vec2(.08*spread+.07*cos(TAU*uDrift),.414+.3*(1.-spread)+.052*sin(TAU*uDrift*2.));
  eq = turn(.14*sin(TAU*uSpin*.5)-.1)*eq / ((.36+.035*uMids+.012*uPulse)*scale);
  vec2 uv = eq*vec2(1.,3.)+.5;
  vec2 glyph = letters(clamp(uv,.005,.995),5.);
  sky = mix(sky,INK,glyph.g);
  sky = mix(sky,mix(vec3(1.,.99,.71),CYAN,smoothstep(-.1,.13,eq.y)),glyph.r);
  sky = encounter(sky,p);

  float farHill = .057+.028*sin(p.x*14.+uDrift*TAU)+.022*sin(p.x*7.);
  float nearHill = .023+.033*cos(p.x*11.-uDrift*TAU);
  sky = mix(sky,mix(vec3(.74,.68,.96),INK*.27,uWire),1.-smoothstep(farHill,farHill+.003,p.y));
  sky = mix(sky,mix(vec3(.44,.83,.75),INK*.2,uWire),1.-smoothstep(nearHill,nearHill+.003,p.y));
  sky = mix(sky,mix(haze(),vec3(.012,.006,.054),uWire),1.-smoothstep(-.05,.045,p.y));
  gl_FragColor = vec4(finish(sky,sky,reality(vRay*1800.),0.),1.);
}
`;
