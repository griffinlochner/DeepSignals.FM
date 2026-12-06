import { RAPIDS_FLORA, RAPIDS_RIVER } from "./mycelialRapidsConfig";
import { ARCHES, COMMON, OBJECTS, TEXTURES, glsl } from "./mycelialRapidsShaders";

// A lathe. position.x: 0 to 1 around the axis. position.y: 0 to 1 along the profile (stem, gills, cap).
// aPlace: colony's place in the span, colony's layout slot, offsets from the colony's centre along the
// river and away from it. aShape: height, cap radius / height, dome, palette offset. aSite.z: lean, w: seed.
// The colony's side, shore offset and scale come from the layout, which keeps the caps apart.
export const MUSHROOM_VERTEX = /* glsl */ `
${COMMON}
${OBJECTS}
const float STEM_END = 0.4;
const float GILL_END = 0.6;
attribute vec4 aPlace;
attribute vec4 aShape;
attribute vec4 aSite;
varying vec3 vPos;
varying vec3 vNormal;
varying float vPart;
varying float vAngle;
varying float vHue;
varying float vSeed;
varying float vS;
varying float vE;
varying float vH;
varying float vGlow;

// Radius and height of the outline: a stem with a flared foot, the gills running out under the cap, then
// the dome from its rim to its top.
vec2 profile(float t, float height, float capRadius, float capHeight) {
  float rim = height - capHeight;
  float stemTop = rim + 0.2 * capHeight;
  float stemRadius = 0.05 * height + 0.07 * capRadius;
  if (t < STEM_END) {
    float u = t / STEM_END;
    return vec2(stemRadius * (1.0 + 0.9 * exp(-7.0 * u)) * (1.0 - 0.3 * u), stemTop * u);
  }
  if (t < GILL_END) {
    float u = (t - STEM_END) / (GILL_END - STEM_END);
    return vec2(mix(0.7 * stemRadius, capRadius, u), mix(stemTop, rim, u * u));
  }
  float a = (t - GILL_END) / (1.0 - GILL_END) * 1.5708;
  return vec2(capRadius * cos(a), rim + capHeight * sin(a));
}

void main() {
  float dc;
  float sc = objectAhead(aPlace.x, dc);
  float lap = lapOf(dc, aPlace.x);
  vec4 place = layoutAt(aPlace.y, lap);
  if (place.z < 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 seed = vec2(aPlace.y, lap);
  float side = place.x;
  // The whole colony grows or shrinks together, so its mushrooms keep their distances.
  float grow = place.z;
  float s = sc + aPlace.z * grow;
  float d = dc + aPlace.z * grow;
  float height = aShape.x * grow;
  float capRadius = height * aShape.y;
  float capHeight = min(capRadius * (0.3 + 0.9 * aShape.z), 0.6 * height);
  float e = place.y + aPlace.w * grow;
  float t = position.y;
  float theta = TAU * position.x;
  vec2 here = profile(t, height, capRadius, capHeight);
  vec2 tangent = profile(min(t + 0.02, 1.0), height, capRadius, capHeight) - profile(max(t - 0.02, 0.0), height, capRadius, capHeight);
  vec2 outward = normalize(vec2(tangent.y, -tangent.x) + vec2(1e-5, 0.0));
  // The rim ripples, and the cap swells and settles as it breathes.
  float cap = smoothstep(STEM_END, GILL_END, t);
  float radius = here.x * (1.0 + 0.06 * sin(5.0 * theta + 40.0 * aSite.w) * cap * (1.0 - smoothstep(GILL_END, 0.85, t)))
    * (1.0 + 0.03 * sin(TAU * (uFlow + aSite.w)) * cap);
  vec3 local = vec3(cos(theta) * radius, here.y, sin(theta) * radius);
  float yaw = TAU * hash21(seed + 3.1 + aSite.w);
  local.xz += vec2(cos(yaw), sin(yaw)) * aSite.z * here.y * here.y / height;
  vec3 center = pathOffset(s);
  float ground = terrainHeight(d, e, side);
  vec3 p = vec3(center.x + side * (halfWidth(d, side) + e), center.y - EYE + ground - 0.04 * height, -s) + local;
  vPos = p;
  vNormal = vec3(cos(theta) * outward.x, outward.y, sin(theta) * outward.x);
  vPart = t;
  vAngle = position.x;
  vHue = zoneHue(d) + aShape.w + 0.31 * lap;
  vSeed = 37.0 * aSite.w;
  vS = s;
  vE = e;
  vH = ground + here.y;
  // Each mushroom glows to its own slow rhythm and flares as a pulse of the network passes under it.
  vGlow = 0.2 * sin(TAU * (2.0 * uFlow + 7.0 * aSite.w)) + 1.6 * networkPulse(d, e);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const MUSHROOM_FRAGMENT = /* glsl */ `
${COMMON}
const float STEM_END = 0.4;
const float GILL_END = 0.6;
const float GILLS = 36.0;
varying vec3 vPos;
varying vec3 vNormal;
varying float vPart;
varying float vAngle;
varying float vHue;
varying float vSeed;
varying float vS;
varying float vE;
varying float vH;
varying float vGlow;
void main() {
  float dist = length(vPos);
  vec3 normal = normalize(vNormal);
  float rim = pow(1.0 - abs(dot(normal, vPos / dist)), 2.5);
  float level = (0.55 + 0.9 * uMids + 0.6 * uPulse + vGlow + 3.0 * surgeFlare(vS, vE)) * uGain;
  vec3 tone = glowPalette(vHue);
  vec3 warm = glowPalette(vHue + 0.17);
  // Radial gill lines, settling to their average once they are finer than a pixel.
  float lines = 0.5 + 0.5 * cos(TAU * GILLS * vAngle);
  lines = mix(lines, 0.5, smoothstep(0.25, 0.9, GILLS * fwidth(vAngle)));
  vec3 color = vec3(0.004, 0.003, 0.009);
  if (vPart < STEM_END) {
    // A pale stem, lit from the gills above it.
    float u = vPart / STEM_END;
    float fibres = 0.75 + 0.25 * cos(TAU * 9.0 * vAngle);
    color += mix(tone, vec3(0.7, 0.9, 1.0), 0.4) * (0.05 + 0.55 * u * u) * fibres * level + tone * rim * 0.25 * level;
  } else if (vPart < GILL_END) {
    float u = (vPart - STEM_END) / (GILL_END - STEM_END);
    color += mix(warm, vec3(1.0), 0.25) * (0.3 + 1.2 * pow(lines, 0.7)) * (0.45 + 0.55 * u) * level;
  } else {
    // The cap: a bright translucent rim, the gills showing through it, and scattered luminous spots.
    float u = (vPart - GILL_END) / (1.0 - GILL_END);
    vec2 g = vec2(9.0 * vAngle, 4.0 * u);
    vec2 id = floor(g);
    float spots = step(0.5, hash21(vec2(mod(id.x, 9.0), id.y) + vSeed)) * (1.0 - smoothstep(0.1, 0.32, length(g - id - 0.5)));
    color += tone * (0.06 + 0.4 * lines * (1.0 - u) + 1.1 * exp(-9.0 * u) + 0.4 * rim) * level + warm * spots * 0.7 * level;
  }
  gl_FragColor = vec4(withFog(color, vPos, vH), 1.0);
}
`;

// A tube. position.x: 0 to 1 around it. position.y: 0 to 1 along it.
// aPlace: place in the span, id, kind (0 trunk, 1 root arch over the river, 2 root reaching into the water),
// size. aShape: shore offset, bend, seed, and a trunk's layout slot or the height of a root's arc.
// A trunk's side, shore offset and height come from the layout, which keeps it clear of the mushrooms.
export const LIMB_VERTEX = /* glsl */ `
${COMMON}
${OBJECTS}
${ARCHES}
attribute vec4 aPlace;
attribute vec4 aShape;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vLength;
varying float vSeed;
varying float vD;
varying float vS;
varying float vE;
varying float vH;

float gKind;
float gSize;
float gD;
float gSide;
float gShore;
float gE;
float gGround;
float gHeight;
float gBend;
float gSeed;
vec4 gArch;

// Centerline of the limb at t and its radius there. x: across the river, y: above the calm water,
// z: along the river.
vec3 limb(float t, out float radius) {
  if (gKind < 0.5) {
    // A trunk with a flared foot that leans out over the river as it climbs.
    radius = gSize * (1.0 - 0.72 * t);
    vec3 p = vec3(gSide * (gShore + gE - gBend * gHeight * t * t), gGround - 0.6 + gHeight * t, 0.0);
    p.xz += vec2(sin(7.0 * t + gSeed), cos(5.0 * t + 2.0 * gSeed)) * 0.03 * gHeight * t;
    return p;
  }
  if (gKind < 1.5) {
    radius = archRadius(t, gArch) * gSize;
    return archPoint(t, gD, gArch);
  }
  // A root that loops over the bank and dives into the water.
  radius = gSize * (1.0 - 0.55 * t);
  float arc = sin(3.14159 * t);
  return vec3(gSide * (gShore + mix(gE, -1.4, t)), mix(gGround - 0.2, -0.7, t) + gHeight * arc, gBend * arc);
}

void main() {
  float d;
  float s = objectAhead(aPlace.x, d);
  float lap = lapOf(d, aPlace.x);
  vec2 seed = vec2(aPlace.y, lap);
  gKind = aPlace.z;
  gSize = aPlace.w;
  gD = d;
  gSeed = TAU * aShape.z;
  gSide = hash21(seed) < 0.5 ? -1.0 : 1.0;
  gE = aShape.x;
  gHeight = aShape.w;
  if (gKind < 0.5) {
    vec4 place = layoutAt(aShape.w, lap);
    if (place.z < 0.01) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    gSide = place.x;
    gE = place.y;
    gHeight = place.w;
  }
  gShore = halfWidth(d, gSide);
  gGround = terrainHeight(d, gE, gSide);
  gBend = aShape.y;
  gArch = archShape(aPlace.y, lap);

  float t = position.y;
  float theta = TAU * position.x;
  float radius;
  float unused;
  vec3 c = limb(t, radius);
  vec3 tangent = normalize(limb(min(t + 0.02, 1.0), unused) - limb(max(t - 0.02, 0.0), unused));
  vec3 n1 = normalize(cross(tangent, vec3(0.0, 0.0, 1.0)));
  vec3 n2 = cross(tangent, n1);
  vec3 ring = cos(theta) * n1 + sin(theta) * n2;
  // Twisting flutes along the limb, and buttress roots at the foot of a trunk.
  float flute = 1.0 + 0.12 * sin(3.0 * theta + 9.0 * t + gSeed);
  if (gKind < 0.5) flute += 1.5 * exp(-10.0 * t) * (0.55 + 0.45 * sin(4.0 * theta + gSeed));
  vec3 p = pathOffset(s) + vec3(c.x, c.y - EYE, c.z) + ring * radius * flute;
  vPos = p;
  vNormal = ring;
  vUv = vec2(position.x, t);
  vLength = gKind < 0.5 ? gHeight : gKind < 1.5 ? 2.0 * (WIDTH + ARCH_REACH) : 10.0;
  vSeed = aShape.z;
  vD = d;
  vS = s;
  vE = gKind < 0.5 ? gE : max(abs(c.x) - gShore, 0.0);
  vH = c.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const LIMB_FRAGMENT = /* glsl */ `
${COMMON}
${TEXTURES}
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vLength;
varying float vSeed;
varying float vD;
varying float vS;
varying float vE;
varying float vH;
void main() {
  vec3 normal = normalize(vNormal);
  float hue = zoneHue(vD);
  float flare = surgeFlare(vS, vE);
  vec4 tex = texture2D(uVeins, vec2(2.0 * vUv.x + 0.02 * vUv.y * vLength, vUv.y * vLength / 14.0 + vSeed));
  // Twisted bark, moss on the upper faces and the river's light on the undersides.
  float ridges = 0.5 + 0.5 * sin(TAU * (6.0 * vUv.x + 0.08 * vUv.y * vLength));
  vec3 color = vec3(0.007, 0.005, 0.009) * (0.5 + 0.7 * ridges);
  float moss = smoothstep(0.1, 0.7, normal.y + 0.5 * tex.b - 0.2);
  color += vec3(0.008, 0.042, 0.012) * moss * (0.6 + 0.8 * uEnergy) * uGain;
  color += glowPalette(hue + 0.05) * max(-normal.y, 0.0) * exp(-max(vH, 0.0) / 9.0) * (0.05 + 0.18 * uEnergy + 0.3 * flare) * uGain;
  // Mycelium in the cracks of the bark: patches that awaken with the music, with light climbing through them.
  float climbing = pow(0.5 + 0.5 * sin(TAU * (2.0 * vUv.y - uNet + vSeed)), 4.0);
  vec2 net = mycelium(tex, vD, vE, flare);
  color += glowPalette(hue + 0.38) * net.x * (0.5 + 0.9 * climbing) * 1.3 * uGain;
  color += glowPalette(hue + 0.02) * net.y * 0.2 * uGain;
  gl_FragColor = vec4(withFog(color, vPos, vH), 1.0);
}
`;

// A blade. position.x: -1 to 1 across it. position.y: 0 to 1 from root to tip.
// aPlace: plant's place in the span, plant id, yaw, length. aShape: kind (0 fern, 1 broad split leaf,
// 2 glowing grass), tilt, curl, palette offset.
export const FOLIAGE_VERTEX = /* glsl */ `
${COMMON}
${OBJECTS}
const float FOLIAGE_RANGE = ${glsl(RAPIDS_FLORA.foliageRange)};
attribute vec4 aPlace;
attribute vec4 aShape;
varying vec3 vPos;
varying vec2 vUv;
varying float vKind;
varying float vHue;
varying float vS;
varying float vE;
varying float vH;
varying float vGlow;
void main() {
  float d;
  float s = objectAhead(aPlace.x, d);
  float lap = lapOf(d, aPlace.x);
  vec2 seed = vec2(aPlace.y, lap);
  float side = hash21(seed) < 0.5 ? -1.0 : 1.0;
  float reach = hash21(seed + 17.7);
  float e = 0.4 + reach * reach * FOLIAGE_RANGE;
  float kind = aShape.x;
  // Plants further from the water are larger, so the jungle thickens behind the bank.
  float size = aPlace.w * (0.8 + 0.5 * hash21(seed + 6.1)) * (1.0 + 1.2 * smoothstep(8.0, 26.0, e));
  float t = position.y;
  float sway = sin(TAU * (uSway + aShape.w + 0.16 * aPlace.z));
  float yaw = aPlace.z + 0.05 * sway;
  // The blade leaves the root steeply and droops toward its tip.
  float lift = aShape.y - (aShape.z + 0.07 * sway) * t;
  float width = kind < 0.5 ? 0.02 + 0.2 * (1.0 - 0.8 * t)
    : kind < 1.5 ? 0.42 * pow(max(sin(3.14159 * min(1.02 * t + 0.02, 1.0)), 0.0), 0.55) * (1.0 - 0.35 * t)
    : 0.035 * (1.0 - 0.9 * t);
  vec3 out3 = vec3(cos(yaw), 0.0, sin(yaw));
  vec3 across = vec3(-out3.z, 0.0, out3.x);
  vec3 local = size * (out3 * (t * cos(lift)) + vec3(0.0, t * sin(lift), 0.0) + across * (position.x * width));
  // Broad leaves fold up along the midrib.
  local.y += size * abs(position.x) * width * (kind > 0.5 && kind < 1.5 ? 0.35 : 0.1);
  vec3 center = pathOffset(s);
  float ground = terrainHeight(d, e, side);
  vec3 p = vec3(center.x + side * (halfWidth(d, side) + e), center.y - EYE + ground - 0.05, -s) + local;
  vPos = p;
  vUv = position.xy;
  vKind = kind;
  vHue = zoneHue(d) + aShape.w;
  vS = s;
  vE = e;
  vH = ground + local.y;
  vGlow = 0.8 * networkPulse(d, e);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

// Leaf outlines are cut out of the blade, so a few triangles give fronds, split leaves and veins.
export const FOLIAGE_FRAGMENT = /* glsl */ `
${COMMON}
varying vec3 vPos;
varying vec2 vUv;
varying float vKind;
varying float vHue;
varying float vS;
varying float vE;
varying float vH;
varying float vGlow;
void main() {
  float x = abs(vUv.x);
  float t = vUv.y;
  float level = (0.5 + 0.9 * uMids + 0.5 * uPulse + vGlow + 2.5 * surgeFlare(vS, vE)) * uGain;
  vec3 tone = glowPalette(vHue);
  vec3 color;
  float keep = 1.0;
  if (vKind < 0.5) {
    // Fern: leaflets slanting toward the tip either side of a bright midrib.
    keep = max(step(fract(16.0 * t - 1.6 * x), 0.6), step(x, 0.08));
    color = vec3(0.002, 0.011, 0.009) + tone * (0.08 + 0.6 * exp(-9.0 * x) + 0.45 * smoothstep(0.45, 1.0, x)) * level;
  } else if (vKind < 1.5) {
    // Broad leaf: slits from the edge, glowing veins and a rim of a second colour.
    float lobe = fract(5.0 * t + 0.6 * x);
    keep = 1.0 - step(0.8, lobe) * step(0.4, x);
    float veins = max(exp(-14.0 * x), 0.6 * pow(1.0 - abs(2.0 * fract(lobe + 0.1) - 1.0), 6.0));
    color = vec3(0.003, 0.014, 0.006) + tone * (0.05 + 0.6 * veins) * level + glowPalette(vHue + 0.3) * smoothstep(0.75, 1.0, x) * 0.8 * level;
  } else {
    color = tone * (0.08 + 1.2 * t * t) * level;
  }
  if (keep < 0.5) discard;
  gl_FragColor = vec4(withFog(color, vPos, vH), 1.0);
}
`;

// Lumpy boulders. aPlace: place in the span, id, size, squash.
export const ROCK_VERTEX = /* glsl */ `
${COMMON}
${OBJECTS}
const float LANE = ${glsl(RAPIDS_RIVER.lane)};
attribute vec4 aPlace;
varying vec3 vPos;
varying vec3 vLocal;
varying float vSeed;
varying float vD;
varying float vS;
varying float vE;
varying float vH;
void main() {
  float d;
  float s = objectAhead(aPlace.x, d);
  float lap = lapOf(d, aPlace.x);
  vec2 seed = vec2(aPlace.y, lap);
  float side = hash21(seed) < 0.5 ? -1.0 : 1.0;
  float width = halfWidth(d, side);
  float pick = hash21(seed + 1.9);
  // Some stand in the river, always outside the camera's lane; the rest line the banks.
  bool wet = hash21(seed + 8.8) < 0.3;
  float size = wet ? min(aPlace.z, 1.6) : aPlace.z;
  float e = wet ? -mix(1.0, max(width - LANE - 2.2, 1.0), pick) : -0.8 + 7.0 * pick * pick;
  vec3 dir = normalize(position);
  float seedPhase = 6.0 * hash21(seed + 4.4);
  float lumps = 1.0 + 0.24 * sin(3.1 * dir.x + seedPhase) * sin(2.7 * dir.y + 1.3 * seedPhase) * sin(3.3 * dir.z + 2.1 * seedPhase)
    + 0.1 * sin(7.0 * dir.x + 5.0 * dir.z + seedPhase);
  vec3 local = dir * lumps * size * vec3(1.0, aPlace.w, 1.0);
  float ground = e < 0.0 ? -0.1 : terrainHeight(d, e, side);
  vec3 center = pathOffset(s);
  vec3 p = vec3(center.x + side * (width + e), center.y - EYE + ground + 0.25 * size * aPlace.w, -s) + local;
  vPos = p;
  vLocal = dir * lumps;
  vSeed = seedPhase;
  vD = d;
  vS = s;
  vE = e;
  vH = ground + 0.25 * size * aPlace.w + local.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const ROCK_FRAGMENT = /* glsl */ `
${COMMON}
${TEXTURES}
varying vec3 vPos;
varying vec3 vLocal;
varying float vSeed;
varying float vD;
varying float vS;
varying float vE;
varying float vH;
void main() {
  // Faceted stone: the normal of each triangle, turned to face the viewer.
  vec3 normal = normalize(cross(dFdx(vPos), dFdy(vPos)));
  if (dot(normal, vPos) > 0.0) normal = -normal;
  float hue = zoneHue(vD);
  float flare = surgeFlare(vS, vE);
  vec4 tex = texture2D(uVeins, vec2(vLocal.x + vLocal.z, vLocal.y) * 0.3 + 0.1 * vSeed);
  vec3 color = vec3(0.006, 0.006, 0.011) * (0.5 + 0.8 * max(normal.y, 0.0));
  color += vec3(0.007, 0.04, 0.014) * smoothstep(0.3, 0.75, normal.y + 0.4 * tex.b - 0.15) * (0.6 + 0.8 * uEnergy) * uGain;
  color += glowPalette(hue + 0.05) * max(-normal.y + 0.2, 0.0) * exp(-max(vH, 0.0) / 3.0) * (0.04 + 0.15 * uEnergy + 0.3 * flare) * uGain;
  vec2 net = mycelium(tex, vD, vE, flare);
  color += (glowPalette(hue + 0.38) * net.x * 1.4 + glowPalette(hue + 0.02) * net.y * 0.15) * uGain;
  // Luminous foam where the river breaks around a rock.
  float foam = (1.0 - smoothstep(0.03, 0.35, vH)) * step(vE, 0.5);
  color += mix(vec3(0.75, 0.9, 1.0), glowPalette(hue + 0.5), 0.35) * foam * (0.3 + 0.6 * uEnergy + 0.5 * uPulse + 1.5 * flare) * uGain;
  gl_FragColor = vec4(withFog(color, vPos, vH), 1.0);
}
`;

// Faceted crystals in clusters. aPlace: cluster's place in the span, cluster id, offset from the cluster,
// size. aShape.xy: lean, z: yaw, w: palette offset.
export const CRYSTAL_VERTEX = /* glsl */ `
${COMMON}
${OBJECTS}
attribute vec4 aPlace;
attribute vec4 aShape;
varying vec3 vPos;
varying vec3 vNormal;
varying float vHeight;
varying float vHue;
varying float vS;
varying float vE;
varying float vH;
void main() {
  float d;
  float s = objectAhead(aPlace.x, d);
  float lap = lapOf(d, aPlace.x);
  vec2 seed = vec2(aPlace.y + 70.0, lap);
  float side = hash21(seed) < 0.5 ? -1.0 : 1.0;
  float reach = hash21(seed + 17.7);
  float e = 1.2 + reach * reach * 13.0 + aPlace.z;
  float yaw = aShape.z + TAU * hash21(seed + 3.1);
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 q = position * vec3(0.4 * aPlace.w, aPlace.w, 0.4 * aPlace.w);
  q.xz = vec2(cy * q.x + sy * q.z, cy * q.z - sy * q.x);
  q.xz += aShape.xy * q.y;
  vec3 center = pathOffset(s);
  float ground = terrainHeight(d, e, side);
  vec3 p = vec3(center.x + side * (halfWidth(d, side) + e), center.y - EYE + ground - 0.2 * aPlace.w, -s) + q;
  vPos = p;
  vNormal = vec3(cy * normal.x + sy * normal.z, normal.y, cy * normal.z - sy * normal.x);
  vHeight = position.y;
  vHue = zoneHue(d) + aShape.w + 0.37 * lap;
  vS = s;
  vE = e;
  vH = ground + q.y;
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
varying float vE;
varying float vH;
void main() {
  vec3 dir = normalize(vPos);
  vec3 normal = normalize(vNormal);
  // Each facet takes its own place on the palette, and edge-on facets catch a second colour.
  float fresnel = pow(max(1.0 - abs(dot(normal, dir)), 0.0), 2.0);
  float hue = vHue + 0.6 * dot(normal, vec3(0.31, 0.17, 0.23)) + 0.22 * vHeight;
  vec3 color = glowPalette(hue) * (0.1 + 0.6 * vHeight * vHeight) + mix(glowPalette(hue + 0.33), vec3(1.0), 0.3) * fresnel;
  color *= (0.3 + 0.5 * uEnergy + 0.5 * uPulse + 1.2 * networkPulse(vS + uTravel, vE) + 2.5 * surgeFlare(vS, vE)) * uGain;
  gl_FragColor = vec4(withFog(color + vec3(0.004, 0.004, 0.012), vPos, vH), 1.0);
}
`;

// Hanging strips. position.x: -1 or 1 across. position.y: 0 at the top to 1 at the tip.
// aPlace: place in the span, id, kind (0 hangs from a root arch, 1 from the canopy), length.
// aShape: where along the arch (or the shore offset), palette offset, seed, width.
export const VINE_VERTEX = /* glsl */ `
${COMMON}
${OBJECTS}
${ARCHES}
const float VINE_CLEARANCE = ${glsl(RAPIDS_FLORA.vineClearance)};
attribute vec4 aPlace;
attribute vec4 aShape;
// World units covered by one pixel at unit distance.
uniform float uPixel;
varying vec2 vUv;
varying float vLength;
varying float vHue;
varying float vSeed;
varying float vFade;
varying float vS;
varying float vE;
void main() {
  float d;
  float s = objectAhead(aPlace.x, d);
  float lap = lapOf(d, aPlace.x);
  vec3 top;
  float len = aPlace.w;
  float e;
  if (aPlace.z < 0.5) {
    // Under an arch: the vine can never reach down into the camera's way.
    vec4 arch = archShape(aPlace.y, lap);
    vec3 c = archPoint(aShape.x, d, arch);
    float under = c.y - 0.9 * archRadius(aShape.x, arch);
    len = arch.x * min(len, under - VINE_CLEARANCE);
    top = vec3(c.x, under + 0.2, c.z + 1.2 * (aShape.z - 0.5));
    e = max(abs(c.x) - WIDTH, 0.0);
  } else {
    vec2 seed = vec2(aPlace.y, lap);
    float side = hash21(seed) < 0.5 ? -1.0 : 1.0;
    e = aShape.x * (0.4 + 1.2 * hash21(seed + 2.7)) - 2.0;
    len = min(len * (0.6 + 0.8 * hash21(seed + 5.9)), 10.0) * smoothstep(0.25, 0.7, canopyAt(d));
    top = vec3(side * (halfWidth(d, side) + e), CANOPY_LOW, 0.0);
  }
  len = max(len, 0.0);
  float t = position.y;
  float phase = TAU * (uSway + aShape.z);
  vec3 p = pathOffset(s) + vec3(top.x, top.y - EYE - len * t, top.z);
  p.x += t * t * sin(phase) * (0.25 + 0.05 * len);
  p.z += t * t * sin(2.0 * phase + 1.0) * 0.2;
  // Vines never get thinner than about a pixel, so the far ones do not flicker.
  float dist = length(p);
  p.x += position.x * max(aShape.w, 1.2 * uPixel * dist) * step(0.05, len);
  vUv = position.xy;
  vLength = len;
  vHue = zoneHue(d) + aShape.y;
  vSeed = aShape.z;
  vFade = (1.0 - fogAmount(dist)) * min(1.0, aShape.w / max(1.2 * uPixel * dist, 1e-4));
  vS = s;
  vE = e;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const VINE_FRAGMENT = /* glsl */ `
${COMMON}
varying vec2 vUv;
varying float vLength;
varying float vHue;
varying float vSeed;
varying float vFade;
varying float vS;
varying float vE;
void main() {
  float core = 1.0 - vUv.x * vUv.x;
  // Beads of light slide down the tendril, which ends in a brighter tip.
  float beads = pow(0.5 + 0.5 * sin(TAU * (0.7 * vLength * vUv.y - uFlow + vSeed)), 8.0);
  float tip = smoothstep(0.85, 1.0, vUv.y);
  float level = (0.16 + 1.3 * beads * (0.4 + uMids) + 0.8 * tip * (0.5 + uPulse) + 2.0 * surgeFlare(vS, vE)) * uGain;
  gl_FragColor = vec4(glowPalette(vHue + 0.1 * vUv.y) * core * level * vFade, 1.0);
}
`;

// Filaments of mycelium strung between neighbouring colonies. position.x: -1 or 1 across.
// position.y: 0 to 1 along. aPlace: first colony's place in the span and layout slot, distance along the
// river to the second colony and its slot. aShape: height of the arc, palette offset, seed, wander.
export const STRAND_VERTEX = /* glsl */ `
${COMMON}
${OBJECTS}
attribute vec4 aPlace;
attribute vec4 aShape;
uniform float uPixel;
varying vec2 vUv;
varying float vHue;
varying float vSeed;
varying float vFade;
varying float vS;
varying float vE;
void main() {
  float d0;
  float s0 = objectAhead(aPlace.x, d0);
  float lap = lapOf(d0, aPlace.x);
  vec4 first = layoutAt(aPlace.y, lap);
  vec4 second = layoutAt(aPlace.w, lap);
  if (first.z < 0.01 || second.z < 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Side and shore offset of each end.
  vec2 a = first.xy;
  vec2 b = second.xy;
  // A filament that would have to cross the river runs down into the water instead.
  float reachAlong = aPlace.z;
  if (a.x != b.x) {
    b = vec2(a.x, -0.5);
    reachAlong *= 0.35;
  }
  float t = position.y;
  float arc = sin(3.14159 * t);
  float e = mix(a.y, b.y, t) + aShape.w * arc * sin(TAU * (1.5 * t + aShape.z));
  float s = s0 + reachAlong * t;
  float d = d0 + reachAlong * t;
  vec3 center = pathOffset(s);
  float ground = max(terrainHeight(d, e, a.x), 0.0);
  vec3 p = vec3(center.x + a.x * (halfWidth(d, a.x) + e), center.y - EYE + ground + 0.12 + aShape.x * arc, -s);
  float dist = length(p);
  p.y += position.x * max(0.035, 1.1 * uPixel * dist);
  vUv = position.xy;
  vHue = zoneHue(d) + aShape.y;
  vSeed = aShape.z;
  vFade = (1.0 - fogAmount(dist)) * min(1.0, 0.035 / max(1.1 * uPixel * dist, 1e-4));
  vS = s;
  vE = e;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

export const STRAND_FRAGMENT = /* glsl */ `
${COMMON}
varying vec2 vUv;
varying float vHue;
varying float vSeed;
varying float vFade;
varying float vS;
varying float vE;
void main() {
  float core = 1.0 - vUv.x * vUv.x;
  // Signals run along the filament from one colony to the next.
  float signal = pow(0.5 + 0.5 * sin(TAU * (2.0 * vUv.y - 2.0 * uNet + vSeed)), 8.0);
  float level = (0.2 + 0.5 * uAwake + 2.2 * signal * (0.4 + uMids) + 2.5 * surgeFlare(vS, vE)) * uGain;
  gl_FragColor = vec4(mix(glowPalette(vHue), vec3(1.0), 0.5 * signal) * core * level * vFade, 1.0);
}
`;

// Billboards. position.xy: -1 to 1. aSeed: place in the span, across (-1 to 1), height, random.
// aKind: 0 spore, 1 wisp of mist.
export const SPORE_VERTEX = /* glsl */ `
${COMMON}
attribute vec4 aSeed;
attribute float aKind;
uniform float uPixel;
// How restless the spores are.
uniform float uActive;
varying vec2 vUv;
varying float vKind;
varying float vHue;
varying float vSeed;
varying float vFade;
varying float vS;
void main() {
  // Mist rides the water downstream; spores drift more slowly. Both shares keep the wrap seamless.
  float shift = uWater * (aKind > 0.5 ? 0.5 : 0.25);
  float s = mod(aSeed.x + shift - mod(uTravel, SPAN), SPAN) - BEHIND;
  float w = TAU * aSeed.w;
  vec3 p = pathOffset(s) + vec3(aSeed.y * (aKind > 0.5 ? 0.8 * WIDTH : WIDTH + 22.0), aSeed.z - EYE, 0.0);
  float blink = 1.0;
  if (aKind < 0.5) {
    p += vec3(sin(TAU * uSway + 7.0 * w), 0.6 * sin(TAU * uFlow + 5.0 * w), cos(TAU * 2.0 * uSway + 3.0 * w)) * (0.5 + 1.2 * uActive);
    blink = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(TAU * (uFlow * (1.0 + floor(3.0 * aSeed.w)) + 9.0 * aSeed.w)), 2.0);
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = length(mv.xyz);
  float base = 0.035 + 0.05 * fract(7.0 * aSeed.w);
  float size = aKind > 0.5 ? 10.0 + 8.0 * aSeed.w : max(base, 1.4 * uPixel * dist);
  mv.xy += position.xy * size;
  vUv = position.xy;
  vKind = aKind;
  vHue = uHue + (uTravel + s) / HUE_LENGTH + 0.5 * aSeed.w;
  vSeed = aSeed.w;
  // Mist fades out before it reaches the camera, so it never fills the frame.
  vFade = (1.0 - fogAmount(dist)) * (aKind > 0.5 ? smoothstep(14.0, 50.0, s) : blink * min(1.0, base / max(1.4 * uPixel * dist, 1e-4)));
  vS = s;
  gl_Position = projectionMatrix * mv;
}
`;

export const SPORE_FRAGMENT = /* glsl */ `
${COMMON}
${TEXTURES}
uniform float uSporeGain;
varying vec2 vUv;
varying float vKind;
varying float vHue;
varying float vSeed;
varying float vFade;
varying float vS;
void main() {
  float r = dot(vUv, vUv);
  if (r > 1.0) discard;
  vec3 color;
  if (vKind < 0.5) {
    color = mix(glowPalette(vHue), vec3(1.0), 0.35) * (exp(-7.0 * r) + 0.25 * (1.0 - r)) * (1.0 + 2.0 * surgeFlare(vS, 0.0)) * uSporeGain;
  } else {
    float soft = (1.0 - r) * (1.0 - r) * texture2D(uWaves, 0.35 * vUv + vSeed).a;
    color = (uMist * 6.0 + uGlow * 0.6) * soft * uHaze * 0.5;
  }
  gl_FragColor = vec4(color * vFade, 1.0);
}
`;
