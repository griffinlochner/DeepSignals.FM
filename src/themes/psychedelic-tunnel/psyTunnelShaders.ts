import {
  PSY_TUNNEL, PSY_TUNNEL_COLOR, PSY_TUNNEL_FLOW, PSY_TUNNEL_PATH, PSY_TUNNEL_RIBBON_ROUTE, PSY_TUNNEL_SHAPE, PSY_TUNNEL_SURGE,
} from "./psyTunnelConfig";

function glsl(value: number) {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
}

function vec(values: readonly number[]) {
  return `vec${values.length}(${values.map(glsl).join(", ")})`;
}

// Shared by every stage. Distances named d are wrapped pattern distances along the route; s is the
// distance ahead of the camera.
const COMMON = /* glsl */ `
#define TAU 6.28318530718
const float RADIUS = ${glsl(PSY_TUNNEL.radius)};
const float DEPTH = ${glsl(PSY_TUNNEL.depth)};
const float BEHIND = ${glsl(PSY_TUNNEL.behind)};
const float SPAN = ${glsl(PSY_TUNNEL.depth + PSY_TUNNEL.behind)};
const float PERIOD = ${glsl(PSY_TUNNEL.period)};
const float SECTION_LENGTH = ${glsl(PSY_TUNNEL.sectionLength)};
const float MORPH = ${glsl(PSY_TUNNEL.morph)};
const float RIB_SPACING = ${glsl(PSY_TUNNEL.ribSpacing)};
const float FOG_START = ${glsl(PSY_TUNNEL.fogStart * PSY_TUNNEL.depth)};
const float RIB_FOG_START = ${glsl(PSY_TUNNEL.ribFogStart * PSY_TUNNEL.depth)};
const float HUE_LENGTH = ${glsl(PSY_TUNNEL_COLOR.hueLength)};
const float HEXAGON = ${glsl(PSY_TUNNEL_SHAPE.hexagon)};
const float OCTAGON = ${glsl(PSY_TUNNEL_SHAPE.octagon)};
const float FLUTE = ${glsl(PSY_TUNNEL_SHAPE.flute)};
const vec4 TWIST = ${vec(PSY_TUNNEL_SHAPE.twist)};
const float BREATH_LENGTH = ${glsl(PSY_TUNNEL_SHAPE.waveLength)};
const float MAJOR_EVERY = ${glsl(PSY_TUNNEL_SHAPE.majorRibEvery)};
const float MAJOR_INNER = ${glsl(PSY_TUNNEL_SHAPE.majorRibInner)};
const float MINOR_INNER = ${glsl(PSY_TUNNEL_SHAPE.minorRibInner)};
const float RIB_OUTER = 0.995;
// Where the neon tube sits across a rib (0 inner lip, 1 wall).
const float RIB_TUBE = 0.14;

// Wrapped pattern distance of the camera, and the scene clocks (cycles, wrapped in psyTunnelRuntime).
uniform float uTravel;
uniform float uFlow;
uniform float uBeat;
uniform float uSpin;
uniform float uDrift;
// x: bass swell of the whole bore, y: amplitude of the travelling swell.
uniform vec2 uBreath;

// kind: 0 lattice, 1 chevron hexagon, 2 fluted spiral, 3 circuit octagon. blend is 0 at the joints between
// sections, where every style is the plain round bore, and 1 inside. local is the distance into the section.
void tunnelSection(float d, out float kind, out float blend, out float local) {
  float section = d / SECTION_LENGTH;
  float index = floor(section);
  float along = section - index;
  kind = mod(index, 4.0);
  local = along * SECTION_LENGTH;
  blend = smoothstep(0.0, MORPH, along) * (1.0 - smoothstep(1.0 - MORPH, 1.0, along));
}

// Twist of the section's cross-section, in turns.
float tunnelTwist(float kind, float local) {
  return local * (kind < 0.5 ? TWIST.x : kind < 1.5 ? TWIST.y : kind < 2.5 ? TWIST.z : TWIST.w);
}

// Radius of a polygon with unit apothem at an angle given in turns; corners fall on whole steps.
float tunnelPolygon(float turns, float sides) {
  return 1.0 / cos((fract(turns * sides) - 0.5) * TAU / sides);
}

float tunnelBreath(float d) {
  return 1.0 + uBreath.x + uBreath.y * sin(TAU * (d / BREATH_LENGTH + uFlow * 0.5));
}

// Radius of the bore as a multiple of RADIUS.
float tunnelShape(float turns, float d) {
  float kind;
  float blend;
  float local;
  tunnelSection(d, kind, blend, local);
  float angle = turns + tunnelTwist(kind, local);
  float shape = kind < 0.5 ? 1.0
    : kind < 1.5 ? mix(1.0, tunnelPolygon(angle, 6.0), HEXAGON)
    : kind < 2.5 ? 1.0 + FLUTE * cos(TAU * 5.0 * angle)
    : mix(1.0, tunnelPolygon(angle, 8.0), OCTAGON);
  return mix(1.0, shape, blend) * tunnelBreath(d);
}
`;

// The route's centerline relative to the camera. Each sine term's phase at the camera arrives wrapped.
const PATH = /* glsl */ `
const vec4 PATH_AMPLITUDE = ${vec(PSY_TUNNEL_PATH.amplitude)};
const vec4 PATH_FREQUENCY = ${vec(PSY_TUNNEL_PATH.frequency)};
uniform vec4 uPathPhase;

vec3 pathOffset(float s) {
  vec4 wave = PATH_AMPLITUDE * (sin(uPathPhase + PATH_FREQUENCY * s) - sin(uPathPhase));
  return vec3(wave.x + wave.y, wave.z + wave.w, -s);
}

// Axes of the cross-section perpendicular to the route.
void pathFrame(float s, out vec3 right, out vec3 up) {
  vec4 slope = PATH_AMPLITUDE * PATH_FREQUENCY * cos(uPathPhase + PATH_FREQUENCY * s);
  vec3 tangent = normalize(vec3(slope.x + slope.y, slope.z + slope.w, -1.0));
  right = normalize(vec3(-tangent.z, 0.0, tangent.x));
  up = cross(right, tangent);
}

vec3 tunnelPoint(float turns, float s, float d, float scale) {
  vec3 right;
  vec3 up;
  pathFrame(s, right, up);
  float angle = TAU * turns;
  return pathOffset(s) + (right * cos(angle) + up * sin(angle)) * (RADIUS * tunnelShape(turns, d) * scale);
}
`;

// Eight-stop loop: acid green, cyan, electric blue, violet, magenta, pink, purple, azure. Neighbours are
// close in hue, so travelling around the loop never passes through a muddy mix. The stops are linear light
// with almost nothing in their off channels, which is what keeps them neon after tone mapping; the blue and
// violet stops run above 1 to make up for how dark those hues read.
const COLOR = /* glsl */ `
uniform float uHue;
uniform float uSaturation;
uniform float uGain;

const vec3 PSY_PALETTE[8] = vec3[8](
  vec3(0.11, 0.82, 0.06),
  vec3(0.02, 0.72, 0.92),
  vec3(0.04, 0.22, 1.30),
  vec3(0.36, 0.05, 1.35),
  vec3(1.15, 0.03, 0.95),
  vec3(1.25, 0.08, 0.40),
  vec3(0.62, 0.03, 1.25),
  vec3(0.02, 0.42, 1.20)
);
const vec3 PSY_ACID = vec3(0.24, 0.95, 0.04);
const vec3 PSY_WARM = vec3(1.00, 0.79, 0.52);

vec3 psyPalette(float position) {
  float scaled = fract(position) * 8.0;
  int stop = min(int(scaled), 7);
  float blend = smoothstep(0.0, 1.0, scaled - float(stop));
  return mix(PSY_PALETTE[stop], PSY_PALETTE[(stop + 1) % 8], blend);
}

// CHROMA off pulls every hue toward a cool silver-lilac instead of removing color entirely.
vec3 psyTint(vec3 hue) {
  return mix(vec3(0.30, 0.38, 0.66), hue, uSaturation);
}

// The palette travels along the wall, so color streams past with the tunnel.
vec3 psyHue(float d, float offset) {
  return psyTint(psyPalette(uHue + d / HUE_LENGTH + offset));
}

// Soft, dim light stays between electric blue and magenta: dim green or pink on black reads as olive or maroon.
vec3 psyDeep(float d, float offset) {
  float position = uHue + d / HUE_LENGTH + offset;
  return psyTint(psyPalette(0.25 + 0.25 * abs(fract(position) * 2.0 - 1.0)));
}

float psyFog(float s, float start) {
  return smoothstep(start, DEPTH, s);
}
`;

const SURGE = /* glsl */ `
const float SURGE_WIDTH = ${glsl(PSY_TUNNEL_SURGE.waveWidth)};
uniform vec3 uSurgeFront;
uniform vec3 uSurgeGain;

// Strength of the SURGE wavefronts at a distance ahead of the camera.
float surgeAt(float s) {
  vec3 offset = (vec3(s) - uSurgeFront) / SURGE_WIDTH;
  return dot(uSurgeGain, exp(-offset * offset));
}
`;

export const WALL_VERTEX = /* glsl */ `
${COMMON}
${PATH}
// position: angle in turns, fraction of the drawn length
varying float vU;
varying float vD;
varying float vS;
void main() {
  float s = -BEHIND + position.y * SPAN;
  float d = uTravel + s;
  vU = position.x;
  vD = d;
  vS = s;
  gl_Position = projectionMatrix * viewMatrix * vec4(tunnelPoint(position.x, s, d, 1.0), 1.0);
}
`;

export const WALL_FRAGMENT = /* glsl */ `
${COMMON}
${COLOR}
${SURGE}
const float BAND_LENGTH = ${glsl(PSY_TUNNEL_FLOW.bandLength)};
const float GATE_WIDTH = ${glsl(PSY_TUNNEL_SHAPE.gateWidth)};
const float SURGE_FLARE = ${glsl(PSY_TUNNEL_SURGE.wallFlare)};
// Which of the four section styles are in view; at most two are, so the others are skipped.
uniform vec4 uSectionOn;
// base, fill, lines, sparks
uniform vec4 uWall;
uniform float uBands;
uniform float uGate;
uniform float uHaze;
uniform float uActivity;
uniform float uSequence;
uniform float uPulse;
varying float vU;
varying float vD;
varying float vS;

// A neon line centered on whole values of x: a thin core, box-filtered over the pixel, inside a soft halo.
// Lines finer than a pixel settle to their average, so the far tunnel never shimmers.
float neonLine(float x, float core, float halo) {
  float footprint = max(fwidth(x), 1e-5);
  float away = abs(fract(x + 0.5) - 0.5);
  float cover = max(0.0, min(core, away + 0.5 * footprint) - max(-core, away - 0.5 * footprint)) / footprint;
  float sharp = cover + 0.3 * exp(-away * away / (halo * halo));
  return mix(sharp, 2.0 * core + 0.53 * halo, smoothstep(0.4, 1.0, footprint));
}

// 1 where a pattern along x is still resolved, 0 where it has become finer than a pixel.
float resolved(float x) {
  return 1.0 - smoothstep(0.3, 0.8, fwidth(x));
}

float hash(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

void main() {
  float kind;
  float blend;
  float local;
  tunnelSection(vD, kind, blend, local);
  float turns = vU + tunnelTwist(kind, local);

  // Slow wash that bends the hue and the wall glow, so no two stretches are quite alike.
  float wash = sin(TAU * (vU * 2.0 + vD / 240.0 + uDrift));
#ifdef PSY_DETAIL
  wash = 0.5 * wash + 0.5 * sin(TAU * (vU * 3.0 - vD / 320.0 - uDrift * 2.0) + 2.0 * sin(TAU * (vD / 480.0 + uDrift)));
#endif
  vec3 lineHue = psyHue(vD, 0.05 * wash);
  vec3 accentHue = psyHue(vD, 0.375 + 0.05 * wash);
  vec3 deepHue = psyDeep(vD, 0.05 * wash);

  // lines: structure in the section's hue. sparks: travelling signal light in the accent hue. fill: soft area glow.
  float lines = 0.22 * neonLine(vU * 24.0, 0.012, 0.05);
  float sparks = 0.0;
  float fill = 0.0;

  if (uSectionOn.x > 0.5) {
    // Lattice: two families of helices crossing into diamonds, with light running along them.
    float weight = blend * step(kind, 0.5);
    float around = vU * 12.0;
    float along = local / 40.0;
    float p = around + along;
    float q = around - along;
    float first = neonLine(p, 0.018, 0.08);
    float second = neonLine(q, 0.018, 0.08);
    float firstRun = 0.4 + 0.6 * pow(0.5 + 0.5 * cos(TAU * (q * 0.25 - uBeat * 0.25)), 3.0);
    float secondRun = 0.4 + 0.6 * pow(0.5 + 0.5 * cos(TAU * (p * 0.25 + uBeat * 0.25)), 3.0);
    lines += weight * 0.8 * (first * firstRun + second * secondRun);
    // The crossings glint with the kick.
    sparks += weight * first * second * (0.8 + 1.4 * uPulse);
#ifdef PSY_DETAIL
    // Rows of diamonds light in sequence, away from the camera.
    vec2 cell = vec2(fract(p), fract(q)) - 0.5;
    float inside = 1.0 - 2.0 * max(abs(cell.x), abs(cell.y));
    float row = floor(p) - floor(q);
    float sweep = pow(0.5 + 0.5 * cos(TAU * (row / 8.0 - uBeat * 0.25)), 4.0);
    fill += weight * 1.6 * smoothstep(0.0, 0.7, inside) * sweep * uSequence * resolved(along);
#endif
  }

  if (uSectionOn.y > 0.5) {
    // Chevron hexagon: arrows on every face point down the tunnel and stream toward the camera.
    float weight = blend * step(abs(kind - 1.0), 0.5);
    float face = turns * 6.0;
    float across = abs(fract(face) - 0.5) * 2.0;
    float chevron = local / 24.0 + across * 0.8 + uFlow * 2.0;
    float trail = pow(1.0 - fract(chevron), 3.0) * resolved(local / 24.0);
    // The corners of the hexagon are light rails carrying pulses away from the camera.
    float corner = exp(-pow((1.0 - across) * 9.0, 2.0));
    float cornerRun = 0.3 + 0.7 * pow(0.5 + 0.5 * cos(TAU * (local / 60.0 - uBeat * 0.5)), 4.0);
    lines += weight * (0.9 * neonLine(chevron, 0.03, 0.1) + 0.3 * neonLine(face + 0.5, 0.01, 0.04));
    fill += weight * 0.9 * trail;
    sparks += weight * corner * cornerRun;
  }

  if (uSectionOn.z > 0.5) {
    // Fluted spiral: five rotating arms with counter-wound tracer lines.
    float weight = blend * step(abs(kind - 2.0), 0.5);
    float arm = turns * 5.0 + uSpin;
    float band = pow(0.5 + 0.5 * cos(TAU * arm), 2.0);
    float edges = neonLine(arm + 0.25, 0.015, 0.06) + neonLine(arm - 0.25, 0.015, 0.06);
    float counter = neonLine(vU * 10.0 - local / 48.0 - uSpin * 2.0, 0.02, 0.07);
    float counterRun = pow(0.5 + 0.5 * cos(TAU * (vU * 2.0 + local / 80.0 + uBeat * 0.25)), 4.0);
    lines += weight * (0.75 * edges + 0.3 * counter);
#ifdef PSY_DETAIL
    lines += weight * 0.32 * band * neonLine(arm * 8.0, 0.06, 0.15);
#endif
    fill += weight * 0.6 * band;
    sparks += weight * 1.3 * counter * counterRun;
  }

  if (uSectionOn.w > 0.5) {
    // Circuit octagon: sixteen lanes, each carrying comets of signal light at its own whole-step speed.
    float weight = blend * step(2.5, kind);
    float lane = turns * 16.0;
    float lateral = abs(fract(lane + 0.5) - 0.5);
    float id = mod(floor(lane + 0.5), 16.0);
    float seed = hash(id + 3.0);
    float run = local / 60.0 - uBeat * 0.25 * (1.0 + floor(seed * 3.0)) + seed * 5.0;
    float comet = pow(fract(run), 5.0) * exp(-lateral * lateral * 260.0) * resolved(local / 60.0);
    lines += weight * 0.55 * neonLine(lane, 0.018, 0.07);
#ifdef PSY_DETAIL
    // Rungs between alternate pairs of lanes.
    lines += weight * 0.4 * neonLine(local / 12.0, 0.025, 0.08) * step(0.5, fract(lane * 0.5));
#endif
    sparks += weight * 2.2 * comet;
  }

  // Wide bands of energy sweep along the whole tunnel toward the camera.
  float band = pow(0.5 + 0.5 * cos(TAU * (vD / BAND_LENGTH + uFlow)), 8.0);

  // A glowing gate marks each joint between sections.
  float joint = min(local, SECTION_LENGTH - local);
  float gate = exp(-joint * joint / (GATE_WIDTH * GATE_WIDTH))
    + 0.8 * exp(-pow((joint - GATE_WIDTH * 1.3) / 0.45, 2.0));

  vec3 color = deepHue * (uWall.x * (1.0 + 0.5 * wash));
  color += deepHue * fill * uWall.y;
  color += lineHue * lines * uWall.z;
  color += accentHue * sparks * uWall.w;
  color *= 1.0 + uBands * band * uActivity;
  color += accentHue * band * (0.04 + 0.22 * uActivity);
  color += psyTint(PSY_ACID) * gate * uGate * (0.6 + 0.4 * uSequence + 0.5 * uPulse);
  color *= 1.0 + 0.3 * uPulse;

  float surge = surgeAt(vS);
  color *= 1.0 + SURGE_FLARE * surge;
  color += accentHue * lines * surge * 0.6;
  // Patterns right beside the camera are held back so they frame the view instead of filling it.
  color *= uGain * mix(0.5, 1.0, smoothstep(2.0, 16.0, vS));

  // The far tunnel dissolves into the light of the core.
  float fog = psyFog(vS, FOG_START);
  vec3 haze = psyHue(uTravel + DEPTH, 0.0) * uHaze;
  gl_FragColor = vec4(mix(color, haze, fog), 1.0);
}
`;

// One instanced annulus per rib, standing across the bore like the rings of Signal Tunnel.
export const RIB_VERTEX = /* glsl */ `
${COMMON}
${PATH}
uniform float uRibOffset;
attribute float aIndex;
// position: angle in turns, 0 at the inner lip and 1 at the wall
varying float vU;
varying float vRadial;
varying float vS;
varying float vD;
// ordinal, major, node count, node offset in turns
varying vec4 vRib;
void main() {
  float s = aIndex * RIB_SPACING - uRibOffset - BEHIND;
  float d = uTravel + s;
  float ordinal = floor(d / RIB_SPACING + 0.5);
  float major = step(mod(ordinal, MAJOR_EVERY), 0.5);
  float kind;
  float blend;
  float local;
  tunnelSection(d, kind, blend, local);
  // Node lights line up with the corners and flutes of each section.
  float nodes = kind < 1.5 ? 12.0 : kind < 2.5 ? 10.0 : 16.0;
  vU = position.x;
  vRadial = position.y;
  vS = s;
  vD = d;
  vRib = vec4(ordinal, major, nodes, tunnelTwist(kind, local));
  float scale = mix(mix(MINOR_INNER, MAJOR_INNER, major), RIB_OUTER, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(tunnelPoint(position.x, s, d, scale), 1.0);
}
`;

export const RIB_FRAGMENT = /* glsl */ `
${COMMON}
${COLOR}
${SURGE}
const float NODE_SIZE = ${glsl(PSY_TUNNEL_SHAPE.nodeSize)};
const float SURGE_FLARE = ${glsl(PSY_TUNNEL_SURGE.ribFlare)};
uniform float uNodes;
uniform float uGlow;
uniform float uSequence;
uniform float uPulse;
varying float vU;
varying float vRadial;
varying float vS;
varying float vD;
varying vec4 vRib;
void main() {
  float major = vRib.y;
  // The tube widens to at least a pixel in the distance and dims to match, so far ribs do not shimmer.
  float width = max(0.085, 1.2 * fwidth(vRadial));
  float tube = exp(-pow((vRadial - RIB_TUBE) / width, 2.0)) * (0.085 / width);
  float halo = 0.2 * pow(1.0 - vRadial, 2.0) * smoothstep(0.0, 0.06, vRadial);
  float trim = major * 0.5 * exp(-pow((vRadial - 0.62) / max(0.05, 1.2 * fwidth(vRadial)), 2.0));
  // Runway sequence: a pulse of light every eight ribs, travelling away from the camera on the beat.
  float runway = pow(0.5 + 0.5 * cos(TAU * (vRib.x / 8.0 - uBeat)), 6.0);
  float surge = surgeAt(vS);

  vec3 hue = psyHue(vD, major * 0.375);
  float level = 0.55 + 0.45 * uGlow + 0.9 * runway * uSequence + 0.4 * uPulse * major;
  vec3 color = hue * (tube * level + halo + trim);

  // Node lights on the major ribs, lit in two strands that wind along the tunnel.
  float cell = (vU + vRib.w) * vRib.z;
  float across = (fract(cell + 0.5) - 0.5) * TAU * RADIUS / vRib.z;
  float lift = (vRadial - RIB_TUBE) * (RIB_OUTER - MAJOR_INNER) * RADIUS;
  float node = major * exp(-(across * across + lift * lift) / (NODE_SIZE * NODE_SIZE));
  float chase = pow(0.5 + 0.5 * cos(TAU * (2.0 * floor(cell + 0.5) / vRib.z + vRib.x / 24.0 - uBeat * 0.25)), 3.0);
  color += mix(hue, PSY_WARM, 0.6) * node * uNodes * (0.25 + chase * uSequence + 1.2 * uPulse + 2.0 * surge);

  color *= uGain * (1.0 + SURGE_FLARE * surge) * (1.0 - psyFog(vS, RIB_FOG_START));
  gl_FragColor = vec4(color, 1.0);
}
`;

// Helical ribbons wound around the route inside the ribs; each lies flat against an invisible cylinder.
export const RIBBON_VERTEX = /* glsl */ `
${COMMON}
${PATH}
const float ROUTE = ${glsl(PSY_TUNNEL_RIBBON_ROUTE.length)};
const vec2 OUTER = ${vec([PSY_TUNNEL_RIBBON_ROUTE.outerCenter, PSY_TUNNEL_RIBBON_ROUTE.outerHalf])};
const vec2 INNER = ${vec([PSY_TUNNEL_RIBBON_ROUTE.innerCenter, PSY_TUNNEL_RIBBON_ROUTE.innerHalf])};
const vec2 NEAR = ${vec([PSY_TUNNEL_RIBBON_ROUTE.nearStart, PSY_TUNNEL_RIBBON_ROUTE.nearFull])};
uniform float uSummon;
// phase (turns), radius (of the tunnel radius), turns per pattern period, half width
attribute vec4 aHelix;
// hue offset, spin multiple, family
attribute vec3 aLook;
// position: fraction of the drawn length, side (-1..1)
varying float vSide;
varying float vD;
varying float vS;
varying float vHue;
varying float vFade;
void main() {
  float s = -BEHIND + position.x * SPAN;
  float d = uTravel + s;
  float angle = TAU * (aHelix.x + aHelix.z * d / PERIOD + aLook.y * uSpin);
  vec3 right;
  vec3 up;
  pathFrame(s, right, up);
  vec3 radial = right * cos(angle) + up * sin(angle);
  vec3 tangential = up * cos(angle) - right * sin(angle);
  vec3 point = pathOffset(s) + radial * (RADIUS * aHelix.y * tunnelBreath(d)) + tangential * (position.y * aHelix.w);
  // The two families take turns along the route; a SURGE summons both.
  vec2 stretch = aLook.z < 0.5 ? OUTER : INNER;
  float away = abs(fract(d / ROUTE - stretch.x + 0.5) - 0.5);
  float presence = 1.0 - smoothstep(stretch.y - 0.07, stretch.y, away);
  vFade = max(presence, uSummon) * smoothstep(NEAR.x, NEAR.y, s) * (1.0 - smoothstep(RIB_FOG_START, DEPTH, s));
  vSide = position.y;
  vD = d;
  vS = s;
  vHue = aLook.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
}
`;

export const RIBBON_FRAGMENT = /* glsl */ `
${COMMON}
${COLOR}
${SURGE}
uniform float uActivity;
varying float vSide;
varying float vD;
varying float vS;
varying float vHue;
varying float vFade;
void main() {
  float edge = 1.0 - vSide * vSide;
  float body = 0.45 * edge * edge + 0.8 * exp(-vSide * vSide * 24.0);
  // Packets of light run ahead along the ribbon on the beat.
  float packets = pow(0.5 + 0.5 * cos(TAU * (vD / 48.0 - uBeat * 0.5)), 5.0);
  vec3 hue = psyHue(vD, vHue);
  vec3 color = hue * body * (0.45 + 0.45 * uActivity + 1.5 * packets * (0.4 + 0.6 * uActivity));
  color += PSY_WARM * body * packets * 0.2;
  gl_FragColor = vec4(color * uGain * vFade * (1.0 + 2.0 * surgeAt(vS)), 1.0);
}
`;

// Sparks hanging in the bore and signals that outrun the camera: camera-facing capsules along the route.
export const TRACER_VERTEX = /* glsl */ `
${COMMON}
${PATH}
uniform float uTracerTravel;
uniform float uRunner;
uniform float uStretch;
uniform float uPixel;
// angle (turns), radius (of the tunnel radius), offset along the drawn length, seed
attribute vec4 aPlace;
// hue offset, half width, length, runner speed step (0 for sparks)
attribute vec4 aLook;
// position: along (0..1), side (-1..1)
varying vec2 vShape;
varying float vD;
varying float vS;
varying vec3 vLook;
void main() {
  float s = mod(aPlace.z - uTracerTravel + aLook.w * uRunner, SPAN) - BEHIND;
  float span = aLook.z + (aLook.w > 0.0 ? 0.0 : uStretch);
  vec3 right;
  vec3 up;
  pathFrame(s, right, up);
  float angle = TAU * aPlace.x;
  vec3 radial = (right * cos(angle) + up * sin(angle)) * (RADIUS * aPlace.y);
  vec3 tail = (viewMatrix * vec4(pathOffset(s) + radial, 1.0)).xyz;
  vec3 head = (viewMatrix * vec4(pathOffset(s + span) + radial, 1.0)).xyz;
  vec3 center = mix(tail, head, 0.5);
  vec3 side = normalize(cross(head - tail, center));
  // Never thinner than about a pixel; the brightness drops instead.
  float width = max(aLook.y, uPixel * length(center));
  vShape = position.xy;
  vD = uTravel + s;
  vS = s;
  float fade = smoothstep(-BEHIND, -BEHIND + 8.0, s) * (1.0 - smoothstep(RIB_FOG_START, DEPTH - 8.0, s));
  vLook = vec3(aLook.x, fade * aLook.y / width, aPlace.w);
  gl_Position = projectionMatrix * vec4(mix(tail, head, position.x) + side * (position.y * width), 1.0);
}
`;

export const TRACER_FRAGMENT = /* glsl */ `
${COMMON}
${COLOR}
${SURGE}
uniform float uSparkle;
varying vec2 vShape;
varying float vD;
varying float vS;
varying vec3 vLook;
void main() {
  float across = 1.0 - vShape.y * vShape.y;
  float along = sin(3.14159265 * vShape.x);
  float twinkle = 0.65 + 0.35 * sin(TAU * (vLook.z + uBeat * 0.25)) + uSparkle;
  vec3 hue = mix(psyHue(vD, vLook.x), PSY_WARM, 0.25);
  gl_FragColor = vec4(hue * across * across * along * twinkle * vLook.y * uGain * (1.0 + 2.0 * surgeAt(vS)), 1.0);
}
`;

// The light at the end of the tunnel: a disc across the far end, hidden by the walls on a curve.
export const CORE_VERTEX = /* glsl */ `
varying vec2 vPoint;
void main() {
  vPoint = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const CORE_FRAGMENT = /* glsl */ `
${COMMON}
${COLOR}
// Radius of the disc in tunnel radii.
uniform float uReach;
uniform float uCore;
uniform float uHaze;
varying vec2 vPoint;
void main() {
  float radius = length(vPoint) * uReach;
  // The rim matches the fogged end of the wall; rings of light ripple out of the core on the beat.
  vec3 haze = psyHue(uTravel + DEPTH, 0.0) * uHaze;
  float ripple = pow(0.5 + 0.5 * cos(TAU * (radius * 2.0 - uBeat * 0.5)), 4.0) * (1.0 - smoothstep(0.2, 1.0, radius));
  vec3 color = haze * (1.0 + 0.8 * ripple);
  color += psyHue(uTravel + DEPTH, 0.25) * exp(-radius * radius * 3.0) * uCore;
  color += PSY_WARM * exp(-radius * radius * 14.0) * uCore * 0.8;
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
  // Stopped playback is black and white; color returns as the music starts.
  float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(vec3(luma) * uStoppedBrightness, mapped, uColor);
  mapped = pow(mapped, vec3(1.0 / 2.2));
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(mapped + (grain - 0.5) / 255.0, 1.0);
}
`;
