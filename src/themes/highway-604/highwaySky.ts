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
uniform float uSpread, uEquation;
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
  q = turn(.12*cos(TAU*t))*q;
  float w = abs(q.x);
  if (w>1.08 || q.y>.65 || q.y< -2.3) return sky;
  float depth = max(0.,-q.y-.3);
  float cone = w/(.19+.39*depth);
  float beam = (1.-smoothstep(.91,1.,cone))*smoothstep(-2.3,-.42,q.y)*step(q.y,-.29);
  sky = mix(sky,mix(vec3(1.,1.,.78),CYAN,cone),beam*(.62+.16*uBass+.2*smoothstep(.76,.94,cone)));

  // Glass canopy, little pilot and reflection above a flared, stepped hull.
  vec2 glass = (q-vec2(0.,.16))*vec2(1.,.94);
  float dome = length(glass);
  if (q.y>.15) {
    sky = mix(sky,INK,1.-smoothstep(.425,.445,dome));
    vec3 canopy = mix(vec3(.22,.22,.65),CYAN,smoothstep(.08,.41,dome));
    float head = length((q-vec2(0.,.29))*vec2(1.15,1.));
    canopy = mix(canopy,LIME,1.-smoothstep(.15,.165,head));
    float eyes = length(turn(-.48)*vec2(w-.068,q.y-.307)*vec2(1.,1.85));
    canopy = mix(canopy,INK,1.-smoothstep(.049,.06,eyes));
    canopy += .68*(1.-smoothstep(.016,.035,abs(dome-.35)))*smoothstep(.30,.44,glass.y-glass.x);
    sky = mix(sky,canopy,1.-smoothstep(.385,.405,dome));
  }
  float roof = .195-.36*max(w-.43,0.);
  float keel = -.34+.34*max(w-.29,0.);
  float hull = max(w-1.,max(q.y-roof,keel-q.y));
  vec3 metal = mix(vec3(.45,.28,.8),vec3(1.,.84,.96),smoothstep(-.02,.13,q.y));
  metal += .34*(1.-smoothstep(.0,.035,roof-q.y));
  metal = mix(metal,vec3(.26,.13,.52),step(q.y,-.14));
  metal = mix(metal,INK,step(abs(q.y+.069),.084));
  float lights = length(vec2(mod(q.x+.11,.22)-.11,q.y+.068));
  vec3 bulb = mix(PINK,vec3(1.,.97,.52),.5+.5*cos(TAU*(q.x-uSpin*2.)));
  metal = mix(metal,bulb,1.-smoothstep(.042,.059,lights));
  metal = mix(metal,CYAN,1.-smoothstep(.009,.023,abs(q.y+.16)));
  sky = mix(sky,INK,1.-smoothstep(.015,.036,hull));
  sky = mix(sky,metal,1.-smoothstep(-.01,.01,hull));
  float emitter = length(vec2(q.x,4.*(q.y+.316)));
  return mix(sky,vec3(.86,1.,.88),1.-smoothstep(.19,.23,emitter));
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
  float sparkle = step(.79,seed)*glint*(.67+.33*sin(TAU*(uSpin*2.+seed))+.4*uHighs);
  sky += vec3(1.,.96,.83)*sparkle;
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

  sky = encounter(sky,p);

  float farHill = .057+.028*sin(p.x*14.+uDrift*TAU)+.022*sin(p.x*7.);
  float nearHill = .023+.033*cos(p.x*11.-uDrift*TAU);
  sky = mix(sky,mix(vec3(.74,.68,.96),INK*.27,uWire),1.-smoothstep(farHill,farHill+.003,p.y));
  sky = mix(sky,mix(vec3(.44,.83,.75),INK*.2,uWire),1.-smoothstep(nearHill,nearHill+.003,p.y));
  sky = mix(sky,mix(haze(),vec3(.012,.006,.054),uWire),1.-smoothstep(-.05,.045,p.y));
  float alt = reality(vRay*1800.);
  vec3 neon = sky;
  if (uGridPortal>.5) {
    float lattice = max(grid(p.x*8.+uDrift),grid(p.y*10.));
    neon = NIGHT*(.24+.68*exp(-5.*abs(p.y))) + vec3(.32,.16,.62)*lattice*.46 + MINT*sparkle;
    float disc = length(p-vec2(.12*spread,.155));
    float slices = smoothstep(-.35,.06,sin(300.*p.y)+smoothstep(.12,.21,p.y));
    neon += CORAL*.42*exp(-12.*abs(disc-.123));
    neon = mix(neon,mix(CORAL,GOLD,smoothstep(.05,.28,p.y)),slices*(1.-smoothstep(.122,.125,disc)));
    neon = mix(neon,NIGHT,1.-smoothstep(farHill,farHill+.003,p.y));
    neon += MINT*.54*line(p.y-farHill,.0016);
    neon = mix(NIGHT,neon,smoothstep(-.05,.045,p.y));
    neon = wirePalette(sky,neon,alt);
  }
  if (uEquation>0.) {
    vec2 eq = p-vec2(.08*spread+.07*cos(TAU*uDrift),.414+.3*(1.-spread)+.052*sin(TAU*uDrift*2.));
    eq = turn(.14*sin(TAU*uSpin*.5)-.1)*eq / ((.30+.03*uMids+.01*uPulse)*scale);
    vec2 uv = eq*vec2(1.,3.)+.5;
    vec2 glyph = letters(clamp(uv,.005,.995),5.);
    // Keep the opposite world visible through the gate free of this world's lettering.
    float opacity = uEquation*mix(1.-alt,alt,uInside)*glyph.g;
    if (uInside>.5 && uGridPortal<.5) {
      vec3 face = mix(vec3(1.,.99,.71),CYAN,smoothstep(-.1,.13,eq.y));
      sky = mix(sky,mix(INK,face,glyph.r),opacity);
    } else {
      float mesh = max(grid(eq.x*16.),grid(eq.y*16.));
      vec3 tint = uInside>.5 ? mix(MINT,CORAL,smoothstep(-.38,.38,eq.x)) : candy(.7*eq.x+.25*uSpin);
      vec3 trace = tint*mix(1.15,.10+.56*mesh,glyph.r);
      neon = mix(neon,trace,opacity);
    }
  }
  gl_FragColor = vec4(finish(sky,neon,alt,0.),1.);
}
`;
