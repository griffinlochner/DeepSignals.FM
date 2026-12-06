import {
  RAPIDS, RAPIDS_COLOR, RAPIDS_FLORA, RAPIDS_PATH, RAPIDS_RIVER, RAPIDS_SKY, RAPIDS_SURGE, RAPIDS_TERRAIN,
} from "./mycelialRapidsConfig";

export function glsl(value: number) {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
}

export function vec(values: readonly number[]) {
  return `vec${values.length}(${values.map(glsl).join(", ")})`;
}

const MAX_TURN = RAPIDS_PATH.amplitude[0] * RAPIDS_PATH.frequency[0] ** 2 + RAPIDS_PATH.amplitude[1] * RAPIDS_PATH.frequency[1] ** 2;

// Shared by every stage. s is the distance downstream of the camera; d is the wrapped pattern distance along
// the route (uTravel + s); e is the offset from the shoreline (positive on land); side is -1 or 1.
// Positions are relative to the camera's place on the centerline, which never leaves the origin.
export const COMMON = /* glsl */ `
#define TAU 6.28318530718
const float EYE = ${glsl(RAPIDS.eyeHeight)};
const float BEHIND = ${glsl(RAPIDS.behind)};
const float SPAN = ${glsl(RAPIDS.depth + RAPIDS.behind)};
const float PERIOD = ${glsl(RAPIDS.period)};
const float LAPS = ${glsl(RAPIDS.period / (RAPIDS.depth + RAPIDS.behind))};
const float FOG_START = ${glsl(RAPIDS.fogStart)};
const float FOG_END = ${glsl(RAPIDS.fogEnd)};
const vec4 PATH_AMP = ${vec(RAPIDS_PATH.amplitude)};
const vec4 PATH_FREQ = ${vec(RAPIDS_PATH.frequency)};
const float GRADE = ${glsl(RAPIDS_PATH.grade)};
const float CASCADE_SPACING = ${glsl(RAPIDS_PATH.cascadeSpacing)};
const float CASCADE_DROP = ${glsl(RAPIDS_PATH.cascadeDrop)};
const float CASCADE_HALF = ${glsl(0.5 * RAPIDS_PATH.cascadeLength / RAPIDS_PATH.cascadeSpacing)};
const float RAPID_LOW = ${glsl(RAPIDS_PATH.rapidLow)};
const float RAPID_HIGH = ${glsl(RAPIDS_PATH.rapidHigh)};
const float BANK = ${glsl(RAPIDS_PATH.bank)};
const float MAX_TURN = ${glsl(MAX_TURN)};
const float WIDTH = ${glsl(RAPIDS_RIVER.halfWidth)};
const vec4 WIDTH_AMP = ${vec(RAPIDS_RIVER.widthAmplitude)};
const vec4 WIDTH_LENGTH = ${vec(RAPIDS_RIVER.widthLength)};
const vec4 WIDTH_PHASE = ${vec(RAPIDS_RIVER.widthPhase)};
const vec4 WIDTH_SIDE = ${vec(RAPIDS_RIVER.widthSidePhase)};
const float HUE_LENGTH = ${glsl(RAPIDS_COLOR.hueLength)};
const float HILL = ${glsl(RAPIDS_TERRAIN.hill)};
const float WALL_NEAR = ${glsl(RAPIDS_TERRAIN.wallNear)};
const float WALL_FAR = ${glsl(RAPIDS_TERRAIN.wallFar)};
const float VEIN_TILE = ${glsl(RAPIDS_TERRAIN.veinTile)};
const float CANOPY_LOW = ${glsl(RAPIDS_TERRAIN.canopyLow)};
const float CANOPY_HIGH = ${glsl(RAPIDS_TERRAIN.canopyHigh)};
const float WAVE_WIDTH = ${glsl(RAPIDS_SURGE.waveWidth)};
const float SURGE_SPREAD = ${glsl(RAPIDS_SURGE.spread)};

// Wrapped pattern distance of the camera, the route phases at the camera, the wrapped distance the water has
// flowed, and the scene clocks (cycles, wrapped in mycelialRapidsRuntime).
uniform float uTravel;
uniform vec4 uPathPhase;
uniform float uWater;
uniform float uHue;
uniform float uFlow;
uniform float uWave;
uniform float uSway;
uniform float uNet;
uniform float uBeat;
uniform float uGain;
uniform float uEnergy;
uniform float uPulse;
uniform float uMids;
uniform float uSparkle;
uniform float uAwake;
// Mist, the glow where the river vanishes into it, the direction of that place, and how thick the low mist is.
uniform vec3 uMist;
uniform vec3 uGlow;
uniform vec3 uAhead;
uniform float uHaze;
uniform vec3 uSurgeFront;
uniform vec3 uSurgeGain;

// Cascades passed by pattern distance d: whole steps plus the share of the one in progress.
float cascadeSteps(float d) {
  float steps = d / CASCADE_SPACING;
  return floor(steps) + smoothstep(0.5 - CASCADE_HALF, 0.5 + CASCADE_HALF, fract(steps));
}

// Centerline s units downstream, relative to the point of the centerline under the camera.
vec3 pathOffset(float s) {
  vec4 wave = PATH_AMP * (sin(uPathPhase + PATH_FREQ * s) - sin(uPathPhase));
  float fall = GRADE * s + CASCADE_DROP * (cascadeSteps(uTravel + s) - cascadeSteps(uTravel));
  return vec3(wave.x + wave.y, wave.z + wave.w - fall, -s);
}

// Sideways slope of the centerline.
float pathTurn(float s) {
  vec4 wave = PATH_AMP * PATH_FREQ * cos(uPathPhase + PATH_FREQ * s);
  return wave.x + wave.y;
}

// How steeply the river falls (drop per unit). Never negative.
float pathDescent(float s) {
  vec4 wave = PATH_AMP * PATH_FREQ * cos(uPathPhase + PATH_FREQ * s);
  float x = clamp((fract((uTravel + s) / CASCADE_SPACING) - 0.5 + CASCADE_HALF) / (2.0 * CASCADE_HALF), 0.0, 1.0);
  return GRADE - wave.z - wave.w + CASCADE_DROP * 6.0 * x * (1.0 - x) / (2.0 * CASCADE_HALF * CASCADE_SPACING);
}

// 0 in calm water, 1 in full rapids.
float rapidAt(float s) {
  return smoothstep(RAPID_LOW, RAPID_HIGH, pathDescent(s));
}

// Distance from the centerline to the shoreline.
float halfWidth(float d, float side) {
  return WIDTH + dot(WIDTH_AMP, sin(TAU * d / WIDTH_LENGTH + WIDTH_PHASE + WIDTH_SIDE * side));
}

// 1 under dense canopy, 0 in an open clearing.
float canopyAt(float d) {
  return smoothstep(-0.35, 0.45, sin(TAU * d / 960.0 + 0.6) + 0.45 * sin(TAU * d / 384.0 + 2.0));
}

// Bioluminescent loop in linear light: cyan, indigo, magenta, hot pink, amber, lime.
vec3 glowPalette(float t) {
  const vec3 c0 = vec3(0.02, 0.85, 1.00);
  const vec3 c1 = vec3(0.22, 0.18, 1.00);
  const vec3 c2 = vec3(0.85, 0.06, 1.00);
  const vec3 c3 = vec3(1.00, 0.08, 0.45);
  const vec3 c4 = vec3(1.00, 0.45, 0.05);
  const vec3 c5 = vec3(0.30, 1.00, 0.15);
  float x = fract(t) * 6.0;
  float i = floor(x);
  float f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  vec3 a = i < 0.5 ? c0 : i < 1.5 ? c1 : i < 2.5 ? c2 : i < 3.5 ? c3 : i < 4.5 ? c4 : c5;
  vec3 b = i < 0.5 ? c1 : i < 1.5 ? c2 : i < 2.5 ? c3 : i < 3.5 ? c4 : i < 4.5 ? c5 : c0;
  return mix(a, b, f);
}

// Palette position of a stretch of river.
float zoneHue(float d) {
  return uHue + d / HUE_LENGTH;
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Value noise whose x lattice repeats every wrap cells, so it is seamless over the pattern period.
float vnoise(vec2 p, float wrap) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, wrap);
  float x1 = mod(i.x + 1.0, wrap);
  return mix(
    mix(hash21(vec2(x0, i.y)), hash21(vec2(x1, i.y)), f.x),
    mix(hash21(vec2(x0, i.y + 1.0)), hash21(vec2(x1, i.y + 1.0)), f.x), f.y);
}

// Ground height relative to the calm water. It crosses the water exactly at e = 0, stays above it on land,
// swells into mossy mounds and rises into the wall of distant jungle.
float terrainHeight(float d, float e, float side) {
  float y = e + side * 517.0;
  float n1 = vnoise(vec2(d / 48.0, y / 48.0), PERIOD / 48.0);
  float n2 = vnoise(vec2(d / 16.0, y / 16.0 + 7.0), PERIOD / 16.0);
  float bed = 0.5 * min(e, 0.0);
  float lip = 1.3 * smoothstep(0.0, 3.0, e);
  float mounds = smoothstep(1.0, 12.0, e) * ((n1 - 0.15) * 5.0 + (n2 - 0.3) * 1.6);
  float wall = smoothstep(WALL_NEAR, WALL_FAR, e) * (HILL * (0.45 + 0.55 * canopyAt(d)) * (0.55 + 0.45 * n1) + 9.0 * n2);
  return bed + lip + mounds + wall;
}

// Colour everything dissolves into with distance: mist, brightest where the river vanishes into it.
vec3 horizonMist(vec3 dir) {
  float toward = max(dot(dir, uAhead), 0.0);
  return uMist + uGlow * (0.12 + 0.88 * pow(toward, 20.0));
}

float fogAmount(float dist) {
  return smoothstep(FOG_START, FOG_END, dist);
}

// Distance fog plus a low mist that hugs the river. height is measured from the calm water.
vec3 withFog(vec3 color, vec3 pos, float height) {
  float dist = length(pos);
  float low = uHaze * exp(-max(height, 0.0) / 3.5) * smoothstep(12.0, 110.0, dist);
  return mix(color, horizonMist(pos / dist) * (1.0 + 0.6 * low), max(fogAmount(dist), low));
}

// Light of the SURGE waves passing s units downstream. They reach the jungle later than the river, so
// each wave spreads outward from the water.
float surgeFlare(float s, float e) {
  vec3 x = (vec3(s + SURGE_SPREAD * max(e, 0.0)) - uSurgeFront) / WAVE_WIDTH;
  return dot(uSurgeGain, exp(-x * x));
}

// Pulses that travel through the whole network: downstream along the river and outward into the jungle.
float networkPulse(float d, float e) {
  return pow(0.5 + 0.5 * sin(TAU * (d / 120.0 - max(e, 0.0) / 30.0 - uNet)), 6.0);
}
`;

// Fragment stages only. uVeins: r main veins, g distance to the nearest cell centre, b soft noise,
// a capillaries. uWaves: r height, gb gradient, a froth. Both tile and are mip-mapped.
export const TEXTURES = /* glsl */ `
uniform sampler2D uVeins;
uniform sampler2D uWaves;

// tex is a sample of uVeins. Returns the light in the main veins (x) and in the capillaries (y): a faint
// resting glow, patches that awaken with sustained energy, light running along the strands, the
// network's travelling pulses and the SURGE.
vec2 mycelium(vec4 tex, float d, float e, float flare) {
  float level = clamp(uAwake + 1.5 * flare, 0.0, 1.0);
  float awake = smoothstep(-0.15, 0.15, 0.2 + 0.85 * level - tex.b);
  float running = pow(0.5 + 0.5 * sin(TAU * (2.0 * tex.g - 2.0 * uNet)), 3.0);
  float pulse = networkPulse(d, e);
  return vec2(
    tex.r * (0.1 + awake * (0.45 + 0.7 * running) + 2.4 * pulse + 3.0 * flare),
    tex.a * (0.03 + 0.4 * awake + 0.8 * pulse + 1.2 * flare));
}
`;

// Recycled objects: base is the object's place in the span. Returns s; d is the pattern distance.
export const OBJECTS = /* glsl */ `
float objectAhead(float base, out float d) {
  float s = mod(base - mod(uTravel, SPAN), SPAN) - BEHIND;
  d = uTravel + s;
  return s;
}

// Each trip around the span is a new lap, and each lap gives the object a new place and look.
float lapOf(float d, float base) {
  return mod(floor((d + BEHIND - base) / SPAN + 0.5), LAPS);
}

// Where the large scenery stands in each lap, solved in mycelialRapidsLayout so that nothing overlaps.
// x: side, y: offset from the shoreline, z: scale (0 when it is left out of the lap), w: a trunk's height.
uniform sampler2D uLayout;
vec4 layoutAt(float slot, float lap) {
  return texelFetch(uLayout, ivec2(int(slot + 0.5), int(lap + 0.5)), 0);
}
`;

// position.x: -1 to 1 across the river (the edges lie under the banks). position.z: 0 to 1 along the span.
export const WATER_VERTEX = /* glsl */ `
${COMMON}
const float MARGIN = ${glsl(RAPIDS_RIVER.margin)};
varying float vL;
varying float vD;
varying float vS;
varying vec3 vPos;
void main() {
  float s = -BEHIND + SPAN * pow(position.z, 1.6);
  float d = uTravel + s;
  float side = position.x < 0.0 ? -1.0 : 1.0;
  float l = position.x * (halfWidth(d, side) + MARGIN);
  vec3 p = pathOffset(s);
  // A gentle swell that runs with the water, taller in the rapids and still at the banks.
  float w = d - uWater;
  float swell = 0.5 * sin(TAU * (w / 24.0 - 0.5 * uWave) + 0.6 * l)
    + 0.3 * sin(TAU * (w / 9.6 + 0.25 * uWave) - 0.9 * l + 1.7)
    + 0.2 * sin(TAU * (w / 60.0 - 0.25 * uWave) + 0.25 * l + 0.4);
  p.x += l;
  p.y += swell * (0.04 + 0.16 * rapidAt(s)) * smoothstep(0.0, 0.35, 1.0 - abs(position.x)) - EYE;
  vL = l;
  vD = d;
  vS = s;
  vPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const WATER_FRAGMENT = /* glsl */ `
${COMMON}
${TEXTURES}
const float GRADIENT_RANGE = ${glsl(RAPIDS_SKY.gradientRange)};
uniform vec3 uSkyTint;
varying float vL;
varying float vD;
varying float vS;
varying vec3 vPos;
void main() {
  float dist = length(vPos);
  vec3 view = vPos / dist;
  float side = vL < 0.0 ? -1.0 : 1.0;
  float width = halfWidth(vD, side);
  float shore = width - abs(vL);
  float across = vL / width;
  float rapid = rapidAt(vS);
  float flare = surgeFlare(vS, 0.0);
  float hue = zoneHue(vD);

  // Stream coordinates: distance along the water (it moves downstream past the banks) and a lateral
  // coordinate that follows the banks, so the streamlines gather where the river narrows.
  vec2 q = vec2(vD - uWater, across * WIDTH);
  // Slow eddies: the pattern is pushed along the contours of a drifting noise field.
  vec4 swirl = texture2D(uWaves, q / vec2(120.0, 60.0) + vec2(0.0, 0.0625 * uFlow));
  q += vec2(swirl.b - 0.5, 0.5 - swirl.g) * (5.0 + 5.0 * rapid);
  // Flow map: mid-stream runs ahead of the water by the banks. Two copies of the pattern are carried by
  // that shear half a cycle apart and cross-faded, so it flows for ever without stretching.
  float lead = (0.45 - across * across) * (6.0 + 8.0 * rapid);
  vec2 phase = fract(vec2(uWave, uWave + 0.5));
  vec2 weight = 1.0 - abs(2.0 * phase - 1.0);
  vec2 qa = q - vec2(lead * (phase.x - 0.5), 0.0);
  vec2 qb = q - vec2(lead * (phase.y - 0.5), 0.0) + vec2(0.0, 23.0);

  vec4 swell = texture2D(uWaves, qa / vec2(40.0, 16.0)) * weight.x + texture2D(uWaves, qb / vec2(40.0, 16.0)) * weight.y;
  vec2 drift = vec2(0.0, 0.125 * uWave);
  vec4 ripple = texture2D(uWaves, qa / vec2(12.0, 6.0) + drift) * weight.x + texture2D(uWaves, qb / vec2(12.0, 6.0) + drift) * weight.y;
  float chop = 1.0 + 1.6 * rapid + 0.5 * uPulse + 1.5 * flare;
  vec2 slope = (0.4 * (swell.gb * 2.0 - 1.0) / vec2(40.0, 16.0) + 0.1 * (ripple.gb * 2.0 - 1.0) / vec2(12.0, 6.0))
    * GRADIENT_RANGE * chop;

  // Surface normal: the river's own tilt, perturbed along and across the stream.
  float descent = pathDescent(vS);
  vec3 along = normalize(vec3(pathTurn(vS), -descent, -1.0));
  vec3 normal = normalize(normalize(vec3(0.0, 1.0, -descent)) - vec3(slope.y, 0.0, 0.0) - along * slope.x);
  float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(normal, -view), 0.0), 5.0);
  vec3 ray = reflect(view, normal);
  ray.y = abs(ray.y) + 0.02;

  // What the surface mirrors: night sky where the canopy is open, the glow down the river drawn out into
  // a glittering path, and the lights of each bank where the reflected ray would meet them.
  vec3 mirrored = uSkyTint * (0.25 + 0.75 * (1.0 - canopyAt(vD))) * (0.4 + 0.6 * ray.y);
  float beam = max(dot(normalize(vec3(ray.x, 0.25 * ray.y, ray.z)), uAhead), 0.0);
  mirrored += uGlow * (0.5 * pow(beam, 10.0) + 10.0 * pow(beam, 90.0));
  float lampLevel = (0.35 + 0.8 * uMids + 0.5 * uPulse + 2.0 * flare) * uGain;
  for (int i = 0; i < 2; i++) {
    float bank = i == 0 ? -1.0 : 1.0;
    float toward = bank * ray.x;
    float reach = (halfWidth(vD, bank) - bank * vL) / max(toward, 0.04);
    float height = reach * ray.y;
    float spot = vD - reach * ray.z;
    vec4 lights = texture2D(uVeins, vec2(spot / 48.0, height / 16.0 + 0.31 * bank));
    float lamp = 1.0 - smoothstep(0.1, 0.5, lights.g) + 0.6 * lights.r;
    mirrored += glowPalette(zoneHue(spot) + 0.22 * bank + 0.5 * lights.b) * lamp * lampLevel
      * exp(-height / 8.0) * smoothstep(0.0, 1.5, height) * step(0.0, toward);
  }

  // Luminous currents under the surface: a web of light threads drawn out along the stream and bent by
  // the swell above them, so they waver like light through moving water.
  vec2 bend = (swell.gb - 0.5) * 10.0;
  vec4 threads = texture2D(uVeins, (qa + bend) / vec2(64.0, 20.0)) * weight.x + texture2D(uVeins, (qb + bend) / vec2(64.0, 20.0)) * weight.y;
  vec3 tone = glowPalette(hue + 0.12 * across + 0.45 * threads.b + 0.2 * swirl.r);
  float current = threads.r * (0.3 + 1.1 * uEnergy + 0.7 * uPulse + 0.6 * rapid + 3.0 * flare);
  float glints = threads.a * (0.06 + 0.7 * uSparkle + flare);
  vec3 lit = (tone * current + mix(glowPalette(hue + 0.5 + 0.3 * threads.b), vec3(1.0), 0.3) * glints) * uGain;

  // Luminous foam: along the banks, on the crests of the rapids, broken up by froth that rides the flow.
  float crest = smoothstep(0.7, 0.95, ripple.r + 0.25 * swell.r);
  float shoreFoam = 1.0 - smoothstep(0.0, 1.4, shore + (ripple.a - 0.5) * 1.8);
  float foam = clamp(0.85 * shoreFoam + rapid * (0.08 + 1.3 * crest) * smoothstep(0.45, 0.8, ripple.a) + 0.6 * flare * crest, 0.0, 1.0);
  foam *= smoothstep(0.2, 0.55, ripple.a + 0.5 * foam);
  // Fine lace that rides the water breaks the foam into bubbles and streaks.
  foam *= smoothstep(0.25, 0.65, texture2D(uWaves, q / vec2(4.0, 2.0) + drift).a + 0.35 * foam);
  vec3 foamColor = mix(vec3(0.75, 0.9, 1.0), glowPalette(hue + 0.5), 0.35) * (0.35 + 0.7 * uEnergy + 0.5 * uPulse + 2.0 * flare) * uGain;

  vec3 color = vec3(0.0015, 0.003, 0.011) + vec3(0.0, 0.012, 0.02) * exp(-max(shore, 0.0) / 2.5);
  color += tone * swell.r * swell.r * 0.07 * (0.4 + uEnergy) * uGain;
  color += lit * (1.0 - 0.55 * fresnel) + mirrored * fresnel;
  color = mix(color, foamColor, 0.85 * foam);
  // Wisps of mist lying on the far water.
  color = mix(color, horizonMist(view) * 1.3, 0.25 * swirl.a * uHaze * smoothstep(30.0, 150.0, dist));
  gl_FragColor = vec4(withFog(color, vPos, 1.2), 1.0);
}
`;

// position.x: offset from the shoreline. position.y: side (-1 or 1). position.z: row index.
export const TERRAIN_VERTEX = /* glsl */ `
${COMMON}
const float ROW_SPACING = ${glsl(RAPIDS_TERRAIN.rowSpacing)};
varying vec3 vPos;
varying vec3 vNormal;
varying float vD;
varying float vE;
varying float vS;
varying float vH;
varying float vSide;
void main() {
  // Rows stay on fixed places along the route, so the height they sample never changes under them.
  float s = position.z * ROW_SPACING - BEHIND - mod(uTravel, ROW_SPACING);
  float d = uTravel + s;
  float e = position.x;
  float side = position.y;
  float h = terrainHeight(d, e, side);
  float rise = (terrainHeight(d, e + 0.6, side) - h) / 0.6;
  float climb = (terrainHeight(d + 0.6, e, side) - h) / 0.6;
  vec3 center = pathOffset(s);
  vec3 p = vec3(center.x + side * (halfWidth(d, side) + e), center.y - EYE + h, -s);
  vPos = p;
  vNormal = vec3(-side * rise, 1.0, climb);
  vD = d;
  vE = e;
  vS = s;
  vH = h;
  vSide = side;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `
${COMMON}
${TEXTURES}
varying vec3 vPos;
varying vec3 vNormal;
varying float vD;
varying float vE;
varying float vS;
varying float vH;
varying float vSide;
void main() {
  vec3 normal = normalize(vNormal);
  float hue = zoneHue(vD);
  float flare = surgeFlare(vS, vE);
  vec2 uv = vec2(vD, vE + 90.0 + 40.0 * vSide);
  vec4 tex = texture2D(uVeins, uv / VEIN_TILE);
  float land = smoothstep(-0.2, 0.6, vE);
  float wall = smoothstep(WALL_NEAR, WALL_FAR, vE);

  // Dark loam, moss glowing faintly on the faces turned up, and the river's light on the banks beside it.
  vec3 color = vec3(0.004, 0.004, 0.008) * (0.6 + 0.8 * tex.b);
  color += vec3(0.006, 0.034, 0.012) * max(normal.y, 0.0) * smoothstep(0.35, 0.7, tex.b + 0.3 * normal.y) * (0.5 + 0.8 * uEnergy) * uGain * (1.0 - wall);
  float waterLight = exp(-max(vE, 0.0) / 6.0) * (0.35 + 0.65 * max(-vSide * normal.x, 0.0));
  color += glowPalette(hue + 0.05) * waterLight * (0.03 + 0.1 * uEnergy + 0.08 * uPulse + 0.4 * flare) * uGain;

  // The living network: branching veins across the ground, thinning out toward the jungle wall, where a
  // far larger web of light climbs through the trees.
  vec2 net = mycelium(tex, vD, vE, flare);
  color += (glowPalette(hue + 0.38) * net.x * 1.5 + glowPalette(hue + 0.02) * net.y * 0.25) * uGain * land * (1.0 - 0.85 * wall);
  vec4 distant = texture2D(uVeins, uv / 192.0);
  vec2 distantNet = mycelium(distant, vD, vE, flare);
  color += glowPalette(hue + 0.3 + 0.4 * distant.b) * (0.3 * distantNet.x + 0.08 * distantNet.y) * uGain * wall;

  // Glowing buds scattered over the moss.
  vec2 g = uv * 1.25;
  vec2 cell = floor(g);
  cell.x = mod(cell.x, PERIOD * 1.25);
  float pick = hash21(cell);
  vec2 spot = g - floor(g) - 0.5 - 0.6 * (vec2(hash21(cell + 3.3), hash21(cell + 7.7)) - 0.5);
  float bud = step(0.86, pick) * (1.0 - smoothstep(0.04, 0.2, length(spot))) * (1.0 - smoothstep(0.08, 0.3, fwidth(g.x)));
  color += glowPalette(hue + 3.0 * pick) * bud * (0.5 + uMids + 1.5 * networkPulse(vD, vE) + 2.0 * flare) * uGain * land * (1.0 - wall);

  gl_FragColor = vec4(withFog(color, vPos, vH), 1.0);
}
`;

// One full-screen triangle at the far plane, drawn after the scenery so only open sky is shaded.
export const SKY_VERTEX = /* glsl */ `
uniform mat3 uBasis;
uniform vec2 uTan;
varying vec3 vRay;
void main() {
  vRay = uBasis * vec3(position.xy * uTan, -1.0);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

export const SKY_FRAGMENT = /* glsl */ `
${COMMON}
${TEXTURES}
const float GALAXY_RADIUS = ${glsl(RAPIDS_SKY.galaxyRadius)};
const float PLANET_RADIUS = ${glsl(RAPIDS_SKY.planetRadius)};
uniform float uDrift;
// Brightness of the nebula, galaxy and planet, and of the ribbons of light.
uniform float uSky;
uniform float uRibbon;
// Radians covered by one pixel.
uniform float uPixelAngle;
uniform vec2 uGalaxy;
uniform vec2 uPlanet;
varying vec3 vRay;

// One star per cell in half of the cells, a few of them bright.
vec3 starLayer(vec2 p, float cells, float size) {
  vec2 g = p * cells;
  vec2 id = floor(g);
  float bright = hash21(id + 7.31);
  if (bright < 0.5) return vec3(0.0);
  bright = pow(2.0 * bright - 1.0, 6.0);
  vec2 h = vec2(hash21(id), hash21(id + 19.19));
  float radius = max(size * (0.7 + 1.5 * bright), 1.3 * uPixelAngle) * cells;
  float point = 1.0 - smoothstep(0.2 * radius, radius, length(g - id - 0.5 - 0.4 * (h - 0.5)));
  float twinkle = 0.72 + 0.28 * sin(TAU * (uFlow * (1.0 + floor(3.0 * h.x)) + h.y));
  return mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.8, 0.92), h.y) * point * twinkle * (0.1 + 2.6 * bright);
}

vec3 galaxy(vec2 p) {
  vec2 g = p - uGalaxy;
  g = vec2(0.825 * g.x + 0.565 * g.y, (0.825 * g.y - 0.565 * g.x) / 0.5);
  float r = length(g) / GALAXY_RADIUS;
  if (r > 1.5) return vec3(0.0);
  // Two logarithmic arms; twice the angle keeps them continuous around the back.
  float arms = pow(0.5 + 0.5 * cos(2.0 * atan(g.y, g.x) - 7.5 * log(r + 0.1) + TAU * uDrift * 0.25), 2.0);
  float grain = texture2D(uVeins, g * 3.0 + 0.4).b;
  vec3 color = vec3(1.0, 0.86, 0.72) * exp(-45.0 * r * r) * 1.8
    + mix(vec3(0.8, 0.4, 1.0), vec3(0.3, 0.7, 1.0), smoothstep(0.1, 0.9, r)) * exp(-3.0 * r) * (0.15 + 1.5 * arms * (0.5 + grain));
  return color * (1.0 - smoothstep(0.9, 1.5, r));
}

#ifdef RAPIDS_DETAIL
// A banded violet planet, lit from one side with a glowing limb. Premultiplied colour and coverage.
vec4 planet(vec2 p) {
  vec2 g = (p - uPlanet) / PLANET_RADIUS;
  float r = length(g);
  if (r > 1.25) return vec4(0.0);
  float disc = 1.0 - smoothstep(0.97, 1.0, r);
  vec3 normal = vec3(g, sqrt(max(1.0 - r * r, 0.0)));
  float lit = max(dot(normal, normalize(vec3(0.55, 0.6, 0.5))), 0.0);
  float bands = 0.75 + 0.25 * sin(11.0 * g.y + 3.0 * g.x + 2.5 * texture2D(uVeins, g * 0.21 + 0.6).b);
  vec3 body = vec3(0.006, 0.004, 0.02) + vec3(0.2, 0.06, 0.42) * lit * bands + vec3(0.8, 0.2, 0.9) * pow(1.0 - normal.z, 3.0) * lit * 0.7;
  float halo = (1.0 - smoothstep(1.0, 1.25, r)) * (1.0 - disc) * 0.25;
  return vec4(body * disc + vec3(0.5, 0.15, 0.9) * halo, disc);
}

// Thin ribbons of light high in the sky.
vec3 ribbons(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    float y = p.y - (0.62 - 0.2 * k) - (0.12 - 0.2 * k) * p.x - 0.05 * sin(3.0 * p.x + TAU * (0.25 * uDrift + 0.4 * k));
    float strands = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(70.0 * y + 9.0 * p.x + 2.0 * k), 3.0);
    sum += glowPalette(uHue + 0.45 * k + 0.25 * p.x) * exp(-y * y / 0.0025) * strands;
  }
  return sum * 0.22 * uRibbon;
}
#endif

// A roof of leaves on a plane lift units above the water, seen from below. scale: world size of one
// clump pattern (it must divide the period). sparse thins it; river is how much it opens over the water.
// Premultiplied colour and coverage.
vec4 canopy(vec3 dir, float lift, float scale, float sparse, float river) {
  if (dir.y < 0.03) return vec4(0.0);
  float reach = (lift - EYE) / dir.y;
  // The river falls away downstream, and the canopy with it: refine the hit once.
  reach = max(lift - EYE + pathOffset(-dir.z * reach).y, 2.0) / dir.y;
  float s = -dir.z * reach;
  if (s > FOG_END) return vec4(0.0);
  float l = dir.x * reach - pathOffset(s).x;
  float d = uTravel + s;
  float dense = canopyAt(d);
  vec4 clumps = texture2D(uVeins, vec2(d, l) / scale);
  vec4 leaves = texture2D(uVeins, vec2(d, l) / (0.25 * scale) + 0.37);
  float over = 1.0 - smoothstep(0.4 * WIDTH, 1.5 * WIDTH, abs(l));
  float mass = 0.68 * clumps.b + 0.14 * (1.0 - leaves.g) + 0.18 * leaves.b;
  float threshold = mix(0.82, 0.4, dense) + sparse + river * over;
  // The furthest leaves thin out into the mist instead of ending in a line.
  float cover = smoothstep(threshold - 0.04, threshold + 0.04, mass) * (1.0 - smoothstep(0.6 * FOG_END, FOG_END, s));
  if (cover <= 0.0) return vec4(0.0);
  float outside = max(abs(l) - WIDTH, 0.0);
  float flare = surgeFlare(s, outside);
  vec3 tone = glowPalette(zoneHue(d) + 0.2 + 0.35 * clumps.b);
  // Silhouettes lit faintly from the river below, with glowing leaf veins and bright edges around the gaps.
  vec3 color = vec3(0.002, 0.004, 0.005)
    + tone * (0.012 + 0.03 * uEnergy + 0.2 * flare) * exp(-outside / 30.0) * uGain
    + glowPalette(zoneHue(d) + 0.85) * leaves.a * (0.006 + 0.03 * uMids + 0.15 * networkPulse(d, outside) + 0.5 * flare) * uGain
    + tone * cover * (1.0 - cover) * (0.25 + 0.5 * uEnergy + 1.5 * flare) * uGain;
  color = mix(color, horizonMist(dir), fogAmount(reach));
  return vec4(color * cover, cover);
}

void main() {
  vec3 dir = normalize(vRay);
  vec3 mist = horizonMist(dir);
  // Never seen: the water and the banks always cover the view this far below the horizon.
  if (dir.y < -0.25) {
    gl_FragColor = vec4(mist, 1.0);
    return;
  }
  vec2 p = vec2(atan(dir.x, -dir.z), asin(clamp(dir.y, -1.0, 1.0)));

  // Deep space: nebula, stars, the galaxy, the planet and the ribbons.
  vec4 broad = texture2D(uVeins, p * 0.19 + vec2(0.13 + 0.0625 * uDrift, 0.57));
  vec4 fine = texture2D(uVeins, p * 0.55 + vec2(0.71, 0.29 - 0.0625 * uDrift));
  float cloud = smoothstep(0.38, 0.8, 0.65 * broad.b + 0.35 * fine.b);
  vec3 space = vec3(0.0012, 0.001, 0.0045);
  space += mix(vec3(0.42, 0.04, 0.6), vec3(0.04, 0.2, 0.62), fine.b) * cloud * cloud * 0.5 * uSky;
  space += vec3(0.9, 0.12, 0.45) * pow(cloud, 4.0) * fine.b * fine.b * uSky;
  space += (starLayer(p, 60.0, 0.0012) + starLayer(p + 3.7, 110.0, 0.0008)) * (1.0 - 0.6 * cloud);
  space += galaxy(p) * uSky;
#ifdef RAPIDS_DETAIL
  space += ribbons(p);
  vec4 world = planet(p);
  space = space * (1.0 - world.a) + world.rgb * uSky;
#endif
  vec3 color = mix(space, mist, 1.0 - smoothstep(-0.01, 0.12, p.y));

  vec4 roof = canopy(dir, CANOPY_HIGH, 96.0, 0.0, 0.1);
  color = color * (1.0 - roof.a) + roof.rgb;
#ifdef RAPIDS_DETAIL
  vec4 boughs = canopy(dir, CANOPY_LOW, 64.0, 0.1, 0.5);
  color = color * (1.0 - boughs.a) + boughs.rgb;
#endif
  gl_FragColor = vec4(color, 1.0);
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
  color = (color + texture2D(uBloomMap, vUv).rgb * uBloom) * uExposure;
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
  gl_FragColor = vec4(mapped + (grain - 0.5) / 255.0, 1.0);
}
`;

// Shared by the limb and vine stages. A root arch is a thick limb that leaves one bank, rises over the
// river and comes down on the other.
export const ARCHES = /* glsl */ `
const float ARCH_CHANCE = ${glsl(RAPIDS_FLORA.archChance)};
const float ARCH_REACH = ${glsl(RAPIDS_FLORA.archReach)};
const float ARCH_APEX = ${glsl(RAPIDS_FLORA.archApex)};
const float ARCH_APEX_RANGE = ${glsl(RAPIDS_FLORA.archApexRange)};
const float ARCH_THICKNESS = ${glsl(RAPIDS_FLORA.archThickness)};
const float ARCH_THICKNESS_RANGE = ${glsl(RAPIDS_FLORA.archThicknessRange)};
const float ARCH_SINK = ${glsl(RAPIDS_FLORA.archSink)};

// x: 1 when the arch stands this lap, y: apex height, z: thickness, w: how far it snakes along the river.
vec4 archShape(float id, float lap) {
  vec2 seed = vec2(id + 40.0, lap);
  return vec4(
    step(hash21(seed), ARCH_CHANCE),
    ARCH_APEX + ARCH_APEX_RANGE * hash21(seed + 5.3),
    ARCH_THICKNESS + ARCH_THICKNESS_RANGE * hash21(seed + 2.9),
    (hash21(seed + 9.1) - 0.5) * 8.0);
}

// Centerline at t (0 on the left bank, 1 on the right). x: across the river, y: above the calm water,
// z: along the river.
vec3 archPoint(float t, float d, vec4 shape) {
  float left = halfWidth(d, -1.0) + ARCH_REACH;
  float right = halfWidth(d, 1.0) + ARCH_REACH;
  return vec3(mix(-left, right, t), shape.y * pow(max(sin(3.14159 * t), 0.0), 0.7) - ARCH_SINK, shape.w * sin(TAU * t));
}

float archRadius(float t, vec4 shape) {
  return shape.x * shape.z * (0.6 + 0.4 * pow(abs(2.0 * t - 1.0), 1.5));
}
`;
