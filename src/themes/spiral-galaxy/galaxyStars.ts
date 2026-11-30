import { GALAXY, GALAXY_ARMS, type GalaxyArm } from "./galaxyConfig";

const TAU = Math.PI * 2;

// Positions on the eight-stop palette loop shared with the shaders.
export const GALAXY_HUE = { cyan: 0, blue: 0.125, violet: 0.25, purple: 0.375, magenta: 0.5, pink: 0.625, gold: 0.75, white: 0.875 } as const;

// Fractions of the star budget; the halo takes the remainder.
const POPULATION = { arms: 0.54, clusters: 0.05, spurs: 0.06, field: 0.19, bulge: 0.1, bar: 0.04 } as const;
const CLUSTER_COUNT = 90;
const SPUR_COUNT = 24;

export type GalaxyStarBuffers = {
  count: number;
  positions: Float32Array;
  // size, seed, hue, hue travel weight
  stars: Float32Array;
  // differential drift weight, brightness, saturation
  kinematics: Float32Array;
};

export function createGalaxyRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(low: number, high: number, value: number) {
  const x = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return x * x * (3 - 2 * x);
}

function hash(value: number) {
  const scaled = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return scaled - Math.floor(scaled);
}

function noise(position: number, salt: number) {
  const cell = Math.floor(position);
  const blend = smoothstep(0, 1, position - cell);
  return hash(cell + salt * 57.3) * (1 - blend) + hash(cell + 1 + salt * 57.3) * blend;
}

function hash2(x: number, y: number, salt: number) {
  const scaled = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return scaled - Math.floor(scaled);
}

function noise2(x: number, y: number, salt: number) {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const blendX = smoothstep(0, 1, x - cellX);
  const blendY = smoothstep(0, 1, y - cellY);
  const top = hash2(cellX, cellY, salt) * (1 - blendX) + hash2(cellX + 1, cellY, salt) * blendX;
  const bottom = hash2(cellX, cellY + 1, salt) * (1 - blendX) + hash2(cellX + 1, cellY + 1, salt) * blendX;
  return top * (1 - blendY) + bottom * blendY;
}

// Centerline angle of an arm at a radius; the mist shader evaluates the same expression.
export function galaxyArmAngle(arm: GalaxyArm, radius: number) {
  const s = Math.log(Math.max(radius, 1e-3) / arm.start);
  return arm.phase + arm.winding * s + arm.wobble * Math.sin(arm.wobbleFrequency * s + arm.wobblePhase);
}

export function galaxyArmWidth(arm: GalaxyArm, radius: number) {
  return arm.width * (0.4 + 0.9 * radius);
}

export function galaxyThickness(radius: number) {
  return GALAXY.thicknessRim + (GALAXY.thicknessCore - GALAXY.thicknessRim) * Math.exp(-radius / GALAXY.thicknessFalloff);
}

// Inner disk and bulge orbit faster than the spiral pattern.
function orbitWeight(radius: number) {
  return 0.35 / (0.15 + radius);
}

export function generateGalaxyStars(count: number, seed: number = GALAXY.seed): GalaxyStarBuffers {
  const positions = new Float32Array(count * 3);
  const stars = new Float32Array(count * 4);
  const kinematics = new Float32Array(count * 3);
  const random = createGalaxyRandom(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random());
  // Mostly faint stars with a few bright ones.
  const magnitude = () => 0.22 + 2.6 * Math.pow(random(), 8);
  let index = 0;

  const add = (
    x: number, y: number, z: number,
    brightness: number, hue: number, saturation: number, hueWeight: number, drift: number,
    inDisk = true,
  ) => {
    if (index >= count) return;
    if (inDisk) {
      const squared = x * x + z * z;
      const radius = Math.sqrt(squared);
      y += GALAXY.warp * squared * Math.sin(Math.atan2(z, x) - 0.9) * smoothstep(0.3, 1, radius);
      x += GALAXY.lopsidedness * squared;
    }
    positions[index * 3] = x * GALAXY.radius;
    positions[index * 3 + 1] = y * GALAXY.radius;
    positions[index * 3 + 2] = z * GALAXY.radius;
    stars[index * 4] = GALAXY.starSize * (0.6 + 0.55 * Math.sqrt(brightness));
    stars[index * 4 + 1] = random();
    stars[index * 4 + 2] = hue - Math.floor(hue);
    stars[index * 4 + 3] = hueWeight;
    kinematics[index * 3] = drift;
    kinematics[index * 3 + 1] = brightness;
    kinematics[index * 3 + 2] = saturation;
    index += 1;
  };

  const armWeights = GALAXY_ARMS.map((arm) => arm.strength * (arm.end - arm.start));
  const armWeightTotal = armWeights.reduce((sum, weight) => sum + weight, 0);
  const pickArm = () => {
    let target = random() * armWeightTotal;
    for (let arm = 0; arm < armWeights.length; arm++) {
      target -= armWeights[arm];
      if (target <= 0) return arm;
    }
    return armWeights.length - 1;
  };

  // Radius along an arm: an exponential-disk profile, uneven clumping and ragged ends.
  const sampleArmRadius = (arm: GalaxyArm, armIndex: number) => {
    const inner = arm.start * 0.85;
    let radius = arm.start;
    for (let attempt = 0; attempt < 48; attempt++) {
      radius = inner + (arm.end - inner) * random();
      const scaled = radius / GALAXY.armScaleLength;
      const profile = scaled * Math.exp(1 - scaled);
      const envelope = smoothstep(inner, arm.start * 1.2, radius) * (1 - smoothstep(arm.end * 0.8, arm.end, radius));
      const s = Math.log(radius / arm.start);
      const clump = 0.25 + 0.75 * (0.6 * noise(s * 3.3, armIndex + 1) + 0.4 * noise(s * 9.1, armIndex + 11));
      if (random() < profile * envelope * clump) break;
    }
    return radius;
  };

  // Hue follows position: violet and magenta inner arms cooling to cyan at the rim, in broad color regions
  // with patches of pink emission, so neighboring stars agree instead of averaging to a pastel.
  const addYoungStar = (x: number, y: number, z: number, radius: number, armIndex: number, dim = 1) => {
    const kind = random();
    const brightness = magnitude() * dim;
    const pink = 0.05 + 0.55 * smoothstep(0.52, 0.8, noise2(x * 6 + 40, z * 6 + 40, 9));
    if (kind < pink) {
      add(x, y, z, brightness * 1.15, GALAXY_HUE.magenta + 0.13 * noise2(x * 9, z * 9, 5) + gauss() * 0.015, 0.94, 1, 0);
    } else if (kind < pink + 0.07) {
      add(x, y, z, brightness, GALAXY_HUE.white, 0.2, 0.4, 0);
    } else if (kind < pink + 0.11) {
      add(x, y, z, brightness, GALAXY_HUE.gold + gauss() * 0.02, 0.75, 0.5, 0);
    } else {
      const region = noise2(x * 4.5 + 17, z * 4.5 + 17, 3) - 0.5;
      add(x, y, z, brightness, 0.4 * (1 - radius) + armIndex * 0.025 + region * 0.26 + gauss() * 0.022,
        0.82 + random() * 0.18, 1, 0);
    }
  };

  const armTarget = Math.floor(count * POPULATION.arms);
  while (index < armTarget) {
    const armIndex = pickArm();
    const arm = GALAXY_ARMS[armIndex];
    const radius = sampleArmRadius(arm, armIndex);
    const angle = galaxyArmAngle(arm, radius);
    const width = galaxyArmWidth(arm, radius);
    // A tight spine inside a diffuse envelope keeps the arm from reading as a dotted line.
    const spread = width * (random() < 0.68 ? 0.55 : 1.6);
    const offsetX = gauss() * spread;
    const offsetZ = gauss() * spread;
    const radial = (offsetX * Math.cos(angle) + offsetZ * Math.sin(angle)) / width;
    // Thin the inner edge of each arm where the dust lane runs.
    if (radial > -1.1 && radial < -0.4 && random() < 0.7) continue;
    const x = radius * Math.cos(angle) + offsetX;
    const z = radius * Math.sin(angle) + offsetZ;
    addYoungStar(x, gauss() * galaxyThickness(radius) * 0.8, z, Math.hypot(x, z), armIndex);
  }

  // Compact star-forming knots strung along the arms.
  const clusterTarget = index + Math.floor(count * POPULATION.clusters);
  const perCluster = Math.max(1, Math.floor((clusterTarget - index) / CLUSTER_COUNT));
  for (let cluster = 0; cluster < CLUSTER_COUNT; cluster++) {
    const armIndex = pickArm();
    const arm = GALAXY_ARMS[armIndex];
    const radius = sampleArmRadius(arm, armIndex);
    const angle = galaxyArmAngle(arm, radius);
    const width = galaxyArmWidth(arm, radius);
    const centerX = radius * Math.cos(angle) + gauss() * width * 0.4;
    const centerZ = radius * Math.sin(angle) + gauss() * width * 0.4;
    const size = 0.005 + random() * random() * 0.028;
    const kind = random();
    const hue = kind < 0.55 ? GALAXY_HUE.magenta + random() * 0.14
      : kind < 0.85 ? GALAXY_HUE.cyan + random() * 0.12
        : GALAXY_HUE.violet + random() * 0.12;
    for (let star = 0; star < perCluster; star++) {
      add(centerX + gauss() * size, gauss() * size * 0.6, centerZ + gauss() * size,
        magnitude() * 0.85, hue + gauss() * 0.03, 0.88, 1, 0);
    }
  }

  // Short feathers that leave the arms at a more open angle.
  const spurTarget = index + Math.floor(count * POPULATION.spurs);
  const perSpur = Math.max(1, Math.floor((spurTarget - index) / SPUR_COUNT));
  for (let spur = 0; spur < SPUR_COUNT; spur++) {
    const armIndex = pickArm();
    const arm = GALAXY_ARMS[armIndex];
    const origin = Math.max(arm.start * 1.3, 0.28) + random() * 0.5;
    const originAngle = galaxyArmAngle(arm, Math.min(origin, arm.end));
    const winding = arm.winding * (0.3 + random() * 0.3);
    const reach = 0.16 + random() * 0.26;
    const width = 0.009 + random() * 0.012;
    for (let star = 0; star < perSpur; star++) {
      const along = Math.pow(random(), 1.4);
      const radius = origin * (1 + reach * along);
      const angle = originAngle + winding * Math.log(radius / origin);
      const spread = width * (1 + along);
      const x = radius * Math.cos(angle) + gauss() * spread;
      const z = radius * Math.sin(angle) + gauss() * spread;
      addYoungStar(x, gauss() * galaxyThickness(radius) * 0.8, z, Math.hypot(x, z), armIndex, 0.8);
    }
  }

  // Smooth, older disk between the arms; it carries no pattern, so it can rotate differentially.
  const fieldTarget = index + Math.floor(count * POPULATION.field);
  while (index < fieldTarget) {
    const radius = 0.02 + 1.06 * random();
    const scaled = radius / 0.27;
    if (random() > scaled * Math.exp(1 - scaled)) continue;
    const angle = TAU * random();
    const kind = random();
    const hue = kind < 0.45 ? GALAXY_HUE.gold + random() * 0.15
      : kind < 0.8 ? GALAXY_HUE.violet + random() * 0.17
        : GALAXY_HUE.blue - 0.045 + random() * 0.12;
    add(radius * Math.cos(angle), gauss() * galaxyThickness(radius) * 1.3, radius * Math.sin(angle),
      magnitude() * 0.55, hue, 0.4 + random() * 0.25, 0.6, orbitWeight(radius));
  }

  const bulgeTarget = index + Math.floor(count * POPULATION.bulge);
  while (index < bulgeTarget) {
    // Plummer sphere: dense center with a soft, extended falloff.
    const radius = GALAXY.bulgeRadius / Math.sqrt(Math.pow(1 - random() * 0.999, -2 / 3) - 1);
    if (radius > 0.4) continue;
    const height = 2 * random() - 1;
    const ring = Math.sqrt(1 - height * height);
    const angle = TAU * random();
    add(radius * ring * Math.cos(angle), radius * height * GALAXY.bulgeFlattening, radius * ring * Math.sin(angle),
      magnitude() * 0.6, GALAXY_HUE.gold + 0.02 + random() * 0.11, 0.45 + random() * 0.3, 0.12, orbitWeight(radius), false);
  }

  const barTarget = index + Math.floor(count * POPULATION.bar);
  const barAngle = (GALAXY_ARMS[0].phase + GALAXY_ARMS[1].phase - Math.PI) / 2;
  while (index < barTarget) {
    const along = gauss() * GALAXY.barLength * 0.55;
    const across = gauss() * GALAXY.barWidth * 0.6;
    add(along * Math.cos(barAngle) - across * Math.sin(barAngle), gauss() * GALAXY.thicknessCore * 0.55,
      along * Math.sin(barAngle) + across * Math.cos(barAngle),
      magnitude() * 0.7, GALAXY_HUE.pink + 0.05 + random() * 0.13, 0.6, 0.2, 0, false);
  }

  // Sparse flattened halo above and below the disk.
  while (index < count) {
    const radius = 0.15 + 1.05 * Math.pow(random(), 1.2);
    const height = 2 * random() - 1;
    const ring = Math.sqrt(1 - height * height);
    const angle = TAU * random();
    const hue = random() < 0.6 ? GALAXY_HUE.white : GALAXY_HUE.blue + random() * 0.15;
    add(radius * ring * Math.cos(angle), radius * height * 0.42, radius * ring * Math.sin(angle),
      magnitude() * 0.32, hue, 0.35, 0.5, orbitWeight(radius) * 0.5, false);
  }

  return { count, positions, stars, kinematics };
}

export type GalaxyBackdropBuffers = {
  count: number;
  positions: Float32Array;
  // pixel size, seed, hue, brightness
  stars: Float32Array;
};

// Distant fixed stars on a shell far outside the galaxy.
export function generateGalaxyBackdrop(count: number, seed: number = GALAXY.seed ^ 0x9e3779b9): GalaxyBackdropBuffers {
  const positions = new Float32Array(count * 3);
  const stars = new Float32Array(count * 4);
  const random = createGalaxyRandom(seed);
  const shell = GALAXY.radius * 22;
  for (let index = 0; index < count; index++) {
    const height = 2 * random() - 1;
    const ring = Math.sqrt(1 - height * height);
    const angle = TAU * random();
    positions[index * 3] = shell * ring * Math.cos(angle);
    positions[index * 3 + 1] = shell * height;
    positions[index * 3 + 2] = shell * ring * Math.sin(angle);
    const bright = Math.pow(random(), 9);
    stars[index * 4] = 1.1 + 2.4 * bright;
    stars[index * 4 + 1] = random();
    stars[index * 4 + 2] = random();
    stars[index * 4 + 3] = 0.16 + 0.34 * random() + 0.9 * bright;
  }
  return { count, positions, stars };
}
