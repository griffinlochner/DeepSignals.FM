import {
  STORM, STORM_COLOR, STORM_LIGHTNING, STORM_PATH, STORM_ROAD, STORM_SKY, STORM_SURGE, STORM_TERRAIN,
} from "./stormChaserConfig";

function glsl(value: number) {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
}

function vec(values: readonly number[]) {
  return `vec${values.length}(${values.map(glsl).join(", ")})`;
}

const MAX_TURN = STORM_PATH.amplitude[0] * STORM_PATH.frequency[0] ** 2 + STORM_PATH.amplitude[1] * STORM_PATH.frequency[1] ** 2;

// Shared by every stage. s is the distance ahead of the camera; d is the wrapped pattern distance along
// the route (uTravel + s). Positions are relative to the camera, which never leaves the origin.
const COMMON = /* glsl */ `
#define TAU 6.28318530718
#define SLOTS ${STORM_LIGHTNING.slots}
const float EYE = ${glsl(STORM.eyeHeight)};
const float BEHIND = ${glsl(STORM.behind)};
const float SPAN = ${glsl(STORM.depth + STORM.behind)};
const float PERIOD = ${glsl(STORM.period)};
const float FOG_START = ${glsl(STORM.fogStart)};
const float FOG_END = ${glsl(STORM.fogEnd)};
const float SKY_DISTANCE = ${glsl(STORM.skyDistance)};
const vec4 PATH_AMP = ${vec(STORM_PATH.amplitude)};
const vec4 PATH_FREQ = ${vec(STORM_PATH.frequency)};
const float BANK = ${glsl(STORM_PATH.bank)};
const float MAX_TURN = ${glsl(MAX_TURN)};
const float HALF_WIDTH = ${glsl(STORM_ROAD.halfWidth)};
const float DECK = ${glsl(STORM_ROAD.deck)};
const float HUE_LENGTH = ${glsl(STORM_COLOR.hueLength)};
const float SHOULDER = ${glsl(STORM_TERRAIN.shoulder)};
const float MOUNTAIN = ${glsl(STORM_TERRAIN.mountainHeight)};
const float BRIDGE_CYCLE = ${glsl(STORM_TERRAIN.bridgeCycle)};
const float BRIDGE_START = ${glsl(STORM_TERRAIN.bridgeStart)};
const float BRIDGE_END = ${glsl(STORM_TERRAIN.bridgeEnd)};
const float BRIDGE_RAMP = ${glsl(STORM_TERRAIN.bridgeRamp)};
const float VALLEY = ${glsl(STORM_TERRAIN.valleyDepth)};
const float WAVE_WIDTH = ${glsl(STORM_SURGE.waveWidth)};

// Wrapped pattern distance of the camera, the route phases at the camera, and the scene clocks (cycles,
// wrapped in stormChaserRuntime).
uniform float uTravel;
uniform vec4 uPathPhase;
uniform float uHue;
uniform float uFlow;
uniform float uBeat;
uniform float uGain;
uniform float uEnergy;
uniform float uPulse;
// Horizon haze, and the storm's light on it: steady underglow plus the current flashes.
uniform vec3 uMist;
uniform vec3 uStormGlow;
uniform vec2 uSurgeFront;
uniform vec2 uSurgeGain;

// Centerline s units ahead, relative to the point of the centerline under the camera.
vec3 pathOffset(float s) {
  vec4 wave = PATH_AMP * (sin(uPathPhase + PATH_FREQ * s) - sin(uPathPhase));
  return vec3(wave.x + wave.y, wave.z + wave.w, -s);
}

// Sideways and upward slope of the centerline.
vec2 pathSlope(float s) {
  vec4 wave = PATH_AMP * PATH_FREQ * cos(uPathPhase + PATH_FREQ * s);
  return vec2(wave.x + wave.y, wave.z + wave.w);
}

// Bank of the road surface (radians, positive in a right-hand turn).
float pathBank(float s) {
  vec4 wave = PATH_AMP * PATH_FREQ * PATH_FREQ * sin(uPathPhase + PATH_FREQ * s);
  return -BANK * (wave.x + wave.y) / MAX_TURN;
}

// Blacklight loop in linear light: electric purple, cyan, lime, neon orange, hot pink, magenta.
vec3 stormPalette(float t) {
  const vec3 c0 = vec3(0.50, 0.06, 1.00);
  const vec3 c1 = vec3(0.02, 0.80, 1.00);
  const vec3 c2 = vec3(0.35, 1.00, 0.12);
  const vec3 c3 = vec3(1.00, 0.45, 0.03);
  const vec3 c4 = vec3(1.00, 0.06, 0.50);
  const vec3 c5 = vec3(0.85, 0.05, 1.00);
  float x = fract(t) * 6.0;
  float i = floor(x);
  float f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  vec3 a = i < 0.5 ? c0 : i < 1.5 ? c1 : i < 2.5 ? c2 : i < 3.5 ? c3 : i < 4.5 ? c4 : c5;
  vec3 b = i < 0.5 ? c1 : i < 1.5 ? c2 : i < 2.5 ? c3 : i < 3.5 ? c4 : i < 4.5 ? c5 : c0;
  return mix(a, b, f);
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

// 1 where the ground falls away and the road becomes a bridge.
float bridgeWindow(float d) {
  float x = mod(d, BRIDGE_CYCLE);
  return smoothstep(BRIDGE_START, BRIDGE_START + BRIDGE_RAMP, x) * (1.0 - smoothstep(BRIDGE_END - BRIDGE_RAMP, BRIDGE_END, x));
}

// Ground height relative to the road surface, l units to one side of the centerline.
float terrainHeight(float d, float l, float side) {
  float y = l + side * 517.0;
  float n1 = vnoise(vec2(d / 96.0, y / 96.0), PERIOD / 96.0);
  float n2 = vnoise(vec2(d / 32.0, y / 32.0 + 7.0), PERIOD / 32.0);
  float range = vnoise(vec2(d / 240.0, side * 3.0 + 0.5), PERIOD / 240.0);
  float ridge = 1.0 - abs(2.0 * n1 - 1.0);
  float mountains = smoothstep(18.0, 150.0, l) * (0.72 * ridge + 0.28 * n2) * MOUNTAIN * (0.5 + 0.5 * range);
  float rolling = smoothstep(9.5, 30.0, l) * (n2 - 0.42) * 5.0;
  float valley = bridgeWindow(d) * VALLEY * (1.0 - smoothstep(60.0, 170.0, l));
  return SHOULDER + rolling + mountains - valley;
}

// Colour everything dissolves into with distance. The sky shows the same colour at the horizon.
vec3 horizonMist(vec3 dir) {
  float x = dir.x / max(length(dir.xz), 1e-4);
  return uMist + uStormGlow * (0.25 + 0.75 * exp(-2.6 * x * x) * step(dir.z, 0.0));
}

float fogAmount(float dist) {
  return smoothstep(FOG_START, FOG_END, dist);
}

// Light of the SURGE wavefronts passing s units ahead.
float surgeFlare(float s) {
  vec2 x = (vec2(s) - uSurgeFront) / WAVE_WIDTH;
  return dot(uSurgeGain, exp(-x * x));
}

vec3 skyPoint(vec2 angles, float reach) {
  float ce = cos(angles.y);
  return reach * vec3(sin(angles.x) * ce, sin(angles.y), -cos(angles.x) * ce);
}
`;

const OBJECT_VERTEX = /* glsl */ `
// Recycled roadside objects: base is the object's place in the span. Returns s; d is the pattern distance.
float objectAhead(float base, out float d) {
  float s = mod(base - mod(uTravel, SPAN), SPAN) - BEHIND;
  d = uTravel + s;
  return s;
}
`;

// position.x: -1 to 1 across the deck. position.y: 0 on the surface, 1 at the bottom of the side fascia.
// position.z: 0 to 1 along the span.
export const ROAD_VERTEX = /* glsl */ `
${COMMON}
varying float vX;
varying float vD;
varying float vS;
varying float vSkirt;
varying vec3 vPos;
void main() {
  float s = -BEHIND + SPAN * pow(position.z, 1.4);
  vec3 p = pathOffset(s);
  vec3 side = normalize(vec3(1.0, 0.0, pathSlope(s).x));
  float lateral = position.x * HALF_WIDTH;
  p += side * lateral;
  p.y -= EYE + lateral * pathBank(s) + position.y * DECK;
  vX = lateral;
  vD = uTravel + s;
  vS = s;
  vSkirt = position.y;
  vPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const ROAD_FRAGMENT = /* glsl */ `
${COMMON}
const float LANE = ${glsl(STORM_ROAD.laneOffset)};
const float DASH_PERIOD = ${glsl(STORM_ROAD.dashPeriod)};
const float DASH_LENGTH = ${glsl(STORM_ROAD.dashLength)};
const float LINE_HALF = ${glsl(STORM_ROAD.lineHalfWidth)};
const float EDGE = ${glsl(STORM_ROAD.edgeOffset)};
const float STRIP = ${glsl(STORM_ROAD.stripCenter)};
const float STRIP_HALF = ${glsl(STORM_ROAD.stripHalfWidth)};
varying float vX;
varying float vD;
varying float vS;
varying float vSkirt;
varying vec3 vPos;

// Share of the pixel footprint (fw wide) covered by a line, so thin lines dim instead of shimmering.
float lineCoverage(float x, float center, float halfWidth, float fw) {
  return max(min(x + 0.5 * fw, center + halfWidth) - max(x - 0.5 * fw, center - halfWidth), 0.0) / fw;
}

float dashCoverage(float d, float fw) {
  float x = mod(d, DASH_PERIOD);
  float box = lineCoverage(x, 0.5 * DASH_PERIOD, 0.5 * DASH_LENGTH, fw);
  return mix(box, DASH_LENGTH / DASH_PERIOD, smoothstep(0.25 * DASH_PERIOD, DASH_PERIOD, fw));
}

// The glow around a dash fades out past its ends instead of stopping square with it.
float dashGlow(float d, float fw) {
  float x = abs(mod(d, DASH_PERIOD) - 0.5 * DASH_PERIOD);
  float soft = 1.0 - smoothstep(0.5 * DASH_LENGTH - 0.3, 0.5 * DASH_LENGTH + 1.1, x);
  return mix(soft, DASH_LENGTH / DASH_PERIOD, smoothstep(0.25 * DASH_PERIOD, DASH_PERIOD, fw));
}

void main() {
  float dist = length(vPos);
  vec3 dir = vPos / dist;
  float flare = surgeFlare(vS);
  float hue = uHue + vD / HUE_LENGTH;
  vec3 stripColor = stormPalette(hue + 0.6);
  vec3 color;
  // The derivative normal always faces the viewer, so its height tells the top of the deck from the underside.
  bool under = cross(dFdx(vPos), dFdy(vPos)).y < 0.0;
  if (vSkirt > 0.001 || under) {
    float lip = exp(-4.0 * vSkirt) * (under ? 0.15 : 1.0);
    color = vec3(0.004, 0.003, 0.01) + stripColor * lip * (0.5 + uPulse + 2.0 * flare) * uGain;
  } else {
    float fwX = max(fwidth(vX), 1e-4);
    float fwD = max(fwidth(vD), 1e-3);
    float ax = abs(vX);
    float grit = hash21(floor(vec2(vX, vD) * 14.0));
    color = vec3(0.003, 0.003, 0.007) * (0.9 + 0.2 * grit * (1.0 - smoothstep(0.03, 0.12, fwD)));

    // Dashed lane lines: iridescent, with a soft halo that survives the distance.
    float dash = dashCoverage(vD, fwD);
    float laneLine = lineCoverage(ax, LANE, LINE_HALF, fwX);
    float laneDistance = (ax - LANE) / (LINE_HALF * 5.0);
    float laneHalo = exp(-laneDistance * laneDistance) * 0.1;
    vec3 laneColor = stormPalette(hue + 0.12 + 0.04 * sign(vX));
    color += mix(laneColor, vec3(1.0), 0.18) * (2.6 * dash * laneLine + dashGlow(vD, fwD) * laneHalo) * (1.0 + 0.8 * uPulse) * uGain;

    // Solid edge lines and the wide neon strips outside them, with a runway chase on the beat.
    vec3 edgeColor = stormPalette(hue + 0.33);
    color += mix(edgeColor, vec3(1.0), 0.25) * lineCoverage(ax, EDGE, LINE_HALF, fwX) * 1.5 * uGain;
    float chase = 0.55 + 0.45 * sin(TAU * (vD / 48.0 - uBeat * 0.25));
    float strip = lineCoverage(ax, STRIP, STRIP_HALF, fwX);
    float stripLevel = (1.5 + 1.2 * uEnergy + 2.2 * uPulse * chase + 3.5 * flare) * uGain;
    color += stripColor * strip * stripLevel;
    // Strip light spilling across the asphalt.
    color += stripColor * exp(-0.8 * max(STRIP - STRIP_HALF - ax, 0.0)) * 0.05 * stripLevel;

    // Long, thin luminous streaks drawn out along the direction of travel.
    float streakNoise = vnoise(vec2(vD / 60.0, vX * 2.6 + 40.0), PERIOD / 60.0);
    float streak = pow(streakNoise, 5.0) * (1.0 - smoothstep(EDGE - 2.5, EDGE, ax));
    vec3 streakColor = stormPalette(hue + 0.2 + 0.5 * streakNoise + 0.03 * vX);
    color += streakColor * streak * (0.02 + 0.1 * uEnergy + 0.1 * uPulse + 0.5 * flare) * uGain;

    // The storm reflected in the road at grazing angles, broken into ripples.
    float ripple = 0.55 + 0.45 * vnoise(vec2(vD / 16.0, vX * 0.8 + 9.0), PERIOD / 16.0);
    color += uStormGlow * smoothstep(15.0, 240.0, vS) * ripple * exp(-ax * ax / 36.0) * 0.8;
    color += stripColor * flare * 0.12 * uGain;
  }
  gl_FragColor = vec4(mix(color, horizonMist(dir), fogAmount(dist)), 1.0);
}
`;

// position.x: 0 to 1 from the road outward. position.y: side (-1 or 1). position.z: row index.
export const TERRAIN_VERTEX = /* glsl */ `
${COMMON}
const float ROW_SPACING = ${glsl(STORM_TERRAIN.rowSpacing)};
const float TERRAIN_INNER = ${glsl(STORM_TERRAIN.inner)};
const float TERRAIN_OUTER = ${glsl(STORM_TERRAIN.outer)};
const float COLUMN_CURVE = ${glsl(STORM_TERRAIN.columnCurve)};
varying vec3 vPos;
varying float vH;
varying float vD;
void main() {
  // Rows stay on fixed places along the route, so the height they sample never changes under them.
  float s = position.z * ROW_SPACING - BEHIND - mod(uTravel, ROW_SPACING);
  float d = uTravel + s;
  float l = mix(TERRAIN_INNER, TERRAIN_OUTER, pow(position.x, COLUMN_CURVE));
  float h = terrainHeight(d, l, position.y);
  vec3 center = pathOffset(s);
  vec3 p = vec3(center.x + position.y * l, center.y - EYE + h, -s);
  vPos = p;
  vH = h;
  vD = d;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const TERRAIN_FRAGMENT = /* glsl */ `
${COMMON}
const float CONTOUR = ${glsl(STORM_TERRAIN.contourInterval)};
varying vec3 vPos;
varying float vH;
varying float vD;
void main() {
  float dist = length(vPos);
  vec3 dir = vPos / dist;
  vec3 normal = normalize(cross(dFdx(vPos), dFdy(vPos)));
  // Faceted dark rock, with the storm's light on the faces turned toward it.
  vec3 color = vec3(0.005, 0.004, 0.012) + vec3(0.014, 0.009, 0.034) * max(normal.y, 0.0);
  color += uStormGlow * max(dot(normal, normalize(vec3(0.0, 0.35, -1.0))), 0.0) * 0.45;

  // Neon contour lines about two pixels wide, with light flowing along them.
  float c = vH / CONTOUR;
  float fw = max(fwidth(c), 1e-4);
  float nearest = abs(fract(c - 0.5) - 0.5);
  float contour = (1.0 - smoothstep(0.6 * fw, 1.7 * fw, nearest)) * (1.0 - smoothstep(0.2, 0.5, fw));
  contour *= smoothstep(1.5, 5.0, abs(vH - SHOULDER));
  float flowing = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(TAU * (vD / 120.0 + vH / 40.0 - uFlow * 0.5)), 3.0);
  vec3 lineColor = stormPalette(uHue + 0.5 + 0.012 * vH + vD / HUE_LENGTH);
  color += lineColor * contour * flowing * (0.45 + 1.2 * uEnergy + 0.8 * uPulse + 2.5 * surgeFlare(-vPos.z)) * uGain;

  // Mist gathers on low ground, so the valleys under the bridges fill with haze.
  float low = 0.6 * (1.0 - smoothstep(-13.0, -2.0, vH)) * smoothstep(8.0, 60.0, dist);
  gl_FragColor = vec4(mix(color, horizonMist(dir) * (1.0 + 0.5 * low), max(fogAmount(dist), low)), 1.0);
}
`;

// Unit cubes. aInstance.x: place in the span, y: side, z: 0 guidepost, 1 bridge pylon.
export const BOX_VERTEX = /* glsl */ `
${COMMON}
${OBJECT_VERTEX}
const float POST_OFFSET = ${glsl(STORM_ROAD.postOffset)};
const float POST_HEIGHT = ${glsl(STORM_ROAD.postHeight)};
const float POST_WIDTH = ${glsl(STORM_ROAD.postWidth)};
const float PYLON_OFFSET = ${glsl(STORM_ROAD.pylonOffset)};
const float PYLON_WIDTH = ${glsl(STORM_ROAD.pylonWidth)};
const float PYLON_LENGTH = ${glsl(STORM_ROAD.pylonLength)};
attribute vec3 aInstance;
// World units covered by one pixel at unit distance.
uniform float uPixel;
varying vec3 vPos;
varying vec3 vLocal;
varying vec3 vFace;
varying float vKind;
varying float vD;
varying float vS;
void main() {
  float d;
  float s = objectAhead(aInstance.x, d);
  vec3 center = pathOffset(s);
  float turn = pathSlope(s).x;
  vec3 side = normalize(vec3(1.0, 0.0, turn));
  vec3 forward = normalize(vec3(turn, 0.0, -1.0));
  vec3 p;
  if (aInstance.z < 0.5) {
    // Guideposts never get thinner than about a pixel, so the far ones do not flicker.
    float width = max(POST_WIDTH, 1.3 * uPixel * max(s, 0.0));
    float lateral = aInstance.y * POST_OFFSET;
    p = center + side * (lateral + position.x * width) + forward * (position.z * width);
    p.y += (position.y + 0.5) * POST_HEIGHT - EYE - lateral * pathBank(s) - 0.3;
  } else {
    // Pylons reach from the deck to the valley floor and shrink away where there is no bridge.
    float depth = bridgeWindow(d) * VALLEY;
    float present = smoothstep(0.5, 2.5, depth);
    float lateral = aInstance.y * PYLON_OFFSET;
    p = center + side * (lateral + position.x * PYLON_WIDTH * present) + forward * (position.z * PYLON_LENGTH * present);
    p.y += (position.y - 0.5) * (depth + 1.2) * present - EYE - 0.5 * DECK;
  }
  vPos = p;
  vLocal = position;
  vFace = normal;
  vKind = aInstance.z;
  vD = d;
  vS = s;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const BOX_FRAGMENT = /* glsl */ `
${COMMON}
varying vec3 vPos;
varying vec3 vLocal;
varying vec3 vFace;
varying float vKind;
varying float vD;
varying float vS;
void main() {
  float dist = length(vPos);
  float flare = surgeFlare(vS);
  vec3 tone = stormPalette(uHue + vD / HUE_LENGTH + 0.6);
  vec3 color;
  if (vKind < 0.5) {
    float chase = pow(0.5 + 0.5 * sin(TAU * (vD / 96.0 - uBeat * 0.25)), 3.0);
    color = mix(tone, vec3(1.0), 0.15 + 0.45 * smoothstep(0.2, 0.5, vLocal.y))
      * (1.2 + 2.0 * chase * (0.3 + uEnergy) + 2.0 * uPulse + 3.5 * flare) * uGain;
  } else {
    float across = abs(vFace.x) > 0.5 ? vLocal.z : vLocal.x;
    float stripe = 1.0 - smoothstep(0.07, 0.13, abs(across));
    color = vec3(0.005, 0.004, 0.013)
      + tone * stripe * (0.2 + 1.4 * smoothstep(-0.5, 0.5, vLocal.y)) * (0.8 + uEnergy + 2.5 * flare) * uGain;
  }
  gl_FragColor = vec4(mix(color, horizonMist(vPos / dist), fogAmount(dist)), 1.0);
}
`;

// Faceted crystals in clusters. aPlace.x: place in the span, y: cluster id, z: offset from the cluster's
// lateral position, w: size. aShape.xy: lean, z: yaw, w: palette offset.
export const CRYSTAL_VERTEX = /* glsl */ `
${COMMON}
${OBJECT_VERTEX}
const float LAPS = ${glsl(STORM.period / (STORM.depth + STORM.behind))};
const float CRYSTAL_NEAR = ${glsl(STORM_TERRAIN.crystalNear)};
const float CRYSTAL_RANGE = ${glsl(STORM_TERRAIN.crystalRange)};
attribute vec4 aPlace;
attribute vec4 aShape;
varying vec3 vPos;
varying vec3 vNormal;
varying float vHeight;
varying float vHue;
varying float vS;
void main() {
  float d;
  float s = objectAhead(aPlace.x, d);
  // Each trip around the span is a new lap, and each lap moves the cluster somewhere else.
  float lap = mod(floor((d + BEHIND - aPlace.x) / SPAN + 0.5), LAPS);
  vec2 seed = vec2(aPlace.y, lap);
  float sideSign = hash21(seed) < 0.5 ? -1.0 : 1.0;
  float reach = hash21(seed + 17.7);
  float l = CRYSTAL_NEAR + pow(reach, 1.7) * CRYSTAL_RANGE + aPlace.z;
  float size = aPlace.w * mix(1.0, 2.6, smoothstep(14.0, 80.0, l));
  float yaw = aShape.z + TAU * hash21(seed + 3.1);
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 q = position * vec3(0.42 * size, size, 0.42 * size);
  q.xz = vec2(cy * q.x + sy * q.z, cy * q.z - sy * q.x);
  q.xz += aShape.xy * q.y;
  vec3 center = pathOffset(s);
  float ground = terrainHeight(mod(d, PERIOD), l, sideSign);
  vec3 p = vec3(center.x + sideSign * l, center.y - EYE + ground - 0.25 * size, -s) + q;
  vPos = p;
  vNormal = vec3(cy * normal.x + sy * normal.z, normal.y, cy * normal.z - sy * normal.x);
  vHeight = position.y;
  vHue = aShape.w + 0.37 * lap;
  vS = s;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const CRYSTAL_FRAGMENT = /* glsl */ `
${COMMON}
varying vec3 vPos;
varying vec3 vNormal;
varying float vHeight;
varying float vHue;
varying float vS;
void main() {
  float dist = length(vPos);
  vec3 dir = vPos / dist;
  vec3 normal = normalize(vNormal);
  // Each facet takes its own place on the palette, and edge-on facets catch a second colour.
  float fresnel = pow(max(1.0 - abs(dot(normal, dir)), 0.0), 2.0);
  float hue = uHue + vHue + 0.6 * dot(normal, vec3(0.31, 0.17, 0.23)) + 0.22 * vHeight;
  vec3 color = stormPalette(hue) * (0.08 + 0.55 * vHeight * vHeight) + stormPalette(hue + 0.33) * fresnel * 0.9;
  color *= (0.22 + 0.45 * uEnergy + 0.4 * uPulse + 2.0 * surgeFlare(vS)) * uGain;
  color += vec3(0.005, 0.004, 0.014) + uStormGlow * max(dot(normal, normalize(vec3(0.0, 0.3, -1.0))), 0.0) * 0.6;
  gl_FragColor = vec4(mix(color, horizonMist(dir), fogAmount(dist)), 1.0);
}
`;

// Hexagonal rings standing across the road. aGate.x: place in the span, y: 0 outer ring, 1 inner ring.
export const GATE_VERTEX = /* glsl */ `
${COMMON}
${OBJECT_VERTEX}
const float GATE_RADIUS = ${glsl(STORM_ROAD.gateRadius)};
const float GATE_LIFT = ${glsl(STORM_ROAD.gateLift)};
attribute vec2 aGate;
varying vec3 vPos;
varying vec2 vUv;
varying float vRing;
varying float vD;
varying float vS;
void main() {
  float d;
  float s = objectAhead(aGate.x, d);
  // The inner ring is turned half a side, so the pair reads as a twelve-pointed frame.
  float angle = aGate.y * TAU / 12.0;
  float ca = cos(angle);
  float sa = sin(angle);
  float radius = GATE_RADIUS * (1.0 - 0.17 * aGate.y);
  vec3 local = vec3(ca * position.x - sa * position.y, sa * position.x + ca * position.y, position.z) * radius;
  vec3 center = pathOffset(s);
  float turn = pathSlope(s).x;
  vec3 p = center + normalize(vec3(1.0, 0.0, turn)) * local.x + normalize(vec3(turn, 0.0, -1.0)) * local.z;
  p.y += local.y + GATE_LIFT - EYE;
  vPos = p;
  vUv = uv;
  vRing = aGate.y;
  vD = d;
  vS = s;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const GATE_FRAGMENT = /* glsl */ `
${COMMON}
varying vec3 vPos;
varying vec2 vUv;
varying float vRing;
varying float vD;
varying float vS;
void main() {
  float dist = length(vPos);
  // Packets of light run around each ring on the beat, in opposite directions.
  float turnDirection = 1.0 - 2.0 * vRing;
  float chase = pow(0.5 + 0.5 * sin(TAU * (3.0 * vUv.x - turnDirection * uBeat * 0.5)), 4.0);
  vec3 tone = stormPalette(uHue + vD / HUE_LENGTH + 0.78 + 0.3 * vRing);
  vec3 color = mix(tone, vec3(1.0), 0.3 * chase)
    * (0.9 + 1.6 * chase * (0.35 + uEnergy) + 1.8 * uPulse + 4.0 * surgeFlare(vS)) * uGain;
  gl_FragColor = vec4(mix(color, horizonMist(vPos / dist), fogAmount(dist)), 1.0);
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

// The output is premultiplied: alpha is how much the clouds and the horizon haze hide what was drawn
// behind them (the cosmic ribbons).
export const SKY_FRAGMENT = /* glsl */ `
${COMMON}
const float STORM_HALF_WIDTH = ${glsl(STORM_SKY.halfWidth)};
const float STORM_TOP = ${glsl(STORM_SKY.top)};
const float STORM_BASE = ${glsl(STORM_SKY.base)};
const vec2 VORTEX = ${vec(STORM_SKY.vortex)};
const vec2 VORTEX_RADII = ${vec(STORM_SKY.vortexRadii)};
const float GALAXY_RADIUS = ${glsl(STORM_SKY.galaxyRadius)};
const float PLANET_RADIUS = ${glsl(STORM_SKY.planetRadius)};
// Gradients in the noise texture are stored divided by this.
const float GRADIENT_RANGE = ${glsl(STORM_SKY.noiseGradientRange)};
// r: billow height, gb: its gradient, a: soft fractal noise. Tileable, without mipmaps.
uniform sampler2D uNoise;
uniform float uDrift;
uniform float uSpin;
// xy: direction, z: 1 / radius^2, w: brightness.
uniform vec4 uFlash[SLOTS];
uniform vec3 uFlashColor[SLOTS];
uniform float uInner;
uniform float uVortex;
// Radians covered by one pixel.
uniform float uPixelAngle;
uniform vec2 uGalaxy;
uniform vec2 uPlanet;
varying vec3 vRay;

vec3 billow(vec2 uv) {
  vec4 texel = texture2D(uNoise, uv);
  return vec3(texel.r, (texel.gb * 2.0 - 1.0) * GRADIENT_RANGE);
}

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
  float arms = pow(0.5 + 0.5 * cos(2.0 * atan(g.y, g.x) - 7.5 * log(r + 0.1) + TAU * uSpin * 0.25), 2.0);
  float grain = texture2D(uNoise, g * 3.0 + 0.4).a;
  vec3 color = vec3(1.0, 0.86, 0.72) * exp(-45.0 * r * r) * 1.8
    + mix(vec3(0.75, 0.45, 1.0), vec3(0.3, 0.7, 1.0), smoothstep(0.1, 0.9, r)) * exp(-3.0 * r) * (0.15 + 1.5 * arms * (0.5 + grain));
  return color * (1.0 - smoothstep(0.9, 1.5, r));
}

#ifdef STORM_DETAIL
// Ringed planet, lit from the storm's side. Premultiplied colour and coverage.
vec4 planet(vec2 p) {
  vec2 g = (p - uPlanet) / PLANET_RADIUS;
  float r = length(g);
  if (r > 2.6) return vec4(0.0);
  float ringY = 0.9 * g.y + 0.435 * g.x;
  float rr = length(vec2(0.9 * g.x - 0.435 * g.y, ringY / 0.26));
  float ring = smoothstep(1.42, 1.55, rr) * (1.0 - smoothstep(2.2, 2.4, rr)) * (0.55 + 0.45 * sin(26.0 * rr));
  float disc = 1.0 - smoothstep(0.96, 1.0, r);
  vec3 normal = vec3(g, sqrt(max(1.0 - r * r, 0.0)));
  float lit = max(dot(normal, normalize(vec3(0.6, -0.5, 0.45))), 0.0);
  vec3 body = vec3(0.01, 0.007, 0.026)
    + vec3(0.3, 0.11, 0.48) * lit * (0.75 + 0.25 * sin(9.0 * g.y + 2.0 * g.x))
    + vec3(0.9, 0.2, 0.7) * pow(1.0 - normal.z, 3.0) * lit * 0.6;
  // The near half of the ring crosses in front of the planet; the far half passes behind it.
  float inFront = step(ringY, 0.0);
  float ringAlpha = 0.8 * ring * mix(1.0 - disc, 1.0, inFront);
  vec3 ringColor = 0.5 * mix(vec3(0.6, 0.3, 0.9), vec3(0.3, 0.7, 0.9), smoothstep(1.5, 2.3, rr));
  return vec4(body * disc * (1.0 - 0.8 * ring * inFront) + ringColor * ringAlpha, max(disc, 0.6 * ringAlpha));
}
#endif

void main() {
  vec3 dir = normalize(vRay);
  vec3 mist = horizonMist(dir);
  // Never seen: the road and the ground always cover the view this far below the horizon.
  if (dir.y < -0.2) {
    gl_FragColor = vec4(mist, 1.0);
    return;
  }
  vec2 p = vec2(atan(dir.x, -dir.z), asin(clamp(dir.y, -1.0, 1.0)));

  // Deep space: nebula, stars, the galaxy and the planet.
  vec4 nebula = texture2D(uNoise, p * 0.31 + vec2(0.13, 0.57));
  vec3 space = vec3(0.0015, 0.001, 0.004)
    + mix(vec3(0.16, 0.04, 0.3), vec3(0.02, 0.16, 0.26), nebula.r) * pow(nebula.a, 4.0) * 0.55;
  space += starLayer(p, 60.0, 0.0012) + starLayer(p + 3.7, 110.0, 0.0008);
  space += galaxy(p);
  float alpha = 0.0;
#ifdef STORM_DETAIL
  vec4 world = planet(p);
  space = space * (1.0 - world.a) + world.rgb;
  alpha = world.a;
#endif

  // Light inside the clouds from the current strikes.
  vec3 flash = vec3(0.0);
  for (int i = 0; i < SLOTS; i++) {
    vec2 offset = p - uFlash[i].xy;
    flash += uFlashColor[i] * (uFlash[i].w * exp(-dot(offset, offset) * uFlash[i].z));
  }

  // The storm is a height field of billows: its outline comes from thresholding the heights against an
  // anvil profile, and its relief from lighting their slopes.
  float span = p.x / STORM_HALF_WIDTH;
  float top = STORM_TOP * exp(-1.6 * span * span) + 0.05;
  vec3 b1 = billow(p * vec2(0.42, 0.5) + vec2(uDrift * 0.25, 0.0) + 0.17);
  vec3 b2 = billow(p * vec2(1.25, 1.5) + vec2(-uDrift * 0.5, uDrift * 0.125) + 0.04 * b1.x);
  float height = 0.62 * b1.x + 0.38 * b2.x;
  vec2 slope = 0.62 * b1.yz * vec2(0.42, 0.5) + 0.38 * b2.yz * vec2(1.25, 1.5);
#ifdef STORM_DETAIL
  vec3 b3 = billow(p * vec2(3.4, 3.9) + vec2(uDrift * 0.75, -uDrift * 0.25) + 0.61);
  height = 0.86 * height + 0.14 * b3.x;
  slope = 0.86 * slope + 0.14 * b3.yz * vec2(3.4, 3.9);
#endif

  // Supercell: the billows are wound into spiral bands around a glowing eye in the cloud base.
  vec2 v = (p - VORTEX) / VORTEX_RADII;
  float vr = length(v);
  float vortex = 1.0 - smoothstep(0.35, 1.3, vr);
  float eye = exp(-2.4 * vr * vr);
  float wind = log(vr + 0.07);
  float bands = billow(vec2(3.0 * atan(v.y, v.x) / TAU + 0.6 * wind + uSpin, 0.45 * wind - 0.5 * uSpin)).x;
  height = mix(height, bands, 0.8 * vortex);
  slope *= 1.0 - 0.7 * vortex;

  float lump = 2.0 * height - 1.0;
  float sides = 1.0 - smoothstep(1.25, 1.6, abs(span));
  float cover = smoothstep(-0.12, 0.2, (top - p.y) / 0.14 + 1.2 * lump)
    * smoothstep(-0.3, 0.5, (p.y - STORM_BASE) / 0.05 + 0.9 * lump + 0.6) * sides;

  float topLight = clamp(0.5 - 0.09 * slope.y, 0.0, 1.0);
  vec3 cloud = mix(vec3(0.004, 0.003, 0.012), vec3(0.022, 0.012, 0.06), height);
  // Cool light from the sky on the upper faces, the storm's own glow on the undersides.
  cloud += vec3(0.022, 0.04, 0.12) * topLight * topLight * smoothstep(0.05, 0.4, p.y);
  cloud += 1.5 * uStormGlow * (1.0 - topLight) * (1.0 - 0.75 * smoothstep(0.0, 0.3, p.y));
  // Colour moving through the interior, strongest where the cloud is thin.
  float veins = texture2D(uNoise, p * vec2(0.8, 0.9) + vec2(-uDrift * 0.375, uDrift * 0.25) + 0.29).a;
  vec3 innerColor = stormPalette(uHue + 0.45 + 0.7 * veins + 0.25 * p.x);
  cloud += innerColor * pow(veins, 3.0) * (1.3 - height) * uInner;
  cloud += flash * (0.2 + 1.3 * (1.0 - height) * (1.0 - height) + 0.5 * topLight);
  vec3 warm = mix(vec3(1.0, 0.16, 0.5), vec3(1.0, 0.5, 0.1), eye);
  cloud += warm * uVortex * vortex * (eye * (0.25 + 1.1 * bands * bands) + 1.4 * pow(eye, 5.0));
  // Bright lining where the edge thins out.
  cloud += (vec3(0.02, 0.07, 0.14) + 0.2 * uInner * innerColor + 0.8 * flash) * cover * (1.0 - cover) * 4.0;

  vec3 color = space;
#ifdef STORM_DETAIL
  // A taller, darker deck behind the main mass gives the storm depth.
  float rear = billow(p * vec2(0.6, 0.7) + vec2(-uDrift * 0.125, 0.0) + 0.53).x;
  float rearCover = smoothstep(-0.15, 0.35, (1.12 * top + 0.04 - p.y) / 0.16 + 2.6 * (rear - 0.5))
    * smoothstep(-0.02, 0.06, p.y) * (1.0 - smoothstep(1.3, 1.7, abs(span)));
  vec3 rearColor = vec3(0.005, 0.004, 0.018) + vec3(0.025, 0.016, 0.075) * rear
    + (0.3 * flash + 0.12 * uInner * innerColor) * (1.2 - rear);
  color = mix(color, rearColor, rearCover);
  alpha = 1.0 - (1.0 - alpha) * (1.0 - rearCover);
#endif
  color = mix(color, cloud, cover);
  alpha = 1.0 - (1.0 - alpha) * (1.0 - cover);

  // Rain shafts between the cloud base and the ground, lit by the storm.
  float shafts = texture2D(uNoise, vec2(2.2 * p.x + uDrift * 0.25, 0.37)).a;
  float rain = smoothstep(0.45, 0.8, shafts) * (1.0 - smoothstep(0.0, 0.2, p.y)) * (1.0 - smoothstep(0.7, 1.1, abs(span)));
  color += (0.6 * uStormGlow + 0.5 * flash) * rain * 0.5;
  // Embers of light along the horizon under the vortex.
  color += warm * uVortex * 0.25 * exp(-p.y * p.y / 0.0036) * exp(-2.0 * span * span);

  float haze = 1.0 - smoothstep(-0.01, 0.1, p.y);
  gl_FragColor = vec4(mix(color, mist, haze), 1.0 - (1.0 - alpha) * (1.0 - haze));
}
`;

// Strips in the sky. position.x: 0 to 1 along the ribbon, position.y: -1 to 1 across it.
// aRibbon: azimuth, elevation, azimuth span, wave amplitude. aLook: hue, half width, phase, tilt.
export const RIBBON_VERTEX = /* glsl */ `
${COMMON}
attribute vec4 aRibbon;
attribute vec4 aLook;
uniform float uRibbonClock;
uniform float uRibbonEnergy;
varying vec2 vUv;
varying float vHue;
varying float vPhase;
void main() {
  float u = position.x;
  float phase = aLook.z;
  float wave = 0.6 * sin(TAU * (u + uRibbonClock + phase)) + 0.4 * sin(TAU * (2.0 * u - 2.0 * uRibbonClock + 1.7 * phase));
  // The ribbon turns edge-on and back as it twists.
  float twist = sin(TAU * (1.5 * u + uRibbonClock + 2.3 * phase));
  float width = aLook.y * (0.25 + 0.75 * abs(twist)) * sin(3.14159 * u) * (1.0 + 0.5 * uRibbonEnergy);
  vec2 angles = vec2(
    aRibbon.x + aRibbon.z * (u - 0.5) + 0.35 * position.y * width * twist,
    aRibbon.y + aLook.w * aRibbon.z * (u - 0.5) + aRibbon.w * (1.0 + 0.8 * uRibbonEnergy) * wave + position.y * width);
  vUv = position.xy;
  vHue = aLook.x;
  vPhase = TAU * phase;
  gl_Position = projectionMatrix * viewMatrix * vec4(skyPoint(angles, SKY_DISTANCE * 1.05), 1.0);
}
`;

export const RIBBON_FRAGMENT = /* glsl */ `
${COMMON}
uniform float uRibbonClock;
uniform float uRibbonGain;
varying vec2 vUv;
varying float vHue;
varying float vPhase;
void main() {
  float across = 1.0 - vUv.y * vUv.y;
  // Fine filaments over a faint veil, like strands of silk.
  float strands = pow(0.5 + 0.5 * cos(15.7 * vUv.y + 31.0 * vUv.x + vPhase), 8.0);
  float packets = 0.6 + 0.4 * sin(TAU * (3.0 * vUv.x - 2.0 * uRibbonClock) + vPhase);
  float ends = pow(max(sin(3.14159 * vUv.x), 0.0), 0.8);
  vec3 tone = mix(stormPalette(vHue + uHue + 0.55 * vUv.x), stormPalette(vHue + uHue + 0.55 * vUv.x + 0.2), 0.5 + 0.5 * vUv.y);
  gl_FragColor = vec4(tone * (0.9 * strands * packets + 0.16 * across) * across * ends * uRibbonGain, 1.0);
}
`;

// Screen-space quads along each bolt segment. aSegment: start and end (azimuth, elevation).
// aParams.x: side, y: 0 start or 1 end, z: thickness, w: slot + how far along the bolt the segment is.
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
void main() {
  float slot = floor(aParams.w);
  float order = aParams.w - slot;
  vec2 bolt = uBolt[int(slot)];
  vec4 a = projectionMatrix * viewMatrix * vec4(skyPoint(aSegment.xy, SKY_DISTANCE), 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(skyPoint(aSegment.zw, SKY_DISTANCE), 1.0);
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
