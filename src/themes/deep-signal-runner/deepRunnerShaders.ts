// Eight-stop palette loop: pink, magenta, violet, blue, cyan, green, lime, amber. Every stop is vivid, so
// travelling around the loop never passes through a muddy mix.
const PALETTE = /* glsl */ `
const vec3 RUNNER_PALETTE[8] = vec3[8](
  vec3(1.00, 0.20, 0.62),
  vec3(0.92, 0.12, 0.95),
  vec3(0.52, 0.20, 1.00),
  vec3(0.16, 0.36, 1.00),
  vec3(0.08, 0.86, 1.00),
  vec3(0.20, 1.00, 0.52),
  vec3(0.78, 1.00, 0.24),
  vec3(1.00, 0.56, 0.16)
);

vec3 runnerPalette(float position) {
  float scaled = fract(position) * 8.0;
  int stop = min(int(scaled), 7);
  float blend = smoothstep(0.0, 1.0, scaled - float(stop));
  return mix(RUNNER_PALETTE[stop], RUNNER_PALETTE[(stop + 1) % 8], blend);
}

// Soft, dim layers stay between pink and green: dim warm light on black reads as brown.
vec3 runnerMist(float position) {
  return runnerPalette(abs(fract(position) * 2.0 - 1.0) * 0.625);
}

// CHROMA off pulls every hue toward a cool ice instead of removing color entirely.
vec3 runnerTint(vec3 hue, float saturation) {
  return mix(vec3(0.60, 0.72, 0.78), hue, saturation);
}
`;

// The route curves ahead of the camera: points are displaced sideways by the square of their depth.
const BEND = /* glsl */ `
uniform vec2 uBend;

vec3 runnerBend(vec3 point) {
  return vec3(point.xy + uBend * point.z * point.z, point.z);
}
`;

// One instanced quad per star, stretched in screen space from its tail to its head.
export const STREAK_VERTEX = /* glsl */ `
uniform vec3 uTravel;
uniform vec3 uDepth;
uniform vec3 uStreak;
uniform vec3 uLayerGain;
uniform vec2 uViewport;
uniform float uPixelsPerUnit;
uniform float uMinWidth;
uniform float uMaxWidth;
uniform float uGain;
uniform float uSaturation;
uniform float uHueShift;
uniform float uTime;
uniform float uTwinkle;
attribute vec3 aOrigin;
// size, hue, seed, layer
attribute vec4 aStar;
varying vec3 vColor;
// along, across, span and half width, all in pixels
varying vec4 vShape;
varying float vTaper;
${PALETTE}
${BEND}
void main() {
  // Selects this star's layer from the per-layer uniforms.
  vec3 layer = vec3(equal(vec3(floor(aStar.w + 0.5)), vec3(0.0, 1.0, 2.0)));
  float depth = dot(uDepth, layer);
  // Stars recycle to the far end just before they would reach the camera.
  float ahead = depth - mod(aOrigin.z + dot(uTravel, layer), depth) + 0.5;
  float stretch = dot(uStreak, layer) * (0.55 + 0.9 * fract(aStar.z * 13.7));
  vec4 headClip = projectionMatrix * viewMatrix * vec4(runnerBend(vec3(aOrigin.xy, -ahead)), 1.0);
  vec4 tailClip = projectionMatrix * viewMatrix * vec4(runnerBend(vec3(aOrigin.xy, -(ahead + stretch))), 1.0);
  vec2 head = headClip.xy / headClip.w * 0.5 * uViewport;
  vec2 tail = tailClip.xy / tailClip.w * 0.5 * uViewport;
  vec2 span = head - tail;
  float spanLength = length(span);
  vec2 direction = spanLength > 0.001 ? span / spanLength : vec2(1.0, 0.0);

  float size = aStar.x * uPixelsPerUnit / ahead;
  float width = clamp(size, uMinWidth, uMaxWidth);
  // Stars thinner than the minimum width keep their energy instead of popping.
  float conserve = min(1.0, size / uMinWidth);
  vec2 corner = mix(tail, head, position.x) + direction * (position.x * 2.0 - 1.0) * width
    + vec2(-direction.y, direction.x) * position.y * width;
  gl_Position = vec4(corner / (0.5 * uViewport) * headClip.w, headClip.z, headClip.w);
  vShape = vec4(mix(-width, spanLength + width, position.x), position.y * width, spanLength, width);
  vTaper = smoothstep(width, width * 5.0, spanLength);

  float fade = 1.0 - smoothstep(depth * 0.7, depth, ahead);
  float twinkle = 1.0 + uTwinkle * sin(uTime * (0.8 + 2.4 * fract(aStar.z * 7.31)) + aStar.z * 81.7);
  vec3 tint = runnerTint(runnerPalette(aStar.y + uHueShift), uSaturation * (0.7 + 0.3 * fract(aStar.z * 3.17)));
  vColor = tint * (uGain * dot(uLayerGain, layer) * conserve * conserve * fade * twinkle);
}
`;

export const STREAK_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying vec4 vShape;
varying float vTaper;
void main() {
  // Distance to the streak's spine: a capsule, which is a round star when the streak is short.
  float axis = clamp(vShape.x, 0.0, vShape.z);
  float spread = length(vec2(vShape.x - axis, vShape.y)) / vShape.w;
  if (spread >= 1.0) discard;
  float along = vShape.z > 0.001 ? axis / vShape.z : 1.0;
  float edge = 1.0 - spread;
  float core = exp(-spread * spread * 5.5);
  // Bright head, fading tail.
  float taper = mix(1.0, 0.05 + 0.95 * along * along, vTaper);
  float light = (core + 0.16 * edge * edge) * min(1.0, edge * 4.0) * taper;
  float heat = 0.5 * max(vColor.r, max(vColor.g, vColor.b)) * core * core * pow(along, 6.0) * vTaper;
  gl_FragColor = vec4(vColor * light + vec3(heat), 1.0);
}
`;

export const FAR_STAR_VERTEX = /* glsl */ `
uniform float uPixelScale;
uniform float uGain;
uniform float uSaturation;
uniform float uHueShift;
uniform float uTime;
uniform float uTwinkle;
// size in pixels, seed, hue, brightness
attribute vec4 aStar;
varying vec3 vColor;
varying float vSharp;
${PALETTE}
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aStar.x * uPixelScale;
  vSharp = smoothstep(1.2, 3.0, aStar.x);
  float twinkle = 1.0 + uTwinkle * sin(uTime * (0.5 + 1.9 * aStar.y) + aStar.y * 81.7);
  vColor = runnerTint(runnerPalette(aStar.z + uHueShift), 0.32 * uSaturation) * (aStar.w * twinkle * uGain);
}
`;

export const FAR_STAR_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vSharp;
void main() {
  vec2 point = gl_PointCoord * 2.0 - 1.0;
  float squared = dot(point, point);
  if (squared > 1.0) discard;
  float edge = 1.0 - squared;
  float core = exp(-squared * mix(1.8, 8.0, vSharp));
  gl_FragColor = vec4(vColor * (core + edge * edge * 0.12 * vSharp) * min(1.0, edge * 4.0), 1.0);
}
`;

// Full-screen layer behind everything: the signal core at the vanishing point, speed rays and tunnel haze.
export const BACKDROP_VERTEX = /* glsl */ `
uniform vec2 uFrustum;
uniform float uRoll;
varying vec2 vRay;
void main() {
  // Slope of the view ray, turned from the rolled camera into the frame the route bends in.
  vec2 slope = position.xy * uFrustum;
  float c = cos(uRoll);
  float s = sin(uRoll);
  vRay = vec2(slope.x * c - slope.y * s, slope.x * s + slope.y * c);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const BACKDROP_FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec2 uCenter;
uniform float uSaturation;
uniform float uHueShift;
uniform float uCore;
uniform float uCoreSize;
uniform float uRays;
uniform float uRayDrift;
uniform float uHaze;
uniform float uHazeTravel;
varying vec2 vRay;
${PALETTE}
void main() {
  vec2 offset = vRay - uCenter;
  float radius = length(offset);
  // Lookups around the vanishing point use explicit mip levels: the angle wraps, which would break automatic ones.
  float turn = atan(offset.y, offset.x) / 6.2831853;
  vec3 color = mix(vec3(0.0016, 0.0016, 0.0034), vec3(0.0030, 0.0016, 0.0070), uSaturation) * exp(-radius * 1.2);

  vec3 coreHue = runnerTint(runnerPalette(uHueShift + 0.56), uSaturation);
  // The dim light spilling from the core stays on the cool side of the loop even when the core runs warm.
  vec3 spill = runnerTint(runnerMist(uHueShift + 0.56), uSaturation);
  float size = uCoreSize;
  float core = exp(-radius * radius / (size * size));
  color += (coreHue * core + spill * 0.07 * exp(-radius / 0.2) + vec3(0.7) * core * core * core) * uCore;

  if (uRays > 0.001) {
    // Thin shafts of light close to the vanishing point.
    float fine = textureLod(uNoise, vec2(turn * 4.0, uRayDrift), 0.0).r;
    float broad = textureLod(uNoise, vec2(turn * 2.0 + 0.37, 0.61 - uRayDrift * 0.6), 1.0).g;
    float rays = 1.8 * fine * fine * fine * (0.4 + 0.6 * broad);
    float reach = smoothstep(0.015, 0.12, radius) * exp(-radius * 3.6);
    color += spill * (rays * reach * uRays);
  }

  if (uHaze > 0.001) {
    // Log-polar coordinates: the haze spirals out of the vanishing point and streams past as a tunnel wall.
    float depth = log(radius + 0.004);
    vec2 uv = vec2(turn * 2.0 + depth * 0.22, depth * 0.3 - uHazeTravel);
    float broad = textureLod(uNoise, uv, 1.0).b;
    float fine = textureLod(uNoise, uv * vec2(2.0, 2.3) + vec2(0.43, 0.17) + (broad - 0.5) * 0.12, 0.0).a;
    float cloud = smoothstep(0.5, 0.95, broad * 0.62 + fine * 0.5);
    // Strongest in a ring around the vanishing point, gone well before the edges of the frame.
    float wall = smoothstep(0.03, 0.2, radius) * exp(-radius * 3.2);
    vec3 hue = mix(runnerMist(uHueShift + 0.05 + 0.3 * broad), runnerMist(uHueShift + 0.6 + 0.2 * fine), fine);
    color += runnerTint(hue, uSaturation) * (cloud * wall * uHaze);
  }
  gl_FragColor = vec4(color, 1.0);
}
`;

// Helical ribbons: real strips of geometry that wind around the route, roll about their own spine and carry
// packets of light. One instance per ribbon.
export const RIBBON_VERTEX = /* glsl */ `
uniform float uTravel;
uniform float uPeriod;
uniform float uDepth;
uniform float uBehind;
uniform float uSpin;
uniform float uFlow;
uniform float uPackets;
uniform vec2 uPresence;
uniform float uGain;
uniform float uSaturation;
uniform float uHueShift;
uniform float uPulse;
uniform float uBass;
// radius, turns per period, phase (fraction of a turn), half width
attribute vec4 aRibbon;
// hue, hue travel, spin multiple, family
attribute vec4 aRibbonLook;
attribute float aRibbonSeed;
varying vec3 vColor;
varying vec2 vRibbon;
varying float vFacing;
${PALETTE}
${BEND}
void main() {
  // Samples crowd toward the camera, where the curve is largest on screen.
  float ahead = (uDepth + uBehind) * pow(position.x, 1.7) - uBehind;
  // Angle of this point along the repeating route; every pattern below is a whole multiple of it.
  float route = 6.2831853 * (ahead + uTravel) / uPeriod;
  float family = aRibbonLook.w;

  // Each family owns a stretch of the route, and its ribbons begin and end at slightly different points.
  float threshold = family < 0.5 ? uPresence.x : uPresence.y;
  float present = smoothstep(threshold - 0.12, threshold + 0.12, cos(route - family * 3.3 - (aRibbonSeed - 0.5) * 0.5));
  float visible = present * (1.0 - smoothstep(uDepth * 0.62, uDepth, ahead)) * smoothstep(1.0, 16.0, ahead);

  float radius = aRibbon.x * (1.0 + 0.14 * sin(route * 5.0 + aRibbonSeed * 6.2831853) + 0.05 * uBass);
  float rate = 6.2831853 * aRibbon.y / uPeriod;
  float angle = 6.2831853 * aRibbon.z + aRibbon.y * route + aRibbonLook.z * uSpin;
  vec3 radial = vec3(cos(angle), sin(angle), 0.0);
  vec3 tangent = normalize(vec3(-radial.y * radius * rate, radial.x * radius * rate, -1.0));
  vec3 binormal = normalize(cross(tangent, radial));
  // The ribbon rolls about its spine, showing its face and then its edge.
  float roll = route * 9.0 + aRibbonSeed * 6.2831853;
  vec3 side = cos(roll) * binormal + sin(roll) * radial;
  float width = aRibbon.w * (0.8 + 0.2 * sin(route * 14.0 + aRibbonSeed * 40.0)) * (1.0 + 0.25 * uPulse)
    * step(0.002, visible);

  vec3 point = runnerBend(radius * radial + vec3(0.0, 0.0, -ahead) + side * (position.y * width));
  gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  vFacing = abs(dot(cross(tangent, side), normalize(point)));
  // Packets run ahead along the ribbon; the inner helix carries half as many again.
  vRibbon = vec2(position.y, uPackets * (1.0 + 0.5 * family) * (route - 6.2831853 * uFlow / uPeriod) + aRibbonSeed * 6.2831853);
  float hue = aRibbonLook.x + 0.5 * aRibbonLook.y * sin(route * 3.0 + aRibbonSeed * 6.2831853) + uHueShift;
  vColor = runnerTint(runnerPalette(hue), uSaturation) * (uGain * visible);
}
`;

export const RIBBON_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying vec2 vRibbon;
varying float vFacing;
void main() {
  float across = abs(vRibbon.x);
  float sheet = pow(max(0.0, 1.0 - across * across), 1.5);
  float spine = exp(-across * across * 26.0);
  float rim = smoothstep(0.6, 0.94, across) * (1.0 - smoothstep(0.94, 1.0, across));
  float wave = 0.5 + 0.5 * sin(vRibbon.y);
  float packet = wave * wave * wave * wave;
  float light = sheet * (0.14 + 0.2 * wave) + spine * (0.45 + 1.1 * packet) + rim * 0.5;
  gl_FragColor = vec4(vColor * light * mix(0.4, 1.0, vFacing), 1.0);
}
`;

// Nebula clouds and plasma curtains: one soft billboard per instance, in the plane facing the camera.
export const NEBULA_VERTEX = /* glsl */ `
uniform float uSpawnDepth;
uniform float uGain;
attribute vec3 aCenter;
// size, aspect, rotation, curtain
attribute vec4 aShape;
// hue, hue spread, seed, gain
attribute vec4 aLook;
varying vec2 vUv;
varying vec4 vLook;
varying float vLight;
${BEND}
void main() {
  float ahead = -aCenter.z;
  float size = aShape.x;
  vec2 extent = mix(vec2(size, size * aShape.y), vec2(size * 0.45, size * 0.45 * aShape.y), aShape.w);
  vec2 local = position.xy * extent;
  float c = cos(aShape.z);
  float s = sin(aShape.z);
  vec3 center = runnerBend(aCenter);
  vec3 point = vec3(center.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c), center.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  vUv = position.xy;
  vLook = vec4(aLook.xyz, aShape.w);
  // Clouds emerge from the distance and dissolve as the camera reaches them, so they never fill the frame.
  vLight = (1.0 - smoothstep(uSpawnDepth * 0.72, uSpawnDepth, ahead)) * smoothstep(size * 0.5, size * 2.2, ahead)
    * aLook.w * uGain;
}
`;

export const NEBULA_FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uSaturation;
uniform float uHueShift;
varying vec2 vUv;
varying vec4 vLook;
varying float vLight;
${PALETTE}
void main() {
  if (vLight < 0.0005) discard;
  float curtain = vLook.w;
  float cloudShape = pow(1.0 - smoothstep(0.08, 1.0, length(vUv)), 1.4);
  float curtainShape = exp(-vUv.x * vUv.x * 3.2) * (1.0 - smoothstep(0.75, 1.0, abs(vUv.x)))
    * (1.0 - smoothstep(0.5, 1.0, abs(vUv.y)));
  float shape = mix(cloudShape, curtainShape, curtain);
  if (shape < 0.001) discard;

  // Curtains stretch the same noise into long vertical strands.
  vec2 uv = vUv * mix(vec2(1.0), vec2(1.7, 0.22), curtain) * 0.28 + vec2(vLook.z * 7.3, vLook.z * 3.1);
  vec2 drift = vec2(uTime * 0.006, -uTime * 0.004);
  float warp = texture2D(uNoise, uv * 0.6 + drift).r - 0.5;
  float broad = texture2D(uNoise, uv + warp * 0.22 - drift).g;
  float fine = texture2D(uNoise, uv * 2.7 + warp * 0.3 + drift * 2.0).b;
  float wisps = 1.0 - abs(fine - 0.5) * 2.0;
  float density = smoothstep(0.45, 0.95, broad * 0.75 + wisps * 0.35);
  vec3 hue = mix(runnerMist(vLook.x + uHueShift), runnerMist(vLook.x + vLook.y + uHueShift),
    smoothstep(0.3, 0.7, fine));
  float knots = 0.8 * broad * broad * broad;
  gl_FragColor = vec4(runnerTint(hue, uSaturation) * (density * (0.55 + knots) * shape * vLight), 1.0);
}
`;

// Solid flyby bodies share this vertex stage. Instanced bodies add their instance matrix.
const SOLID_VERTEX_BODY = /* glsl */ `
uniform float uSpawnDepth;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vObject;
varying vec2 vUv;
varying float vFade;
${BEND}
void solidVertex(mat4 transform, vec3 local) {
  vWorld = runnerBend((transform * vec4(local, 1.0)).xyz);
  vNormal = normalize(mat3(transform) * normal);
  vObject = position;
  vUv = uv;
  vFade = 1.0 - smoothstep(uSpawnDepth * 0.78, uSpawnDepth, -vWorld.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

export const BODY_VERTEX = /* glsl */ `
${SOLID_VERTEX_BODY}
void main() {
  solidVertex(modelMatrix, position);
}
`;

export const GATE_VERTEX = /* glsl */ `
attribute float aGatePhase;
varying float vPhase;
${SOLID_VERTEX_BODY}
void main() {
  vPhase = aGatePhase;
  solidVertex(modelMatrix * instanceMatrix, position);
}
`;

export const DEBRIS_VERTEX = /* glsl */ `
uniform float uTime;
// tumble axis, radians per second
attribute vec4 aTumble;
attribute float aRockSeed;
${SOLID_VERTEX_BODY}
void main() {
  float angle = uTime * aTumble.w + aRockSeed * 6.2831853;
  vec3 axis = aTumble.xyz;
  vec3 turned = position * cos(angle) + cross(axis, position) * sin(angle) + axis * dot(axis, position) * (1.0 - cos(angle));
  solidVertex(modelMatrix * instanceMatrix, turned);
}
`;

const SOLID_FRAGMENT_HEADER = /* glsl */ `
uniform float uSaturation;
uniform float uHueShift;
uniform float uGain;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vObject;
varying vec2 vUv;
varying float vFade;
${PALETTE}
`;

export const PLANET_FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uLight;
// band frequency, turbulence, seed, moon
uniform vec4 uPlanet;
// two surface hues and the atmosphere hue
uniform vec3 uPlanetHue;
${SOLID_FRAGMENT_HEADER}
void main() {
  vec3 normal = normalize(vNormal);
  float facing = dot(normal, normalize(-vWorld));
  vec3 object = normalize(vObject);
  float seed = uPlanet.z;
  // Explicit mip levels: the longitude wraps behind the planet.
  vec2 uv = vec2(atan(object.z, object.x) / 6.2831853, object.y * 0.5 + 0.5);
  float storm = textureLod(uNoise, vec2(uv.x * 2.0 + seed, uv.y * 1.3 + seed * 3.7), 1.0).r;
  float detail = textureLod(uNoise, vec2(uv.x * 6.0 + seed * 5.1, uv.y * 4.0), 0.0).g;

  vec3 first = runnerTint(runnerPalette(uPlanetHue.x + uHueShift), 0.85 * uSaturation);
  vec3 second = runnerTint(runnerPalette(uPlanetHue.y + uHueShift), 0.7 * uSaturation);
  float bands = 0.5 + 0.5 * sin((object.y + (storm - 0.5) * uPlanet.y) * uPlanet.x + seed * 20.0);
  float belts = 0.5 + 0.5 * sin(object.y * uPlanet.x * 2.3 + storm * 3.0 + seed * 9.0);
  vec3 gas = mix(first, second, smoothstep(0.2, 0.8, bands)) * (0.5 + 0.6 * detail) * (0.55 + 0.45 * belts);
  vec3 rock = mix(vec3(0.34, 0.35, 0.4), first, 0.25) * (0.35 + 0.9 * detail) * (0.6 + 0.6 * storm);
  vec3 surface = mix(gas, rock, uPlanet.w);

  float sun = dot(normal, uLight);
  float day = smoothstep(-0.12, 0.55, sun);
  float rim = pow(1.0 - max(facing, 0.0), 3.0);
  // The disk darkens toward its limb, which is what makes it read as a sphere.
  float limb = 0.3 + 0.7 * sqrt(max(facing, 0.0));
  vec3 atmosphere = runnerTint(runnerPalette(uPlanetHue.z + uHueShift), uSaturation) * (1.0 - 0.7 * uPlanet.w);
  vec3 color = surface * (0.01 + 0.62 * day * limb) + atmosphere * rim * (0.12 + 0.6 * smoothstep(-0.4, 0.5, sun));
  float edge = smoothstep(0.0, max(fwidth(facing) * 1.5, 0.001), facing);
  gl_FragColor = vec4(color * uGain, vFade * edge);
}
`;

export const RING_FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
// inner radius, outer radius, seed, hue
uniform vec4 uRing;
${SOLID_FRAGMENT_HEADER}
void main() {
  float across = (length(vObject.xy) - uRing.x) / (uRing.y - uRing.x);
  float bands = textureLod(uNoise, vec2(across * 2.6 + uRing.z, 0.37), 0.0).r;
  float fine = textureLod(uNoise, vec2(across * 9.0 + uRing.z * 3.0, 0.71), 0.0).g;
  float density = smoothstep(0.25, 0.7, bands * 0.7 + fine * 0.4)
    * smoothstep(0.0, 0.06, across) * (1.0 - smoothstep(0.9, 1.0, across));
  vec3 hue = runnerTint(runnerPalette(uRing.w + across * 0.25 + uHueShift), 0.8 * uSaturation);
  gl_FragColor = vec4(hue * (density * uGain * vFade), 1.0);
}
`;

export const GATE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uGateHue;
uniform float uEnergy;
varying float vPhase;
${SOLID_FRAGMENT_HEADER}
void main() {
  vec3 normal = normalize(vNormal);
  float rim = pow(1.0 - max(dot(normal, normalize(-vWorld)), 0.0), 2.5);
  // Light panels around the ring, on the part of the tube that faces the approaching camera and the route.
  float cell = fract(vUv.x * 48.0);
  float panel = smoothstep(0.06, 0.12, cell) * (1.0 - smoothstep(0.88, 0.94, cell));
  float strip = smoothstep(0.18, 0.26, vUv.y) * (1.0 - smoothstep(0.42, 0.5, vUv.y));
  float chase = pow(0.5 + 0.5 * sin(6.2831853 * (vUv.x * 3.0 - uTime * 0.11 + vPhase)), 6.0);
  vec3 hue = runnerTint(runnerPalette(uGateHue + uHueShift), uSaturation);
  vec3 accent = runnerTint(runnerPalette(uGateHue + 0.5 + uHueShift), uSaturation);
  vec3 color = vec3(0.012, 0.014, 0.02) + hue * rim * 0.35
    + (hue * (0.3 + 0.3 * uEnergy) + accent * chase * 1.6) * (panel * strip);
  gl_FragColor = vec4(color * uGain, vFade);
}
`;

// A flat aperture of light inside each gate: a thin ring broken into drifting arcs, with a soft glow.
export const GATE_ENERGY_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uGateHue;
uniform float uPulse;
varying float vPhase;
${SOLID_FRAGMENT_HEADER}
void main() {
  float radius = length(vObject.xy);
  float turn = atan(vObject.y, vObject.x) / 6.2831853;
  float thread = exp(-pow((radius - 0.9) / 0.012, 2.0));
  float arcs = smoothstep(0.1, 0.5, sin(6.2831853 * (turn * 5.0 + uTime * 0.07 + vPhase)));
  float glow = 0.2 * exp(-pow((radius - 0.95) / 0.13, 2.0));
  vec3 hue = runnerTint(runnerPalette(uGateHue + 0.5 + uHueShift), uSaturation);
  // Fades out before the camera crosses the plane of the gate.
  float approach = smoothstep(6.0, 40.0, -vWorld.z);
  gl_FragColor = vec4(hue * ((thread * (0.4 + 1.6 * arcs) + glow * (0.7 + 0.5 * uPulse)) * uGain * vFade * approach), 1.0);
}
`;

// Rocks are lit from the signal core ahead, so they read as dark faceted shapes with bright edges.
export const DEBRIS_FRAGMENT = /* glsl */ `
uniform vec3 uCoreDirection;
${SOLID_FRAGMENT_HEADER}
void main() {
  vec3 view = normalize(-vWorld);
  vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(normal, view) < 0.0) normal = -normal;
  float rim = pow(1.0 - dot(normal, view), 2.0);
  float back = max(dot(normal, uCoreDirection), 0.0);
  float key = max(dot(normal, normalize(vec3(-0.5, 0.6, 0.62))), 0.0);
  vec3 coreHue = runnerTint(runnerPalette(uHueShift + 0.56), uSaturation);
  vec3 color = vec3(0.01, 0.011, 0.014) + vec3(0.05, 0.052, 0.06) * key + coreHue * (0.55 * back + 0.3 * rim);
  gl_FragColor = vec4(color * uGain, vFade);
}
`;

export const COMPOSITE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const COMPOSITE_FRAGMENT = /* glsl */ `
uniform sampler2D uScene;
uniform float uExposure;
uniform float uToneMap;
uniform float uColor;
uniform float uStoppedBrightness;
uniform float uAspect;
varying vec2 vUv;
void main() {
  vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 color = texture2D(uScene, vUv).rgb * uExposure;
  // Filmic shoulder: bright overlaps roll off toward white instead of clipping each channel.
  float peak = max(color.r, max(color.g, color.b));
  vec3 preserved = color * ((1.0 - exp(-peak)) / max(peak, 1e-4));
  vec3 mapped = mix(clamp(color, 0.0, 1.0), mix(preserved, 1.0 - exp(-color), 0.4), uToneMap);
  mapped *= 1.0 - 0.24 * smoothstep(0.25, 1.1, dot(centered, centered));
  // Stopped playback is black and white; color returns as the music starts.
  float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(vec3(luma) * uStoppedBrightness, mapped, uColor);
  mapped = pow(mapped, vec3(1.0 / 2.2));
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(mapped + (grain - 0.5) / 255.0, 1.0);
}
`;
