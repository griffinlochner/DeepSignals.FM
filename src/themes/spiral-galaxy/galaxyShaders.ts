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
attribute vec4 aStar;
attribute vec3 aKinematics;
varying vec3 vColor;
varying float vSharp;
${PALETTE}
void main() {
  float angle = uRotation + uDrift * aKinematics.x;
  float c = cos(angle);
  float s = sin(angle);
  vec3 rotated = vec3(position.x * c - position.z * s, position.y, position.x * s + position.z * c);
  vec4 viewPosition = modelViewMatrix * vec4(rotated, 1.0);
  gl_Position = projectionMatrix * viewPosition;

  float size = aStar.x * uScale / max(1.0, -viewPosition.z);
  float shown = clamp(size, uMinSize, uMaxSize);
  // Stars smaller than the minimum sprite keep their energy instead of popping.
  float conserve = min(1.0, size / uMinSize);
  gl_PointSize = shown;
  vSharp = smoothstep(uMinSize, uMinSize * 3.0, shown);

  float radius = length(position.xz) / uRadius;
  float wave = sin(6.2831853 * (radius * 1.6 - uHueWaveTime) + aStar.y * 0.9);
  vec3 hue = galaxyPalette(aStar.z + aStar.w * (uHueShift + uHueWave * wave));
  float twinkle = 1.0 + uTwinkle * sin(uTime * (0.7 + 2.3 * fract(aStar.y * 7.31)) + aStar.y * 81.7);
  vColor = galaxyTint(hue, aKinematics.z * uSaturation) * (aKinematics.y * conserve * conserve * twinkle * uGain);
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
varying vec2 vPlane;
${PALETTE}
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
  vec3 light = galaxyTint(color, uSaturation) * density * uLayerGain;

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
  gl_FragColor = vec4(color * fade * uGain, 1.0);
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
