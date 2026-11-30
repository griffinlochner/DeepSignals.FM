// Shared eight-stop palette loop: cyan, blue, violet, purple, magenta, pink, gold, white.
const PALETTE = /* glsl */ `
const vec3 GALAXY_PALETTE[8] = vec3[8](
  vec3(0.08, 0.80, 1.00),
  vec3(0.12, 0.34, 1.00),
  vec3(0.44, 0.22, 1.00),
  vec3(0.70, 0.16, 0.96),
  vec3(1.00, 0.12, 0.76),
  vec3(1.00, 0.34, 0.56),
  vec3(1.00, 0.68, 0.22),
  vec3(0.90, 0.93, 1.00)
);

vec3 galaxyPalette(float position) {
  float scaled = fract(position) * 8.0;
  int stop = min(int(scaled), 7);
  float blend = smoothstep(0.0, 1.0, scaled - float(stop));
  return mix(GALAXY_PALETTE[stop], GALAXY_PALETTE[(stop + 1) % 8], blend);
}

// CHROMA off pulls every hue toward a pale neutral instead of removing color entirely.
vec3 galaxyTint(vec3 hue, float saturation) {
  return mix(vec3(0.62, 0.64, 0.7), hue, saturation);
}
`;

// SURGE rings: three fronts expanding from the core, shared by the stars and the mist.
const SURGE_RINGS = /* glsl */ `
uniform vec3 uSurgeRings;
uniform vec3 uSurgeRingGain;
uniform vec3 uSurgeRingHue;
uniform float uSurgeRingWidth;

// Strength of each ring at a point of the disk (co-rotating frame, in galaxy radii).
vec3 galaxySurgeBands(vec2 plane, float wobble) {
  float radius = length(plane);
  float theta = atan(plane.y, plane.x);
  // Slightly out-of-round fronts.
  float front = radius * (1.0 + 0.05 * sin(2.0 * theta + 1.3) + 0.03 * sin(5.0 * theta - 0.7)) + wobble;
  vec3 offset = (vec3(front) - uSurgeRings) / (uSurgeRingWidth * (0.55 + 1.1 * front));
  // Crisp leading edge with a long wake behind it.
  vec3 sharpness = mix(vec3(0.8), vec3(6.0), step(0.0, offset));
  return exp(-offset * offset * sharpness) * uSurgeRingGain;
}

vec3 galaxySurgeRingColor(vec3 bands) {
  return (bands.x * galaxyPalette(uSurgeRingHue.x) + bands.y * galaxyPalette(uSurgeRingHue.y)
    + bands.z * galaxyPalette(uSurgeRingHue.z)) / max(bands.x + bands.y + bands.z, 1e-4);
}
`;

export const STAR_VERTEX = /* glsl */ `
uniform float uRotation;
uniform float uDrift;
uniform float uTime;
uniform float uScale;
uniform float uMinSize;
uniform float uMaxSize;
uniform float uGain;
uniform float uSaturation;
uniform float uHueShift;
uniform float uHueWave;
uniform float uHueWaveTime;
uniform float uTwinkle;
uniform float uRadius;
uniform float uSurgeStar;
uniform float uSurgeGlow;
uniform float uSurgeLift;
attribute vec4 aStar;
attribute vec3 aKinematics;
varying vec3 vColor;
varying float vSharp;
${PALETTE}
${SURGE_RINGS}
void main() {
  float radius = length(position.xz) / uRadius;
  // A passing SURGE ring is a spherical shell, so halo stars above the disk light up with it.
  float ring = 0.0;
  vec3 ringColor = vec3(1.0);
  if (uSurgeRingGain.x + uSurgeRingGain.y + uSurgeRingGain.z > 0.0) {
    vec3 bands = galaxySurgeBands(position.xz * (length(position) / max(length(position.xz), 0.001)) / uRadius, 0.0);
    ring = bands.x + bands.y + bands.z;
    ringColor = galaxySurgeRingColor(bands);
  }

  float angle = uRotation + uDrift * aKinematics.x;
  float c = cos(angle);
  float s = sin(angle);
  vec3 rotated = vec3(position.x * c - position.z * s, position.y + uSurgeLift * ring, position.x * s + position.z * c);
  vec4 viewPosition = modelViewMatrix * vec4(rotated, 1.0);
  gl_Position = projectionMatrix * viewPosition;

  float size = aStar.x * (1.0 + 0.3 * min(ring, 1.0)) * uScale / max(1.0, -viewPosition.z);
  float shown = clamp(size, uMinSize, uMaxSize);
  // Stars smaller than the minimum sprite keep their energy instead of popping.
  float conserve = min(1.0, size / uMinSize);
  gl_PointSize = shown;
  vSharp = smoothstep(uMinSize, uMinSize * 3.0, shown);

  float wave = sin(6.2831853 * (radius * 1.6 - uHueWaveTime) + aStar.y * 0.9);
  vec3 hue = galaxyPalette(aStar.z + aStar.w * (uHueShift + uHueWave * wave));
  float twinkle = 1.0 + uTwinkle * sin(uTime * (0.7 + 2.3 * fract(aStar.y * 7.31)) + aStar.y * 81.7);
  vec3 tint = mix(galaxyTint(hue, aKinematics.z * uSaturation), galaxyTint(ringColor, uSaturation), min(1.0, ring) * 0.45);
  // Stars flare as a ring crosses them, and the inner arms stay lit while the core is awake.
  float surge = 1.0 + uSurgeStar * ring + uSurgeGlow * exp(-radius / 0.2);
  vColor = tint * (aKinematics.y * conserve * conserve * twinkle * uGain * surge);
}
`;

export const STAR_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vSharp;
void main() {
  vec2 point = gl_PointCoord * 2.0 - 1.0;
  float squared = dot(point, point);
  if (squared > 1.0) discard;
  float edge = 1.0 - squared;
  // Tiny sprites stay broad so they do not shimmer; larger ones gain a tight core and faint halo.
  float core = exp(-squared * mix(1.8, 9.0, vSharp));
  float halo = edge * edge * 0.14 * vSharp;
  gl_FragColor = vec4(vColor * (core + halo) * min(1.0, edge * 4.0), 1.0);
}
`;

export const BACKDROP_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uPixelScale;
uniform float uGain;
uniform float uSaturation;
uniform float uTwinkle;
attribute vec4 aStar;
varying vec3 vColor;
varying float vSharp;
${PALETTE}
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aStar.x * uPixelScale;
  vSharp = smoothstep(1.2, 3.0, aStar.x);
  float twinkle = 1.0 + uTwinkle * sin(uTime * (0.5 + 1.9 * aStar.y) + aStar.y * 81.7);
  vColor = galaxyTint(galaxyPalette(aStar.z), 0.34 * uSaturation) * (aStar.w * twinkle * uGain);
}
`;

export const MIST_VERTEX = /* glsl */ `
uniform float uRotation;
uniform float uRadius;
uniform float uHeight;
uniform float uWarp;
uniform float uLopsidedness;
varying vec2 vPlane;
void main() {
  // The mesh is authored in the co-rotating frame, so the same warp as the stars applies.
  vec2 plane = position.xz;
  float squared = dot(plane, plane);
  float radius = sqrt(squared);
  float lift = uWarp * squared * sin(atan(plane.y, plane.x) - 0.9) * smoothstep(0.3, 1.0, radius);
  vPlane = plane;
  plane.x += uLopsidedness * squared;
  float c = cos(uRotation);
  float s = sin(uRotation);
  vec3 world = vec3(plane.x * c - plane.y * s, lift + uHeight, plane.x * s + plane.y * c) * uRadius;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
}
`;

export const MIST_FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec4 uArmShape[4];
uniform vec4 uArmExtent[4];
uniform float uArmWobblePhase[4];
uniform vec2 uLayerOffset;
uniform float uLayerGain;
uniform float uCore;
uniform float uCoreGain;
uniform float uBarAngle;
uniform vec2 uBarSize;
uniform float uGain;
uniform float uSaturation;
uniform float uHueShift;
uniform float uHueWave;
uniform float uHueWaveTime;
uniform float uSurgeMist;
uniform float uSurgeGlow;
uniform float uSurgeCharge;
uniform float uSurgeFilaments;
uniform float uSurgeFilamentReach;
uniform float uSurgeFilamentFlow;
uniform float uSurgeTime;
varying vec2 vPlane;
${PALETTE}
${SURGE_RINGS}
float galaxyHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

// Value noise that repeats every period cells along x, so it can wrap around the core.
float galaxyNoise(vec2 point, float period) {
  vec2 cell = floor(point);
  vec2 local = point - cell;
  vec2 blend = local * local * local * (local * (local * 6.0 - 15.0) + 10.0);
  float left = mod(cell.x, period);
  float right = mod(cell.x + 1.0, period);
  return mix(
    mix(galaxyHash(vec2(left, cell.y)), galaxyHash(vec2(right, cell.y)), blend.x),
    mix(galaxyHash(vec2(left, cell.y + 1.0)), galaxyHash(vec2(right, cell.y + 1.0)), blend.x),
    blend.y);
}

float galaxyFbm(vec2 point, float period) {
  float value = 0.6 * galaxyNoise(point, period) + 0.28 * galaxyNoise(point * 2.0 + vec2(3.0, 1.7), period * 2.0);
#ifdef GALAXY_FILAMENT_DETAIL
  return value + 0.12 * galaxyNoise(point * 4.0 + vec2(5.0, 9.2), period * 4.0);
#else
  return value + 0.06;
#endif
}

// SURGE plasma: bolts along the level lines of noise in log-polar space. The noise varies quickly
// around the core and slowly outward, so the lines run radially; a jagged sideways shift that
// streams outward makes them fork, rejoin and writhe smoothly instead of flickering.
vec3 galaxyPlasma(float theta, float radius) {
  float around = theta / 6.2831853;
  float depth = log(max(radius, 0.003));
  float flow = uSurgeTime * uSurgeFilamentFlow;
  vec2 slice = uLayerOffset * 9.0;
  float jag = galaxyFbm(vec2(around * 4.0, depth * 2.6 - flow * 1.6) + slice.yx, 4.0) - 0.5;
  float trunk = abs(galaxyFbm(vec2(around * 9.0 + jag * 2.4, depth * 0.3 - flow * 0.25 + slice.x), 9.0) - 0.5);
  float twig = abs(galaxyFbm(vec2(around * 18.0 + jag * 5.5 + 4.0, depth * 0.8 - flow * 0.5 + slice.y), 18.0) - 0.5);
  // Only some sectors are alive at a time, and they drift around the core.
  float alive = smoothstep(0.36, 0.62, galaxyNoise(vec2(around * 5.0 + slice.x, flow * 0.9 + slice.y), 5.0));
  float stem = 0.02 / (trunk + 0.02);
  float branch = 0.014 / (twig + 0.014);
  float halo = 0.09 / (trunk + 0.09);
  float arcs = stem * stem + 0.5 * branch * branch * (0.25 + 0.75 * stem) + 0.12 * halo * halo;
  float mask = (1.0 - smoothstep(uSurgeFilamentReach * 0.45, uSurgeFilamentReach, radius)) * smoothstep(0.006, 0.035, radius);
  float heat = 0.4 + 0.6 * exp(-radius / (uSurgeFilamentReach * 0.4));
  vec3 tone = galaxyPalette(0.02 + 0.55 * galaxyNoise(vec2(around * 3.0, depth * 0.7 - flow * 0.3) + slice, 3.0));
  return (galaxyTint(tone, uSaturation) * arcs + vec3(0.9, 0.95, 1.0) * stem * stem * stem * stem * 0.7) * (alive * mask * heat);
}

void main() {
  float rawRadius = length(vPlane);
  if (rawRadius > 1.16) discard;

  // Large-scale warping bends the arms and the disk edge away from clean curves.
  vec4 broad = texture2D(uNoise, vPlane * 0.42 + uLayerOffset);
  vec2 warped = vPlane + (broad.rg - 0.5) * 0.11;
  float radius = length(warped);
  float theta = atan(warped.y, warped.x);
  vec4 detail = texture2D(uNoise, vPlane * 1.35 + uLayerOffset.yx);
  vec4 fine = texture2D(uNoise, vPlane * 3.4 - uLayerOffset);

  float arms = 0.0;
  float lanes = 0.0;
  float armTint = 0.0;
  for (int index = 0; index < 4; index++) {
    vec4 shape = uArmShape[index];
    vec4 extent = uArmExtent[index];
    float s = log(max(radius, 0.001) / extent.x);
    float center = shape.x + shape.y * s + extent.z * sin(extent.w * s + uArmWobblePhase[index]);
    float delta = theta - center;
    delta -= 6.2831853 * floor(delta / 6.2831853 + 0.5);
    // Signed distance across the arm in arm widths; positive is the inner, dusty edge.
    float across = delta * radius * inversesqrt(1.0 + shape.y * shape.y) / (shape.w * (0.4 + 0.9 * radius));
    float envelope = smoothstep(extent.x * 0.8, extent.x * 1.25, radius) * (1.0 - smoothstep(extent.y * 0.8, extent.y * 1.03, radius));
    float profile = shape.z * envelope * exp(-across * across * 0.5);
    arms += profile;
    armTint += profile * float(index);
    lanes += shape.z * envelope * exp(-(across - 0.85) * (across - 0.85) * 2.6);
  }

  // Streaks that follow the average spiral direction between and inside the arms.
  float spiral = log(max(radius, 0.02));
  float filaments = textureLod(uNoise, vec2((theta - 3.4 * spiral) * 0.6366198, spiral * 0.55) + uLayerOffset, 0.0).a;

  float edge = 1.0 - smoothstep(0.82, 1.12, radius + (broad.b - 0.5) * 0.16);
  float disk = exp(-radius / 0.3);
  float clumps = 0.25 + 1.5 * detail.r * (0.35 + 0.65 * filaments) + 0.5 * (fine.g - 0.5);
  float density = 0.16 * disk * (0.6 + 0.8 * filaments);
  density += arms * exp(-radius / 0.75) * max(0.0, clumps) * 0.5;
  density *= 1.0 - 0.8 * clamp(lanes * (0.35 + 1.1 * detail.b), 0.0, 1.0);
  density *= edge;

  float wave = sin(6.2831853 * (radius * 1.6 - uHueWaveTime));
  float hue = 0.38 * (1.0 - radius) + 0.03 * armTint / max(arms, 0.001) + (detail.g - 0.5) * 0.22
    + uHueShift + uHueWave * wave;
  vec3 color = galaxyPalette(hue);
  // Pink and magenta emission knots inside the arms.
  float knots = smoothstep(0.42, 0.9, fine.r * 0.45 + detail.a * 0.7) * clamp(arms, 0.0, 1.0);
  color = mix(color, galaxyPalette(0.5 + 0.12 * fine.b), knots * 0.7);
  density *= 1.0 + 1.1 * knots;
  // The old inner disk is warm.
  color = mix(color, vec3(1.0, 0.72, 0.42), exp(-radius / 0.1) * 0.8);

  // SURGE: rings light the mist they cross, and the inner disk takes on the charged core's color.
  vec3 bands = vec3(0.0);
  if (uSurgeRingGain.x + uSurgeRingGain.y + uSurgeRingGain.z > 0.0) bands = galaxySurgeBands(vPlane, (broad.b - 0.5) * 0.05);
  float ring = bands.x + bands.y + bands.z;
  vec3 ringColor = galaxySurgeRingColor(bands);
  color = mix(color, galaxyPalette(0.52 + 0.3 * sin(uSurgeTime * 1.1) + radius), uSurgeCharge * exp(-radius / 0.16) * 0.55);
  color = mix(color, ringColor, min(1.0, ring) * 0.5);
  density *= 1.0 + uSurgeMist * ring + uSurgeGlow * exp(-radius / 0.3);
  vec3 light = galaxyTint(color, uSaturation) * density * uLayerGain;
  // The fronts stay faintly visible between the arms.
  light += galaxyTint(ringColor, uSaturation) * (ring * ring * edge * uSurgeMist * 0.035 * uLayerGain);
  if (uSurgeFilaments > 0.0 && radius < uSurgeFilamentReach) light += galaxyPlasma(theta, radius) * (uSurgeFilaments * uLayerGain);

  // Nucleus and bar, on the central layer only.
  vec2 barPoint = vec2(cos(uBarAngle) * warped.x + sin(uBarAngle) * warped.y, -sin(uBarAngle) * warped.x + cos(uBarAngle) * warped.y) / uBarSize;
  float bar = exp(-dot(barPoint, barPoint) * 0.9);
  float nucleus = 2.6 * exp(-radius * radius / 0.0011) + 0.9 * exp(-radius / 0.045);
  vec3 coreColor = mix(vec3(1.0, 0.56, 0.3), vec3(1.0, 0.92, 0.8), clamp(nucleus * 0.5, 0.0, 1.0));
  light += uCore * uCoreGain * (galaxyTint(coreColor, 0.45 + 0.55 * uSaturation) * nucleus
    + galaxyTint(vec3(1.0, 0.5, 0.4), uSaturation) * bar * 0.32);

  gl_FragColor = vec4(light * uGain, 1.0);
}
`;

export const BULGE_VERTEX = /* glsl */ `
uniform float uSize;
uniform float uFlatten;
varying vec2 vPoint;
void main() {
  vPoint = position.xy;
  vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  // Billboard flattened along the projected disk normal, like an oblate bulge.
  vec2 normal = (modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy;
  normal = normalize(normal + vec2(0.0, 1e-5));
  vec2 major = vec2(normal.y, -normal.x);
  center.xy += (major * position.x + normal * position.y * uFlatten) * uSize;
  gl_Position = projectionMatrix * center;
}
`;

export const BULGE_FRAGMENT = /* glsl */ `
uniform float uGain;
uniform float uSaturation;
uniform float uHueShift;
uniform float uSurgeCharge;
uniform float uSurgeFlash;
uniform float uSurgeTime;
varying vec2 vPoint;
${PALETTE}
void main() {
  float reach = length(vPoint);
  if (reach > 1.0) discard;
  float fade = 1.0 - smoothstep(0.55, 1.0, reach);
  float inner = exp(-reach * reach * 150.0);
  float body = exp(-reach * 8.5);
  float outer = exp(-reach * 3.0);
  vec3 fringe = galaxyPalette(0.56 + uHueShift);
  vec3 color = vec3(1.0, 0.95, 0.86) * inner * 1.5
    + galaxyTint(vec3(1.0, 0.66, 0.3), 0.4 + 0.6 * uSaturation) * body * 0.55
    + galaxyTint(fringe, uSaturation) * outer * 0.1;
  // SURGE: an overloaded corona whose soft lobes turn slowly while its color runs through the palette.
  float around = atan(vPoint.y, vPoint.x);
  float lobes = 0.7 + 0.3 * sin(around * 7.0 + uSurgeTime * 2.3) * sin(around * 3.0 - uSurgeTime * 1.7);
  float shell = (reach - 0.13 - 0.1 * uSurgeFlash) / 0.11;
  float corona = uSurgeCharge * (exp(-shell * shell) * lobes * 0.8 + outer * 0.3);
  color += galaxyTint(galaxyPalette(0.05 + uSurgeTime * 0.21 + reach * 0.5), uSaturation) * corona;
  gl_FragColor = vec4(color * fade * uGain, 1.0);
}
`;

// SURGE beams: instanced ribbons from the core that always face the camera.
export const BEAM_VERTEX = /* glsl */ `
uniform float uRotation;
uniform float uRadius;
uniform float uSurgeTime;
uniform float uBeamReach;
uniform float uBeamSweep;
attribute vec4 aBeam;
attribute vec4 aBeamLook;
varying vec2 vBeam;
varying vec4 vBeamLook;
void main() {
  // aBeam: azimuth, tilt out of the disk, length, width. aBeamLook: hue, seed, sweep rate, intensity.
  float azimuth = aBeam.x + uRotation + aBeamLook.z * uBeamSweep * uSurgeTime;
  vec3 direction = vec3(cos(azimuth) * cos(aBeam.y), sin(aBeam.y), sin(azimuth) * cos(aBeam.y));
  // Beams reach full length one after another rather than all at once.
  float reach = smoothstep(0.0, 1.0, clamp(uBeamReach * 1.4 - 0.4 * aBeamLook.y, 0.0, 1.0));
  vec3 origin = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 axis = (modelViewMatrix * vec4(direction, 0.0)).xyz;
  vec3 center = origin + axis * (aBeam.z * uRadius * reach * position.x);
  vec3 side = normalize(cross(axis, center));
  center += side * (position.y * aBeam.w * uRadius * (0.3 + 0.7 * pow(position.x, 0.6)));
  gl_Position = projectionMatrix * vec4(center, 1.0);
  vBeam = position.xy;
  vBeamLook = aBeamLook;
}
`;

export const BEAM_FRAGMENT = /* glsl */ `
uniform float uGain;
uniform float uSaturation;
uniform float uSurgeTime;
varying vec2 vBeam;
varying vec4 vBeamLook;
${PALETTE}
void main() {
  float across = vBeam.y * vBeam.y;
  // A hot thread inside a wide colored shaft.
  float core = exp(-across * 90.0);
  float glow = exp(-across * 5.0) * (1.0 - smoothstep(0.4, 1.0, across));
  // Light thins with distance while pulses of energy travel outward along the shaft.
  float falloff = pow(1.0 - vBeam.x, 1.4) * smoothstep(0.0, 0.05, vBeam.x);
  float pulse = 0.72 + 0.28 * sin(vBeam.x * 16.0 - uSurgeTime * 7.0 + vBeamLook.y * 40.0);
  float breath = 0.85 + 0.15 * sin(uSurgeTime * 3.1 + vBeamLook.y * 17.0);
  vec3 color = galaxyTint(galaxyPalette(vBeamLook.x + vBeam.x * 0.12), uSaturation);
  vec3 light = color * glow * 0.55 + mix(color, vec3(1.0), 0.5) * core * 0.9;
  gl_FragColor = vec4(light * (falloff * pulse * breath * vBeamLook.w * uGain), 1.0);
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
uniform float uSaturation;
uniform float uAspect;
varying vec2 vUv;
void main() {
  vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
  float falloff = dot(centered, centered);
  // Faint deep-space tint so the background is not pure black.
  vec3 space = mix(vec3(0.0012, 0.0011, 0.003), vec3(0.0022, 0.0012, 0.0055), uSaturation) * exp(-falloff * 1.4);
  vec3 color = (texture2D(uScene, vUv).rgb + space) * uExposure;
  // Filmic shoulder: dense regions roll off toward white instead of clipping each channel.
  float peak = max(color.r, max(color.g, color.b));
  vec3 preserved = color * ((1.0 - exp(-peak)) / max(peak, 1e-4));
  vec3 mapped = mix(clamp(color, 0.0, 1.0), mix(preserved, 1.0 - exp(-color), 0.4), uToneMap);
  mapped *= 1.0 - 0.22 * smoothstep(0.25, 1.1, falloff);
  mapped = pow(mapped, vec3(1.0 / 2.2));
  // Dither removes banding from the smooth mist gradients.
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(mapped + (grain - 0.5) / 255.0, 1.0);
}
`;
