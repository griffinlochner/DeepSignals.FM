import {
  HORIZON, HORIZON_CAPTURE, HORIZON_DISK, HORIZON_JET, HORIZON_KICK, HORIZON_LIGHTNING, HORIZON_MATTER, HORIZON_NEBULA,
} from "./eventHorizonConfig";

function glsl(value: number) {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
}

// Directions, angular radii and tilts of the distant spiral galaxies.
const GALAXIES = [
  { direction: [0.62, 0.38, -0.69], radius: 0.085, tilt: 0.6 },
  { direction: [-0.71, -0.3, 0.63], radius: 0.06, tilt: 2.1 },
  { direction: [-0.35, 0.22, -0.91], radius: 0.045, tilt: 4.0 },
  { direction: [0.5, -0.52, 0.69], radius: 0.07, tilt: 5.2 },
].map(({ direction, radius, tilt }) => {
  const length = Math.hypot(...direction);
  return `vec3(${direction.map((part) => glsl(part / length)).join(", ")}), ${glsl(radius)}, ${glsl(tilt)}`;
});

// Shared by every stage. The hole is at the origin with radius 1 and the disk lies in the plane y = 0.
const COMMON = /* glsl */ `
#define TAU 6.28318530718
#define PI 3.14159265359
#define SLOTS ${HORIZON_LIGHTNING.slots}
// Impact parameter at the edge of the shadow.
const float BC = ${glsl(HORIZON.shadow)};
const float SHELL = ${glsl(HORIZON_NEBULA.radius)};
uniform vec3 uCam;
uniform float uHue;
uniform float uGain;
// Radius and strength of the SURGE's waves of renewal.
uniform vec3 uFront;
uniform vec3 uFrontGain;

// Psychedelic loop in linear light: electric cyan, violet, magenta, orange, gold, pink.
vec3 horizonPalette(float t) {
  const vec3 c0 = vec3(0.02, 0.80, 1.00);
  const vec3 c1 = vec3(0.50, 0.08, 1.00);
  const vec3 c2 = vec3(1.00, 0.06, 0.62);
  const vec3 c3 = vec3(1.00, 0.42, 0.04);
  const vec3 c4 = vec3(1.00, 0.78, 0.22);
  const vec3 c5 = vec3(1.00, 0.25, 0.72);
  float x = fract(t) * 6.0;
  float i = floor(x);
  float f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  vec3 a = i < 0.5 ? c0 : i < 1.5 ? c1 : i < 2.5 ? c2 : i < 3.5 ? c3 : i < 4.5 ? c4 : c5;
  vec3 b = i < 0.5 ? c1 : i < 1.5 ? c2 : i < 2.5 ? c3 : i < 3.5 ? c4 : i < 4.5 ? c5 : c0;
  return mix(a, b, f);
}

float hash11(float p) {
  return fract(sin(p * 127.1 + 3.7) * 43758.5453);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Where a point appears once the hole has bent its light: anything behind the hole is pushed outward
// from it (the primary image of a point lens). Points in front are untouched.
vec3 lensPoint(vec3 p) {
  float lensDistance = length(uCam);
  vec3 toHole = -uCam / lensDistance;
  vec3 toPoint = p - uCam;
  float depth = dot(toPoint, toHole);
  float behind = depth - lensDistance;
  if (behind <= 0.0) return p;
  float range = length(toPoint);
  vec3 dir = toPoint / range;
  float cosine = clamp(dot(dir, toHole), -1.0, 1.0);
  vec3 away = dir - cosine * toHole;
  float sine = length(away);
  if (sine < 1e-5) return p;
  float beta = atan(sine, cosine);
  float ring = 2.0 * behind / (lensDistance * depth);
  float theta = 0.5 * (beta + sqrt(beta * beta + 4.0 * ring));
  return uCam + (cos(theta) * toHole + sin(theta) * away / sine) * range;
}

float renewalWave(float radius, float width) {
  vec3 x = (vec3(radius) - uFront) / width;
  return dot(uFrontGain, exp(-x * x));
}
`;

// One full-screen triangle. Every pixel's ray is bent around the hole in closed form: no ray marching.
export const LENS_VERTEX = /* glsl */ `
uniform mat3 uBasis;
uniform vec2 uTan;
varying vec3 vRay;
void main() {
  vRay = uBasis * vec3(position.xy * uTan, -1.0);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// rgb: light. a: how much of what lies behind (bolts, loose matter) still shows through, so the shadow,
// the disk and the planets hide the layers drawn after this one.
export const LENS_FRAGMENT = /* glsl */ `
${COMMON}
#define BODIES 5
#define KICKS ${HORIZON_KICK.slots}
const float RPH = ${glsl(HORIZON.photonSphere)};
const float R_IN = ${glsl(HORIZON_DISK.inner)};
const float R_BRIGHT = ${glsl(HORIZON_DISK.bright)};
const float R_OUT = ${glsl(HORIZON_DISK.outer)};
const float R_WISP = ${glsl(HORIZON_DISK.wisps)};
const float R_REF = ${glsl(HORIZON_DISK.refRadius)};
const float OPACITY = ${glsl(HORIZON_DISK.opacity)};
const float DOPPLER = ${glsl(HORIZON_DISK.doppler)};
const float FILAMENT_HEIGHT = ${glsl(HORIZON_DISK.filamentHeight)};
const float KICK_WIDTH = ${glsl(HORIZON_KICK.width)};
const float JET_BASE = ${glsl(HORIZON_JET.base)};
const float JET_WIDTH = ${glsl(HORIZON_JET.width)};
const float JET_SPREAD = ${glsl(HORIZON_JET.spread)};
const float FAR_SHELL = ${glsl(HORIZON_NEBULA.farRadius)};
const float BELT_EDGE = ${glsl(HORIZON_NEBULA.edge)};
// Gradients in the noise texture are stored divided by this.
const float GRADIENT_RANGE = ${glsl(HORIZON.noiseGradientRange)};
// r: billow height, gb: its gradient, a: soft fractal noise. Tileable, without mipmaps.
uniform sampler2D uNoise;
uniform float uPixelAngle;
uniform float uSwirl;
uniform float uDrift;
uniform float uJetClock;
uniform float uTwinkle;
uniform float uEnergy;
uniform float uBass;
uniform float uPulse;
uniform float uSparkle;
uniform float uInner;
// x: brightness, y: length, z: width multiplier.
uniform vec3 uJet;
uniform float uRing;
uniform float uLens;
uniform float uFlare;
uniform vec3 uDiskLight;
// x: azimuth, y: distance travelled from the inner edge, z: strength.
uniform vec4 uKick[KICKS];
// x: azimuth, y: height, z: 1 / radius^2, w: brightness.
uniform vec4 uFlash[SLOTS];
uniform vec3 uFlashColor[SLOTS];
// xyz: center, w: radius. Look x: heat, y: how far it has come apart, z: hue, w: seed.
uniform vec4 uBody[BODIES];
uniform vec4 uBodyLook[BODIES];
varying vec3 vRay;

vec3 billow(vec2 uv) {
  vec4 texel = texture2D(uNoise, uv);
  return vec3(texel.r, (texel.gb * 2.0 - 1.0) * GRADIENT_RANGE);
}

// One star per cell in half of the cells, a few of them bright. px is the angle one pixel covers after
// the bending, so squeezed stars fade instead of flickering.
vec3 starLayer(vec2 p, float cells, float size, float px) {
  vec2 g = p * cells;
  vec2 id = floor(g);
  float bright = hash21(id + 7.31);
  if (bright < 0.5) return vec3(0.0);
  bright = pow(2.0 * bright - 1.0, 6.0);
  vec2 h = vec2(hash21(id), hash21(id + 19.19));
  float wanted = size * (0.7 + 1.5 * bright) * cells;
  float radius = min(max(wanted, 1.3 * px * cells), 0.45);
  float point = 1.0 - smoothstep(0.2 * radius, radius, length(g - id - 0.5 - 0.4 * (h - 0.5)));
  float twinkle = 0.72 + 0.28 * sin(TAU * (uTwinkle * (1.0 + floor(3.0 * h.x)) + h.y));
  float spread = wanted / radius;
  return mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.8, 0.92), h.y) * point * twinkle * (0.1 + 2.6 * bright) * spread * spread;
}

vec3 stars(vec3 dir, float px) {
  vec3 ad = abs(dir);
  vec2 uv;
  float face;
  if (ad.x >= ad.y && ad.x >= ad.z) { uv = dir.yz / ad.x; face = dir.x > 0.0 ? 0.0 : 1.0; }
  else if (ad.y >= ad.z) { uv = dir.xz / ad.y; face = dir.y > 0.0 ? 2.0 : 3.0; }
  else { uv = dir.xy / ad.z; face = dir.z > 0.0 ? 4.0 : 5.0; }
  return starLayer(uv + face * 7.13, 44.0, 0.0017, px) + starLayer(uv + face * 3.7 + 1.9, 86.0, 0.0011, px);
}

vec3 galaxy(vec3 dir, vec3 center, float radius, float tilt) {
  float cosine = dot(dir, center);
  if (cosine < 1.0 - 1.3 * radius * radius) return vec3(0.0);
  vec3 tx = normalize(cross(abs(center.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), center));
  vec3 ty = cross(center, tx);
  vec2 g = vec2(dot(dir, tx), dot(dir, ty)) / radius;
  float ct = cos(tilt);
  float st = sin(tilt);
  g = vec2(ct * g.x + st * g.y, (ct * g.y - st * g.x) / 0.5);
  float r = length(g);
  if (r > 1.5) return vec3(0.0);
  float arms = pow(0.5 + 0.5 * cos(2.0 * atan(g.y, g.x) - 7.5 * log(r + 0.1)), 2.0);
  float grain = texture2D(uNoise, g * 0.3 + tilt).a;
  vec3 color = vec3(1.0, 0.86, 0.72) * exp(-45.0 * r * r) * 1.6
    + mix(vec3(0.75, 0.45, 1.0), vec3(0.3, 0.7, 1.0), smoothstep(0.1, 0.9, r)) * exp(-3.0 * r) * (0.15 + 1.4 * arms * (0.5 + grain));
  return color * (1.0 - smoothstep(0.9, 1.5, r));
}

float wrapAngle(float a) {
  return a - TAU * floor(a / TAU + 0.5);
}

// Where a ray from inside a cloud shell meets it: azimuth, height and the distance along the ray.
vec3 shellHit(vec3 o, vec3 v, float radius) {
  float a = max(dot(v.xz, v.xz), 1e-4);
  float hb = dot(o.xz, v.xz);
  float t = (-hb + sqrt(max(hb * hb - a * (dot(o.xz, o.xz) - radius * radius), 0.0))) / a;
  vec3 hit = o + t * v;
  return vec3(atan(hit.z, hit.x), hit.y, t);
}

// The near clouds: a height field of billows thresholded against a belt around the sky, lit by the disk,
// by colour moving through their interiors and by the current discharges. Premultiplied.
vec4 nearClouds(vec3 o, vec3 v) {
  vec3 hit = shellHit(o, v, SHELL);
  float az = hit.x;
  float y = hit.y;
  float center = ${glsl(HORIZON_NEBULA.center[0])} + ${glsl(HORIZON_NEBULA.center[1])} * sin(az + ${glsl(HORIZON_NEBULA.centerPhase[0])})
    + ${glsl(HORIZON_NEBULA.center[2])} * sin(2.0 * az + ${glsl(HORIZON_NEBULA.centerPhase[1])});
  float halfBelt = ${glsl(HORIZON_NEBULA.half[0])} + ${glsl(HORIZON_NEBULA.half[1])} * sin(3.0 * az + ${glsl(HORIZON_NEBULA.halfPhase[0])})
    + ${glsl(HORIZON_NEBULA.half[2])} * sin(5.0 * az + ${glsl(HORIZON_NEBULA.halfPhase[1])});
  float inside = (halfBelt - abs(y - center)) / BELT_EDGE;
  if (inside < -1.6) return vec4(0.0);
  // One unit of q is once around the shell, in both directions.
  vec2 q = vec2(az / TAU, y / (TAU * SHELL));
  vec3 b1 = billow(q * 3.0 + vec2(uDrift * 0.25, 0.0) + 0.17);
  vec3 b2 = billow(q * 9.0 + vec2(-uDrift * 0.5, uDrift * 0.125) + 0.04 * b1.x);
  float height = 0.62 * b1.x + 0.38 * b2.x;
  float slope = 0.62 * b1.z * 3.0 + 0.38 * b2.z * 9.0;
#ifdef HORIZON_DETAIL
  vec3 b3 = billow(q * 25.0 + vec2(uDrift * 0.75, -uDrift * 0.25) + 0.61);
  height = 0.86 * height + 0.14 * b3.x;
  slope = 0.86 * slope + 0.14 * b3.z * 25.0;
#endif
  float lump = 2.0 * height - 1.0;
  float cover = smoothstep(-0.12, 0.2, inside + 1.2 * lump);
  if (cover <= 0.0) return vec4(0.0);

  vec3 flash = vec3(0.0);
  for (int i = 0; i < SLOTS; i++) {
    vec2 offset = vec2(wrapAngle(az - uFlash[i].x) * SHELL, y - uFlash[i].y);
    flash += uFlashColor[i] * (uFlash[i].w * exp(-dot(offset, offset) * uFlash[i].z));
  }
  // Faces turned toward the plane of the disk catch its light; the others a cool glow from the sky.
  float facing = clamp(0.5 + 0.012 * slope * clamp(y / 12.0, -1.0, 1.0), 0.0, 1.0);
  vec3 cloud = mix(vec3(0.004, 0.003, 0.012), vec3(0.022, 0.012, 0.06), height);
  cloud += vec3(0.018, 0.034, 0.11) * 0.7 * (1.0 - facing) * (1.0 - facing);
  cloud += uDiskLight * 0.08 * facing * facing;
  float veins = texture2D(uNoise, q * vec2(6.0, 6.5) + vec2(-uDrift * 0.375, uDrift * 0.25) + 0.29).a;
  vec3 innerColor = horizonPalette(uHue + 0.45 + 0.7 * veins + 0.5 * q.x);
  cloud += innerColor * pow(veins, 3.0) * (1.3 - height) * uInner;
  cloud += flash * (0.2 + 1.3 * (1.0 - height) * (1.0 - height) + 0.5 * facing);
  // A wave of renewal reaches the thin parts of the clouds first.
  float wave = renewalWave(62.0 + 34.0 * height, 9.0);
  cloud += mix(vec3(1.0, 0.8, 0.4), vec3(0.5, 0.95, 1.0), veins) * wave * (0.5 + 1.2 * (1.0 - height));
  // Bright lining where the edge thins out.
  cloud += (vec3(0.02, 0.07, 0.14) + 0.2 * uInner * innerColor + 0.8 * flash) * cover * (1.0 - cover) * 4.0;
  return vec4(cloud * cover, cover);
}

#ifdef HORIZON_DETAIL
// A darker, simpler deck far behind the near clouds, which slides against them as the camera orbits.
vec4 farClouds(vec3 o, vec3 v) {
  vec3 hit = shellHit(o, v, FAR_SHELL);
  float inside = (34.0 + 34.0 * sin(2.0 * hit.x + 1.0) - abs(hit.y - 14.0 - 34.0 * sin(hit.x + 2.5))) / 34.0;
  if (inside < -1.4) return vec4(0.0);
  vec2 q = vec2(hit.x / TAU, hit.y / (TAU * FAR_SHELL));
  vec4 n = texture2D(uNoise, q * 4.0 + vec2(-uDrift * 0.125, 0.0) + 0.53);
  float cover = smoothstep(-0.1, 0.5, inside + 2.2 * (n.r - 0.5));
  vec3 color = vec3(0.004, 0.003, 0.014) + vec3(0.02, 0.012, 0.06) * n.r
    + horizonPalette(uHue + 0.2 + 0.6 * n.a) * pow(n.a, 3.0) * 0.12 * uInner;
  color += vec3(0.7, 0.85, 1.0) * renewalWave(104.0 + 20.0 * n.r, 12.0) * 0.25;
  return vec4(color * cover, cover);
}
#endif

// Everything beyond the hole's surroundings, seen along a ray that has already been bent.
vec3 background(vec3 o, vec3 v, float px) {
  vec4 haze = texture2D(uNoise, v.xz * 0.33 + v.y * vec2(0.21, 0.37) + 0.1);
  vec3 sky = vec3(0.0012, 0.0008, 0.003)
    + mix(vec3(0.14, 0.03, 0.26), vec3(0.02, 0.13, 0.22), haze.r) * pow(haze.a, 4.0) * 0.4;
  sky += stars(v, px);
  sky += galaxy(v, ${GALAXIES[0]}) + galaxy(v, ${GALAXIES[1]}) + galaxy(v, ${GALAXIES[2]}) + galaxy(v, ${GALAXIES[3]});
#ifdef HORIZON_DETAIL
  vec4 deck = farClouds(o, v);
  sky = sky * (1.0 - deck.a) + deck.rgb;
#endif
  vec4 clouds = nearClouds(o, v);
  return sky * (1.0 - clouds.a) + clouds.rgb;
}

// Nearest planet along a ray, no further than limit. Returns its distance and index (-1: none).
float hitBodies(vec3 o, vec3 v, float limit, out int which) {
  which = -1;
  float nearest = limit;
  for (int i = 0; i < BODIES; i++) {
    float radius = uBody[i].w;
    if (radius <= 0.0) continue;
    vec3 oc = o - uBody[i].xyz;
    float half_b = dot(oc, v);
    float disc = half_b * half_b - dot(oc, oc) + radius * radius;
    if (disc <= 0.0) continue;
    float t = -half_b - sqrt(disc);
    if (t > 0.0 && t < nearest) {
      nearest = t;
      which = i;
    }
  }
  return nearest;
}

// Dark rock lit from the hole's side, with glowing fissures that brighten as it heats, and a surface that
// is eaten away as it comes apart. Premultiplied colour and coverage.
vec4 shadeBody(int index, vec3 pos, vec3 v) {
  vec4 body = uBody[0];
  vec4 look = uBodyLook[0];
  for (int i = 1; i < BODIES; i++) {
    if (i == index) { body = uBody[i]; look = uBodyLook[i]; }
  }
  vec3 n = normalize(pos - body.xyz);
  float lit = max(dot(n, normalize(-body.xyz)), 0.0);
  vec2 uv = n.xy * 0.7 + n.z * vec2(0.37, 0.61) + look.w;
  vec4 coarse = texture2D(uNoise, uv);
  vec4 fine = texture2D(uNoise, uv * 2.7 + 0.31);
  float crack = pow(1.0 - abs(2.0 * fine.a - 1.0), 10.0) + 0.5 * pow(1.0 - abs(2.0 * coarse.a - 1.0), 14.0);
  float rim = pow(1.0 - abs(dot(n, v)), 3.0);
  vec3 tone = horizonPalette(look.z + 0.5 * uHue);
  vec3 rock = mix(vec3(0.012, 0.01, 0.02), vec3(0.06, 0.045, 0.08), coarse.r);
  vec3 color = rock * (0.25 + 7.0 * uDiskLight * lit);
  color += mix(vec3(1.0, 0.45, 0.08), tone, 0.35) * crack * (0.4 + 5.0 * look.x);
  color += tone * rim * (0.1 + 0.25 * lit);
  float eaten = look.y * 1.15 - coarse.r - 0.08;
  float cover = 1.0 - smoothstep(-0.05, 0.05, eaten);
  color += vec3(1.0, 0.6, 0.2) * 3.0 * look.y * (1.0 - smoothstep(0.0, 0.12, abs(eaten)));
  return vec4(color * cover * uGain, cover);
}

// x: soft gas, y: billows, z: fine soft noise, w: fine billows, all carried around the hole by the flow.
vec4 diskLayer(vec2 coarse, vec2 fine, float omega, float tau, float id) {
  vec2 shift = vec2(hash11(id), hash11(id + 7.7));
  float turned = omega * tau;
  vec4 a = texture2D(uNoise, vec2(2.0 * (coarse.x - turned) + 0.5 * coarse.y, 1.1 * coarse.y + 0.25 * tau) + shift);
  vec4 b = texture2D(uNoise, vec2(6.0 * (fine.x - turned) + 1.4 * fine.y, 3.6 * fine.y + 0.75 * tau) + shift.yx + 0.05 * a.r);
  return vec4(a.a, a.r, b.a, b.r);
}

// Light and opacity of the accretion flow at a point of the disk plane. Matter turns with radius^-1.5,
// so the inner disk outruns the outer; the shear is restarted in two overlapping phases, which keeps
// the pattern from winding up without ever jumping.
vec4 disk(vec2 p, vec3 view) {
  float radius = length(p);
  if (radius < R_IN * 0.96 || radius > R_WISP) return vec4(0.0);
  vec2 coarse = vec2(atan(p.y, p.x) / TAU, log(radius / R_IN));
  // The fine filaments ride a little above the plane, so they shift against the gas as the view changes.
  vec2 lifted = p - view.xz * (FILAMENT_HEIGHT / max(abs(view.y), 0.3));
  vec2 fine = vec2(atan(lifted.y, lifted.x) / TAU, log(max(length(lifted), R_IN * 0.9) / R_IN));
  float omega = pow(radius / R_REF, -1.5);
  vec2 phase = fract(uSwirl + vec2(0.0, 0.5));
  vec2 weight = 1.0 - abs(2.0 * phase - 1.0);
  vec4 n = weight.x * diskLayer(coarse, fine, omega, phase.x, mod(floor(uSwirl), 16.0))
    + weight.y * diskLayer(coarse, fine, omega, phase.y, mod(floor(uSwirl + 0.5), 16.0) + 31.0);
  float gas = smoothstep(0.3, 0.72, n.x);
  float filaments = pow(smoothstep(0.35, 0.8, n.z), 2.0);
  float knots = smoothstep(0.62, 0.9, n.w);
  // Two trailing spiral arms turning slowly through the flow.
  float arms = 0.5 + 0.5 * cos(TAU * (2.0 * coarse.x - 0.5 * uSwirl) - 5.0 * coarse.y);
  float edge = smoothstep(R_IN * 0.98, R_IN * 1.2, radius);
  float body = 1.0 - smoothstep(R_BRIGHT * 0.55, R_OUT, radius);
  float heat = exp(-1.5 * coarse.y);
  // Bright by the hole, progressively darker toward the rim.
  float reach = mix(0.1, 1.0, exp(-1.2 * coarse.y));
  float density = edge * body * (0.12 + 0.8 * gas * (0.5 + 0.5 * arms) + 1.6 * filaments * (0.4 + 0.6 * gas) + 0.35 * n.y * heat);
  // Faint streamers of gas feeding the disk from far outside it.
  float wisps = (1.0 - body) * (1.0 - smoothstep(R_OUT * 0.9, R_WISP, radius)) * pow(arms, 3.0) * gas * 0.22;

  vec3 tone = horizonPalette(uHue + 0.42 * coarse.y + 0.34 * n.x + 0.05 * sin(TAU * (coarse.x + 0.25 * uSwirl)));
  const vec3 hot = vec3(1.0, 0.84, 0.6);
  vec3 color = mix(tone, hot, 0.85 * heat * heat) * (0.5 + 2.2 * heat + 1.1 * uBass * heat);
  float bright = density * reach * (1.0 + 0.9 * uEnergy + 1.6 * uFlare) + wisps * (0.6 + uEnergy);
  bright += knots * edge * body * reach * (0.3 + 1.6 * uSparkle + 0.8 * uPulse + 1.2 * uFlare);
  vec3 light = color * bright;

  // Each accepted kick sends a wave out from the inner edge, strongest around one azimuth.
  float theta = coarse.x * TAU;
  float kick = 0.0;
  for (int i = 0; i < KICKS; i++) {
    float x = (radius - R_IN - uKick[i].y) / KICK_WIDTH;
    kick += uKick[i].z * exp(-x * x) * (0.3 + 0.7 * pow(0.5 + 0.5 * cos(theta - uKick[i].x), 3.0));
  }
  light += (0.6 * tone + 0.4 * hot) * kick * edge * (0.4 + density) * 1.6;
  light += mix(vec3(1.0, 0.82, 0.45), vec3(0.6, 0.95, 1.0), gas) * renewalWave(radius, 1.6) * (0.5 + 1.5 * density + wisps) * 2.2 * edge;

  // The side turning toward the viewer is brighter and bluer.
  float approach = -dot(vec2(-p.y, p.x) / radius, view.xz);
  float beam = pow(max(1.0 + DOPPLER * approach * inversesqrt(max(radius / R_IN, 1.0)), 0.2), 3.0);
  light *= beam * mix(vec3(1.08, 0.92, 0.85), vec3(0.88, 0.97, 1.15), clamp(0.5 + 0.5 * approach, 0.0, 1.0));
  return vec4(light * uGain, clamp((1.1 * density + 0.3 * wisps) * OPACITY, 0.0, 0.94));
}

float jetStrand(vec3 p, float side) {
  float az = atan(p.z, p.x);
  float h = abs(p.y);
  float n = texture2D(uNoise, vec2(az / TAU * 2.0 + 0.3 * side, 0.07 * h - 0.5 * uJetClock)).a;
  return pow(0.5 + 0.5 * cos(2.0 * az + side * 1.9 * pow(h, 0.8) - TAU * uJetClock + 3.0 * n), 5.0) * (0.5 + n);
}

// Light of the two jets along the disk's axis where a ray passes closest to it. height is the signed
// height of that point, so the caller knows which side of the disk it is on.
vec3 jetLight(vec3 o, vec3 v, out float height) {
  height = 0.0;
  float a = dot(v.xz, v.xz);
  if (a < 1e-4) return vec3(0.0);
  float t = -dot(o.xz, v.xz) / a;
  if (t <= 0.0) return vec3(0.0);
  vec3 q = o + t * v;
  height = q.y;
  float h = abs(q.y);
  if (h < JET_BASE || h > uJet.y) return vec3(0.0);
  float rise = h - JET_BASE;
  float width = (JET_WIDTH + JET_SPREAD * pow(rise, 0.7)) * uJet.z;
  float rho = length(q.xz);
  float across = rho / width;
  if (across > 2.6) return vec3(0.0);
  float side = sign(q.y);
  // The ray enters and leaves the sheath; strands on its near and far walls cross like a corkscrew.
  float chord = sqrt(max(width * width - rho * rho, 0.0) / a);
  float strands = jetStrand(o + (t - chord) * v, side);
#ifdef HORIZON_DETAIL
  strands = 0.6 * strands + 0.6 * jetStrand(o + (t + chord) * v, side);
#endif
  // Knots of energy travelling outward.
  float knots = pow(0.5 + 0.5 * cos(TAU * (0.11 * h - uJetClock)), 6.0);
  vec3 tone = horizonPalette(uHue + 0.55 + 0.012 * h);
  vec3 color = vec3(0.75, 0.95, 1.0) * exp(-11.0 * across * across) * (1.2 + 1.5 * knots)
    + tone * exp(-1.6 * across * across) * (0.2 + 1.5 * strands + 0.5 * knots);
  float fade = smoothstep(0.0, 1.4, rise) * (1.0 - smoothstep(0.4 * uJet.y, uJet.y, h));
  return color * fade * uJet.x * min(inversesqrt(a), 2.5) / (1.0 + 0.03 * rise);
}

void main() {
  vec3 d = normalize(vRay);
  float camDistance = length(uCam);
  // The straight ray passes closest to the hole at P, a distance b from it: the impact parameter.
  float along = -dot(uCam, d);
  vec3 P = uCam + along * d;
  float b = length(P);
  vec3 c = P / max(b, 1e-4);
  bool ahead = along > 0.0;
  bool escapes = b > BC || !ahead;

  // Total bending of the ray, its closest approach, and the straight line it leaves along.
  float x = min(BC / max(b, 1e-4), 0.9995);
  float delta = 0.0;
  float periapsis = b;
  vec3 dOut = d;
  vec3 Q = uCam;
  if (escapes && ahead) {
    delta = (-log(1.0 - x) - 0.2302 * x - 0.17 * x * x) * (0.5 + 0.5 * clamp(along / camDistance, 0.0, 1.0));
    periapsis = 1.1547005 * b * cos(acos(-x) / 3.0);
    float bend = delta * (1.0 + 0.3 * uLens);
    float cb = cos(bend);
    float sb = sin(bend);
    dOut = d * cb - c * sb;
    Q = b * (c * cb + d * sb);
  }
  float span = PI + delta;
  // Angle one pixel covers after the bending. Taken here, outside any branch.
  float px = max(uPixelAngle, 0.6 * length(fwidth(dOut)));

  // The ray's path lies in one plane through the hole. Measured in that plane from the direction back
  // toward the viewer, the path meets the disk at psi, psi + PI, ...: the direct image, then the far side
  // seen around the hole, then the thin ring of higher images.
  vec3 back = -d;
  float psi = atan(-back.y, c.y);
  if (psi < 0.0) psi += PI;
  float phiCam = atan(b, along);
  vec3 diskLight = vec3(0.0);
  float through = 1.0;
#ifdef HORIZON_DETAIL
  const int IMAGES = 3;
#else
  const int IMAGES = 2;
#endif
  for (int k = 0; k < IMAGES; k++) {
    float phi = psi + float(k) * PI;
    if (phi <= phiCam) continue;
    float radius;
    if (escapes) {
      if (phi >= span) break;
      float folded = min(phi, span - phi);
      radius = periapsis / sin(min(PI * folded / (PI + min(delta, PI)), 0.5 * PI));
    } else {
      // A captured ray only meets the disk on its way in.
      if (k > 0) break;
      radius = RPH * (b / BC) / sin(min(0.5 * phi, 0.5 * PI));
    }
    vec3 e = back * cos(phi) + c * sin(phi);
    vec4 flow = disk(radius * e.xz, k == 0 ? d : dOut);
    diskLight += through * flow.rgb * (k == 0 ? 1.0 : 0.85);
    through *= 1.0 - flow.a;
  }
  float firstThrough = through;

  // Planets in front of the hole are met by the straight ray.
  int nearBody;
  float nearT = hitBodies(uCam, d, ahead ? along : 1e5, nearBody);
  float planeT = d.y * uCam.y < 0.0 ? -uCam.y / d.y : 1e9;
  vec4 nearShade = nearBody >= 0 ? shadeBody(nearBody, uCam + nearT * d, d) : vec4(0.0);
  vec3 color = vec3(0.0);
  float open = 1.0;
  if (nearBody >= 0 && nearT < planeT) {
    color += nearShade.rgb;
    open *= 1.0 - nearShade.a;
  }
  color += open * diskLight;
  open *= through;
  if (nearBody >= 0 && nearT >= planeT) {
    color += open * nearShade.rgb;
    open *= 1.0 - nearShade.a;
  }

  // Jets. Their far parts are bent like any point behind the hole, they never cover the shadow, and the
  // one beyond the disk is seen through it.
  float jetHeight;
  float axisT = -dot(uCam.xz, d.xz) / max(dot(d.xz, d.xz), 1e-4);
  float behind = max(axisT - along, 0.0);
  float angle = max(b / camDistance, 1e-3);
  float nudge = min(2.0 * behind / (camDistance * max(axisT, 1.0)) / angle, 2.0 * angle);
  vec3 jets = jetLight(uCam, normalize(d - c * tan(nudge)), jetHeight);
  color += jets * smoothstep(BC, BC * 1.12, b) * (1.0 - nearShade.a) * (jetHeight * uCam.y < 0.0 ? firstThrough : 1.0);

  float alpha = 0.0;
  if (escapes) {
    if (ahead) {
      // Planets behind the hole are met by the line the bent ray leaves along, so they stretch into arcs.
      int farBody;
      float farT = hitBodies(Q, dOut, 1e5, farBody);
      if (farBody >= 0) {
        vec4 farShade = shadeBody(farBody, Q + farT * dOut, dOut);
        color += open * farShade.rgb;
        open *= 1.0 - farShade.a;
      }
    }
    float clear = ahead ? smoothstep(BC, BC * 1.15, b) : 1.0;
    color += open * clear * background(Q, dOut, px);
    alpha = open * clear;
    // The photon ring: light that circled the hole, piled up against the edge of the shadow.
    if (ahead) {
      float edge = smoothstep(BC, BC + 1.5 * uPixelAngle * camDistance, b);
      float shimmer = texture2D(uNoise, vec2(atan(c.y, dot(c, normalize(cross(vec3(0.0, 1.0, 0.0), uCam)))) / TAU * 4.0 - 0.25 * uSwirl, 0.37)).a;
      color += mix(vec3(1.0, 0.86, 0.62), horizonPalette(uHue + 0.3 * shimmer), 0.4)
        * uRing * edge * exp(-(b - BC) / 0.09) * (0.5 + shimmer);
    }
  }
  gl_FragColor = vec4(color, alpha);
}
`;

// Loose matter: dust, the asteroid belt and the luminous streams. One quad per grain.
// aOrbit: radius, inclination, node (streams: arm angle), starting phase. aLook: whole orbits per period
// of the orbit clock, size in world units, brightness, hue. aType: 0 dust, 1 rock, 2 stream.
export const MATTER_VERTEX = /* glsl */ `
${COMMON}
const float STREAM_OUTER = ${glsl(HORIZON_MATTER.streamOuter)};
const float STREAM_INNER = ${glsl(HORIZON_MATTER.streamInner)};
const float STREAM_WINDING = ${glsl(HORIZON_MATTER.streamWinding)};
attribute vec4 aOrbit;
attribute vec4 aLook;
attribute float aType;
uniform float uOrbits;
uniform float uSparkle;
uniform vec2 uViewport;
// Pixels covered by one world unit at distance 1.
uniform float uPixelScale;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float radius = aOrbit.x;
  float angle = aOrbit.w + TAU * uOrbits * aLook.x;
  float bright = aLook.z;
  if (aType > 1.5) {
    // Grains ride a spiral arm inward, fading in far out and into the disk at the end.
    float s = fract(aOrbit.w + uOrbits * aLook.x);
    radius = mix(STREAM_OUTER, STREAM_INNER, s) + aOrbit.x;
    angle = aOrbit.z - STREAM_WINDING * log(radius / STREAM_OUTER) + TAU * uOrbits * 6.0;
    bright *= smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.8, 1.0, s));
  }
  vec3 p = vec3(radius * cos(angle), radius * sin(aOrbit.y) * sin(angle - aOrbit.z), radius * sin(angle));
  vec4 view = viewMatrix * vec4(lensPoint(p), 1.0);
  float wanted = aLook.y * uPixelScale / max(-view.z, 0.5);
  float size = max(wanted, 1.4);
  // A grain too small to draw is drawn at the smallest size, dimmer.
  float shrink = clamp(wanted / 1.4, 0.2, 1.0);
  vec4 clip = projectionMatrix * view;
  clip.xy += position.xy * size * 2.0 / uViewport * clip.w;
  gl_Position = clip;
  vec3 tone = horizonPalette(uHue + aLook.w);
  vec3 color = aType < 0.5 ? mix(vec3(0.5, 0.56, 0.9), tone, 0.5)
    : aType < 1.5 ? mix(vec3(0.75, 0.5, 0.36), tone, 0.25) : tone;
  float twinkle = 1.0 + uSparkle * (aType > 1.5 ? 1.6 : 0.6) * hash11(aOrbit.w * 91.7);
  vColor = (color * bright * twinkle + mix(vec3(1.0, 0.85, 0.5), vec3(0.6, 0.95, 1.0), hash11(aLook.w * 57.3)) * renewalWave(radius, 2.5))
    * shrink * shrink * uGain;
  vUv = position.xy;
}
`;

export const GRAIN_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float d = dot(vUv, vUv);
  gl_FragColor = vec4(vColor * exp(-4.0 * d) * max(1.0 - d, 0.0), 1.0);
}
`;

// Debris of a capture. Every grain rides the same falling spiral a little ahead of or behind the head of
// the object, so the clump is drawn out into a stream as the fall speeds up near the hole.
// aSeed: place along the stream (-1 to 1) and offset across it. aLook: size, brightness, hue, and when
// the grain breaks free of a planet (0 early, 1 late).
export const DEBRIS_VERTEX = /* glsl */ `
${COMMON}
const float START = ${glsl(HORIZON_CAPTURE.startRadius)};
const float END = ${glsl(HORIZON_CAPTURE.endRadius)};
const float END_Q = ${glsl(Math.pow(HORIZON_CAPTURE.endRadius / HORIZON_CAPTURE.startRadius, 1.5))};
const float TURNS = ${glsl(HORIZON_CAPTURE.turns)};
const float FLAT = ${glsl(HORIZON_CAPTURE.dissolve[1])};
attribute vec4 aSeed;
attribute vec4 aLook;
// x: age of the event, y: seconds the fall takes, z: seconds between head and tail, w: brightness.
uniform vec4 uCapture;
// x: starting azimuth, y: node, z: inclination, w: kind.
uniform vec4 uCaptureOrbit;
// x: clump radius, y: how far the object has come apart, z: grain size multiplier.
uniform vec3 uCaptureLook;
uniform vec3 uCaptureTint;
uniform vec2 uHeat;
uniform vec2 uViewport;
uniform float uPixelScale;
varying vec2 vUv;
varying vec3 vColor;

vec4 capturePath(float seconds) {
  float q = 1.0 - clamp(seconds, 0.0, uCapture.y) / uCapture.y * (1.0 - END_Q);
  float radius = START * pow(q, 2.0 / 3.0);
  float angle = uCaptureOrbit.x + TURNS * TAU * log(q) / log(END_Q);
  float incline = uCaptureOrbit.z * smoothstep(FLAT, START * 0.7, radius);
  return vec4(radius * cos(angle), radius * sin(incline) * sin(angle - uCaptureOrbit.y), radius * sin(angle), radius);
}

void main() {
  bool planet = uCaptureOrbit.w < 0.5;
  // Grains leave a planet one after another as it comes apart; the other objects are loose from the start.
  float free = planet ? smoothstep(aLook.w, aLook.w + 0.2, 1.2 * uCaptureLook.y) : 1.0;
  vec4 path = capturePath(uCapture.x + aSeed.x * uCapture.z * free);
  float squeeze = mix(0.3, 1.0, smoothstep(4.0, 16.0, path.w));
  vec3 p = path.xyz + aSeed.yzw * uCaptureLook.x * squeeze * (planet ? mix(1.0, 1.7, free) : 1.0);
  vec4 view = viewMatrix * vec4(lensPoint(p), 1.0);
  float size = max(aLook.x * uCaptureLook.z * uPixelScale / max(-view.z, 0.5), 1.4);
  vec4 clip = projectionMatrix * view;
  clip.xy += position.xy * size * 2.0 / uViewport * clip.w;
  float gain = uCapture.w * (planet ? free : 1.0) * smoothstep(END * 1.02, END * 1.5, path.w);
  gl_Position = gain > 0.0005 ? clip : vec4(2.0, 2.0, 2.0, 1.0);
  float heat = smoothstep(uHeat.x, uHeat.y, path.w);
  vec3 hot = mix(vec3(1.0, 0.5, 0.12), horizonPalette(uHue + aLook.z), 0.45);
  vColor = mix(uCaptureTint, hot * 2.2, heat) * aLook.y * gain * uGain;
  vUv = position.xy;
}
`;

// Screen-space quads along each bolt segment. aSegment: start and end (azimuth, height) on the near cloud
// shell. aParams.x: side, y: 0 start or 1 end, z: thickness, w: slot + how far along the bolt it is.
export const BOLT_VERTEX = /* glsl */ `
${COMMON}
attribute vec4 aSegment;
attribute vec4 aParams;
// x: brightness, y: how much of the bolt has grown.
uniform vec2 uBolt[SLOTS];
uniform vec3 uBoltColor[SLOTS];
uniform vec2 uViewport;
uniform float uWidth;
varying float vAcross;
varying float vBright;
varying vec3 vColor;

vec4 shellPoint(vec2 place) {
  return projectionMatrix * viewMatrix * vec4(lensPoint(vec3(SHELL * cos(place.x), place.y, SHELL * sin(place.x))), 1.0);
}

void main() {
  float slot = floor(aParams.w);
  float order = aParams.w - slot;
  vec2 bolt = uBolt[int(slot)];
  vec4 a = shellPoint(aSegment.xy);
  vec4 b = shellPoint(aSegment.zw);
  vec2 along = (b.xy / b.w - a.xy / a.w) * uViewport;
  along /= max(length(along), 1e-4);
  float halfWidth = 3.0 * uWidth * aParams.z;
  vec4 base = mix(a, b, aParams.y);
  // Each quad is widened across the segment and lengthened a little so neighbours overlap at the joints.
  vec2 offset = vec2(-along.y, along.x) * aParams.x * halfWidth + along * (2.0 * aParams.y - 1.0) * 0.3 * halfWidth;
  bool visible = order <= bolt.y && bolt.x > 0.0005 && aParams.z > 0.001 && a.w > 0.0 && b.w > 0.0;
  gl_Position = visible ? vec4(base.xy + offset * 2.0 / uViewport * base.w, base.zw) : vec4(2.0, 2.0, 2.0, 1.0);
  vAcross = aParams.x;
  vBright = bolt.x * (0.45 + 0.55 * aParams.z);
  vColor = uBoltColor[int(slot)];
}
`;

export const BOLT_FRAGMENT = /* glsl */ `
varying float vAcross;
varying float vBright;
varying vec3 vColor;
void main() {
  float x = vAcross * vAcross;
  float core = exp(-18.0 * x);
  float halo = 0.35 * exp(-3.5 * x) * (1.0 - x);
  gl_FragColor = vec4((vColor * (halo + core) * 2.2 + vec3(1.6) * core * core) * vBright, 1.0);
}
`;

export const POST_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Quarter-resolution bright pass: four bilinear taps cover the 4x4 block, then a soft threshold keeps the hue.
export const BLOOM_DOWN_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 color = 0.25 * (
    texture2D(uSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(uSource, vUv + uTexel * vec2(1.0, -1.0)).rgb
    + texture2D(uSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(uSource, vUv + uTexel * vec2(1.0, 1.0)).rgb);
  float peak = max(color.r, max(color.g, color.b));
  gl_FragColor = vec4(min(color * (max(peak - uThreshold, 0.0) / max(peak, 1e-4)), vec3(12.0)), 1.0);
}
`;

// Nine-tap Gaussian in five fetches.
export const BLOOM_BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(uSource, vUv).rgb * 0.2270270270;
  sum += (texture2D(uSource, vUv + uStep * 1.3846153846).rgb + texture2D(uSource, vUv - uStep * 1.3846153846).rgb) * 0.3162162162;
  sum += (texture2D(uSource, vUv + uStep * 3.2307692308).rgb + texture2D(uSource, vUv - uStep * 3.2307692308).rgb) * 0.0702702703;
  gl_FragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAGMENT = /* glsl */ `
const float BC = ${glsl(HORIZON.shadow)};
uniform sampler2D uScene;
uniform sampler2D uBloomMap;
uniform float uBloom;
uniform float uFringe;
uniform float uExposure;
uniform float uToneMap;
uniform float uSaturation;
uniform float uColor;
uniform float uStoppedBrightness;
uniform float uAspect;
uniform mat3 uBasis;
uniform vec2 uTan;
uniform vec3 uCam;
varying vec2 vUv;
void main() {
  vec2 offset = vUv - 0.5;
  vec2 centered = offset * vec2(uAspect, 1.0);
  float edge = dot(centered, centered);
  // Radial color fringe: red and blue part ways toward the edges of the frame.
  vec2 fringe = offset * (uFringe * edge);
  vec3 color = vec3(
    texture2D(uScene, vUv - fringe).r,
    texture2D(uScene, vUv).g,
    texture2D(uScene, vUv + fringe).b);
  // No glow is allowed to spill into the shadow: the void stays absolutely black.
  vec3 ray = normalize(uBasis * vec3(offset * 2.0 * uTan, -1.0));
  float impact = length(uCam - dot(uCam, ray) * ray);
  float outside = dot(uCam, ray) < 0.0 ? smoothstep(BC * 0.97, BC * 1.04, impact) : 1.0;
  color = (color + texture2D(uBloomMap, vUv).rgb * uBloom * outside) * uExposure;
  // Filmic shoulder: bright overlaps roll off toward white instead of clipping each channel.
  float peak = max(color.r, max(color.g, color.b));
  vec3 preserved = color * ((1.0 - exp(-peak)) / max(peak, 1e-4));
  vec3 mapped = mix(clamp(color, 0.0, 1.0), mix(preserved, 1.0 - exp(-color), 0.25), uToneMap);
  mapped *= 1.0 - 0.3 * smoothstep(0.3, 1.2, edge);
  // CHROMA off is restrained; stopped playback is black and white, and color returns as the music starts.
  float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(vec3(luma), mapped, uSaturation);
  mapped = mix(vec3(luma) * uStoppedBrightness, mapped, uColor);
  mapped = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(mapped + (grain - 0.5) / 255.0 * step(0.002, luma), 1.0);
}
`;
