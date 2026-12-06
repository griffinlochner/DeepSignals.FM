import * as THREE from "three";
import {
  RAPIDS, RAPIDS_COLOR, RAPIDS_FLORA, RAPIDS_SKY, RAPIDS_SURGE, RAPIDS_TERRAIN,
} from "./mycelialRapidsConfig";
import {
  CRYSTAL_FRAGMENT, CRYSTAL_VERTEX, FOLIAGE_FRAGMENT, FOLIAGE_VERTEX, LIMB_FRAGMENT, LIMB_VERTEX, MUSHROOM_FRAGMENT,
  MUSHROOM_VERTEX, ROCK_FRAGMENT, ROCK_VERTEX, SPORE_FRAGMENT, SPORE_VERTEX, STRAND_FRAGMENT, STRAND_VERTEX, VINE_FRAGMENT,
  VINE_VERTEX,
} from "./mycelialRapidsFloraShaders";
import {
  createRapidsColonies, createRapidsLayout, createRapidsTrunks, type RapidsColony, type RapidsTrunk,
} from "./mycelialRapidsLayout";
import {
  createRapidsRandom, rapidsBank, rapidsCameraAim, rapidsCameraOffset, rapidsFov, rapidsHue, rapidsPathOffset, rapidsPathPhase,
  type RapidsState, type rapidsQuality,
} from "./mycelialRapidsRuntime";
import {
  BLOOM_BLUR_FRAGMENT, BLOOM_DOWN_FRAGMENT, COMPOSITE_FRAGMENT, POST_VERTEX, SKY_FRAGMENT, SKY_VERTEX, TERRAIN_FRAGMENT,
  TERRAIN_VERTEX, WATER_FRAGMENT, WATER_VERTEX,
} from "./mycelialRapidsShaders";

type RapidsQuality = ReturnType<typeof rapidsQuality>;
type Random = () => number;

const TAU = Math.PI * 2;
const SPAN = RAPIDS.depth + RAPIDS.behind;
const BLOOM_SCALE = 4;

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

function smoothstep(low: number, high: number, value: number) {
  const x = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return x * x * (3 - 2 * x);
}

// Tileable fractal noise from wrapped lattices of random values, each octave half as strong as the last.
function createFractal(cellCounts: readonly number[], random: Random) {
  const lattices = cellCounts.map((cells) => ({ cells, values: Float32Array.from({ length: cells * cells }, random) }));
  const total = lattices.reduce((sum, _, octave) => sum + 0.5 ** octave, 0);
  return (u: number, v: number) => {
    let sum = 0;
    let amplitude = 1;
    for (const { cells, values } of lattices) {
      const gx = (u - Math.floor(u)) * cells;
      const gy = (v - Math.floor(v)) * cells;
      const cx = Math.floor(gx) % cells;
      const cy = Math.floor(gy) % cells;
      const fx = (gx - Math.floor(gx)) ** 2 * (3 - 2 * (gx - Math.floor(gx)));
      const fy = (gy - Math.floor(gy)) ** 2 * (3 - 2 * (gy - Math.floor(gy)));
      const x1 = (cx + 1) % cells;
      const y1 = (cy + 1) % cells;
      sum += amplitude * lerp(
        lerp(values[cy * cells + cx], values[cy * cells + x1], fx),
        lerp(values[y1 * cells + cx], values[y1 * cells + x1], fx), fy);
      amplitude *= 0.5;
    }
    return sum / total;
  };
}

function finishTexture(data: Uint8Array, size: number) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // Mip maps let the far water and the far veins settle to their averages instead of shimmering.
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Tileable water texture. r: wave height (soft swell with sharper crests), gb: its gradient, a: froth.
function createWaveTexture() {
  const size = RAPIDS_SKY.waveSize;
  const random = createRapidsRandom(RAPIDS.seed ^ 0xa3e5);
  const swell = createFractal([3, 6, 12, 24], random);
  const crests = createFractal([4, 8, 16], random);
  const froth = createFractal([8, 16, 32, 64], random);
  const height = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const level = 0.6 * swell(u, v) + 0.4 * (1 - Math.abs(2 * crests(u, v) - 1));
      height[y * size + x] = level;
      data[(y * size + x) * 4] = Math.round(255 * Math.min(1, level));
      data[(y * size + x) * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, 0.5 + 2.2 * (froth(u, v) - 0.5))));
    }
  }
  const slope = size / (2 * RAPIDS_SKY.gradientRange);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) * slope;
      const dy = (height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]) * slope;
      data[(y * size + x) * 4 + 1] = Math.round(255 * Math.max(0, Math.min(1, 0.5 + 0.5 * dx)));
      data[(y * size + x) * 4 + 2] = Math.round(255 * Math.max(0, Math.min(1, 0.5 + 0.5 * dy)));
    }
  }
  return finishTexture(data, size);
}

// Tileable mycelium texture. The borders between warped cells form a branching, interconnected web.
// r: main veins, g: distance to the nearest cell centre, b: soft noise, a: a finer web of capillaries.
function createVeinTexture() {
  const size = RAPIDS_SKY.veinSize;
  const random = createRapidsRandom(RAPIDS.seed ^ 0x7e19);
  const soft = createFractal([4, 8, 16, 32, 64], random);
  const warp = createFractal([3, 6], random);
  const wander = createFractal([5, 10, 20], random);
  const webs = [9, 26].map((cells) => ({ cells, points: Float32Array.from({ length: cells * cells * 2 }, random) }));
  const nearest = [0, 0];
  // Distances (in cells) to the nearest and second nearest cell centres.
  const measure = (web: (typeof webs)[number], u: number, v: number) => {
    const { cells, points } = web;
    const gx = (u - Math.floor(u)) * cells;
    const gy = (v - Math.floor(v)) * cells;
    const cx = Math.floor(gx);
    const cy = Math.floor(gy);
    let first = 9;
    let second = 9;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const point = (((cy + oy + cells) % cells) * cells + (cx + ox + cells) % cells) * 2;
        const distance = Math.hypot(gx - (cx + ox + points[point]), gy - (cy + oy + points[point + 1]));
        if (distance < first) {
          second = first;
          first = distance;
        } else if (distance < second) second = distance;
      }
    }
    nearest[0] = first;
    nearest[1] = second;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const noise = Math.max(0, Math.min(1, 0.5 + 1.8 * (soft(u, v) - 0.5)));
      // Cells are pushed about at two scales, so their borders wander like hyphae instead of running straight.
      const wu = u + 0.06 * (warp(u, v) - 0.5) + 0.09 * (wander(u, v) - 0.5);
      const wv = v + 0.06 * (warp(u + 0.37, v + 0.71) - 0.5) + 0.09 * (wander(u + 0.53, v + 0.19) - 0.5);
      measure(webs[0], wu, wv);
      // Veins swell and thin along their length.
      const gap = (nearest[1] - nearest[0]) / (0.55 + 0.9 * noise);
      const vein = Math.max(1 - smoothstep(0.02, 0.07, gap), 0.4 * (1 - smoothstep(0, 0.25, gap)) ** 2);
      const centre = Math.min(1, nearest[0] / 0.8);
      measure(webs[1], wu, wv);
      const offset = (y * size + x) * 4;
      data[offset] = Math.round(255 * vein);
      data[offset + 1] = Math.round(255 * centre);
      data[offset + 2] = Math.round(255 * noise);
      data[offset + 3] = Math.round(255 * (1 - smoothstep(0.02, 0.09, nearest[1] - nearest[0])));
    }
  }
  return finishTexture(data, size);
}

// A grid of quads whose vertices come from `vertex(column, row)`; the shaders give them their places.
function createGrid(columns: number, rows: number, vertex: (column: number, row: number) => readonly [number, number, number]) {
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const index = row * (columns + 1) + column;
      positions.set(vertex(column, row), index * 3);
      if (row < rows && column < columns) {
        indices.push(index, index + 1, index + columns + 1, index + 1, index + columns + 2, index + columns + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

// Both banks in one mesh. Columns hold their offset from the shoreline: a few under the water, one exactly
// on the shoreline, then spreading out ever faster to the far jungle.
function createTerrainGeometry(columns: number) {
  const under = RAPIDS_TERRAIN.shoreColumns;
  const spread = (RAPIDS_TERRAIN.outer - 0.5 * (columns - under)) / (columns - under) ** 3;
  const offsets = Array.from({ length: columns + 1 }, (_, column) => 0.5 * (column - under) + spread * Math.max(column - under, 0) ** 3);
  // One more row than the span holds, because the rows slide back by up to one spacing.
  const rows = SPAN / RAPIDS_TERRAIN.rowSpacing + 1;
  const sides = [-1, 1].map((side) => createGrid(columns, rows, (column, row) => [offsets[column], side, row]));
  const perSide = sides[0].getAttribute("position").count;
  const positions = new Float32Array(perSide * 6);
  const indices: number[] = [];
  sides.forEach((side, index) => {
    positions.set(side.getAttribute("position").array, index * perSide * 3);
    for (const vertex of side.getIndex()!.array) indices.push(vertex + index * perSide);
    side.dispose();
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function instanced(source: THREE.BufferGeometry, attributes: Record<string, { values: number[]; size: number }>) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(source.getIndex());
  for (const name of ["position", "normal"]) {
    if (source.hasAttribute(name)) geometry.setAttribute(name, source.getAttribute(name));
  }
  let count = 0;
  for (const [name, { values, size }] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(values), size));
    count = values.length / size;
  }
  geometry.instanceCount = count;
  return geometry;
}

// Every mushroom of every colony and giant. The layout gives each colony its side, shore offset and scale.
function createMushroomGeometry(colonies: readonly RapidsColony[]) {
  const places: number[] = [];
  const shapes: number[] = [];
  const sites: number[] = [];
  colonies.forEach((colony, slot) => {
    for (const mushroom of colony.mushrooms) {
      places.push(colony.base, slot, mushroom.along, mushroom.across);
      shapes.push(mushroom.height, mushroom.ratio, mushroom.dome, mushroom.hue);
      sites.push(0, 0, mushroom.lean, mushroom.seed);
    }
  });
  const lathe = createGrid(14, 20, (column, row) => [column / 14, row / 20, 0]);
  const geometry = instanced(lathe, {
    aPlace: { values: places, size: 4 }, aShape: { values: shapes, size: 4 }, aSite: { values: sites, size: 4 },
  });
  lathe.dispose();
  return geometry;
}

// Trunks (placed by the layout, from firstSlot on), the root arches over the river (a thick one with two
// thinner companions at each place) and roots that loop over the banks into the water.
function createLimbGeometry(trunks: readonly RapidsTrunk[], firstSlot: number, roots: number, random: Random) {
  const places: number[] = [];
  const shapes: number[] = [];
  trunks.forEach((trunk, index) => {
    places.push(trunk.base, 200 + index, 0, trunk.radius);
    shapes.push(0, trunk.bend, trunk.seed, firstSlot + index);
  });
  for (let arch = 0; arch < SPAN / RAPIDS_FLORA.archSpacing; arch++) {
    const base = (arch + 0.5) * RAPIDS_FLORA.archSpacing;
    places.push(base, 100 + arch, 1, 1);
    shapes.push(0, 0, random(), 0);
    for (let companion = 0; companion < 2; companion++) {
      places.push(base + (companion * 2 - 1) * lerp(3, 8, random()), 120 + arch * 2 + companion, 1, lerp(0.28, 0.45, random()));
      shapes.push(0, 0, random(), 0);
    }
  }
  for (let root = 0; root < roots; root++) {
    places.push((root + random()) * SPAN / roots, 300 + root, 2, lerp(0.22, 0.5, random()));
    shapes.push(lerp(3.5, 10, random()), lerp(-3.5, 3.5, random()), random(), lerp(0.7, 2.2, random()));
  }
  const tube = createGrid(10, 28, (column, row) => [column / 10, row / 28, 0]);
  const geometry = instanced(tube, { aPlace: { values: places, size: 4 }, aShape: { values: shapes, size: 4 } });
  tube.dispose();
  return geometry;
}
// Plants of five to eight blades fanned around a root: ferns, broad split leaves and glowing grass.
function createFoliageGeometry(clusters: number, random: Random) {
  const places: number[] = [];
  const shapes: number[] = [];
  for (let cluster = 0; cluster < clusters; cluster++) {
    const base = (cluster + random()) * SPAN / clusters;
    const pick = random();
    const kind = pick < 0.45 ? 0 : pick < 0.8 ? 1 : 2;
    const hue = [0.02, 0.86, 0.68][kind] + lerp(-0.08, 0.08, random());
    const blades = 5 + Math.floor(random() * 4);
    const turn = random() * TAU;
    for (let blade = 0; blade < blades; blade++) {
      const length = kind === 0 ? lerp(2, 4.5, random()) : kind === 1 ? lerp(1.8, 4, random()) : lerp(0.8, 1.8, random());
      places.push(base, 400 + cluster, turn + (blade + lerp(-0.3, 0.3, random())) * TAU / blades, length);
      shapes.push(kind,
        kind === 2 ? lerp(1.3, 1.5, random()) : lerp(1.05, 1.35, random()),
        kind === 0 ? lerp(0.9, 1.5, random()) : kind === 1 ? lerp(0.5, 1, random()) : lerp(0.2, 0.6, random()),
        hue);
    }
  }
  const blade = createGrid(4, 10, (column, row) => [column / 2 - 1, row / 10, 0]);
  const geometry = instanced(blade, { aPlace: { values: places, size: 4 }, aShape: { values: shapes, size: 4 } });
  blade.dispose();
  return geometry;
}

function createRockGeometry(rocks: number, random: Random) {
  const places: number[] = [];
  for (let rock = 0; rock < rocks; rock++) {
    places.push((rock + random()) * SPAN / rocks, 600 + rock, lerp(0.6, 2.6, random() ** 1.6), lerp(0.55, 0.9, random()));
  }
  const boulder = new THREE.IcosahedronGeometry(1, 2);
  const geometry = instanced(boulder, { aPlace: { values: places, size: 4 } });
  boulder.dispose();
  return geometry;
}

// A six-sided crystal one unit tall: tapered shaft, pointed tip, flat facets.
function createCrystalShape() {
  const positions: number[] = [];
  const normals: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const corner = (target: THREE.Vector3, radius: number, y: number, index: number) =>
    target.set(Math.cos(index / 6 * TAU) * radius, y, Math.sin(index / 6 * TAU) * radius);
  const facet = () => {
    normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
    // Facets face away from the crystal's axis whatever order their corners came in.
    if (normal.x * (a.x + b.x + c.x) + normal.z * (a.z + b.z + c.z) < 0) normal.negate();
    for (const point of [a, b, c]) {
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
    }
  };
  for (let index = 0; index < 6; index++) {
    corner(a, 1, 0, index); corner(b, 0.72, 0.7, index); corner(c, 1, 0, index + 1); facet();
    corner(a, 1, 0, index + 1); corner(b, 0.72, 0.7, index); corner(c, 0.72, 0.7, index + 1); facet();
    corner(a, 0.72, 0.7, index); b.set(0, 1, 0); corner(c, 0.72, 0.7, index + 1); facet();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(positions), 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(normals), 3));
  return geometry;
}

// Clusters of one tall crystal and a few smaller ones leaning away from it.
function createCrystalGeometry(clusters: number, random: Random) {
  const places: number[] = [];
  const shapes: number[] = [];
  for (let cluster = 0; cluster < clusters; cluster++) {
    const base = (cluster + 0.2 + 0.6 * random()) * SPAN / clusters;
    const hue = random();
    const members = 3 + Math.floor(random() * 2);
    for (let member = 0; member < members; member++) {
      const away = member === 0 ? 0 : (random() < 0.5 ? -1 : 1) * lerp(0.5, 1.4, random());
      places.push(base, cluster + 1, away, member === 0 ? lerp(1.6, 3, random()) : lerp(0.6, 1.4, random()));
      shapes.push(0.14 * away + lerp(-0.07, 0.07, random()), lerp(-0.2, 0.2, random()), random() * TAU, hue + lerp(-0.08, 0.08, random()));
    }
  }
  const shape = createCrystalShape();
  const geometry = instanced(shape, { aPlace: { values: places, size: 4 }, aShape: { values: shapes, size: 4 } });
  shape.dispose();
  return geometry;
}

// Luminous tendrils: a curtain under each main root arch, and vines hanging from the canopy over the banks.
function createVineGeometry(perArch: number, canopy: number, random: Random) {
  const places: number[] = [];
  const shapes: number[] = [];
  for (let arch = 0; arch < SPAN / RAPIDS_FLORA.archSpacing; arch++) {
    for (let vine = 0; vine < perArch; vine++) {
      places.push((arch + 0.5) * RAPIDS_FLORA.archSpacing, 100 + arch, 0, lerp(1.2, 6, random()));
      shapes.push(lerp(0.1, 0.9, random()), 0.83 + lerp(-0.1, 0.12, random()), random(), lerp(0.025, 0.05, random()));
    }
  }
  for (let vine = 0; vine < canopy; vine++) {
    places.push(random() * SPAN, 700 + vine, 1, lerp(3, 8, random()));
    shapes.push(lerp(2, 20, random()), [0.83, 0.02, 0.4][Math.floor(random() * 3)] + lerp(-0.06, 0.06, random()), random(),
      lerp(0.03, 0.06, random()));
  }
  const strip = createGrid(1, 10, (column, row) => [column * 2 - 1, row / 10, 0]);
  const geometry = instanced(strip, { aPlace: { values: places, size: 4 }, aShape: { values: shapes, size: 4 } });
  strip.dispose();
  return geometry;
}

// Filaments from each colony to the next one and the one after it, so the colonies form one web. The
// colonies come first in the layout, in order along the span, so a colony's index is its slot.
function createStrandGeometry(colonies: readonly RapidsColony[], random: Random) {
  const places: number[] = [];
  const shapes: number[] = [];
  const count = colonies.filter((colony) => !colony.giant).length;
  for (let index = 0; index < count; index++) {
    for (const step of [1, 2]) {
      if (index + step >= count || (step === 2 && index % 2 === 1)) continue;
      places.push(colonies[index].base, index, colonies[index + step].base - colonies[index].base, index + step);
      shapes.push(lerp(0.15, 1.6, random() ** 2), 0.38 + lerp(-0.1, 0.1, random()), random(), lerp(0.4, 2.2, random()));
    }
  }
  const strip = createGrid(1, 20, (column, row) => [column * 2 - 1, row / 20, 0]);
  const geometry = instanced(strip, { aPlace: { values: places, size: 4 }, aShape: { values: shapes, size: 4 } });
  strip.dispose();
  return geometry;
}
// Spores drifting through the jungle and a few wisps of mist lying on the water, as billboards.
function createSporeGeometry(spores: number, wisps: number, random: Random) {
  const seeds: number[] = [];
  const kinds: number[] = [];
  for (let spore = 0; spore < spores; spore++) {
    seeds.push(random() * SPAN, random() * 2 - 1, 0.3 + 9 * random() ** 2, random());
    kinds.push(0);
  }
  for (let wisp = 0; wisp < wisps; wisp++) {
    seeds.push((wisp + random()) * SPAN / wisps, random() * 2 - 1, lerp(0.6, 2.2, random()), random());
    kinds.push(1);
  }
  const quad = createGrid(1, 1, (column, row) => [column * 2 - 1, row * 2 - 1, 0]);
  const geometry = instanced(quad, { aSeed: { values: seeds, size: 4 }, aKind: { values: kinds, size: 1 } });
  quad.dispose();
  return geometry;
}

function postMaterial(fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"]) {
  return new THREE.ShaderMaterial({ vertexShader: POST_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });
}

export function createRapidsField(renderer: THREE.WebGLRenderer, quality: RapidsQuality) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(RAPIDS.fov, 1, RAPIDS.near, RAPIDS.far);
  const random = createRapidsRandom(RAPIDS.seed);

  const waveTexture = createWaveTexture();
  const veinTexture = createVeinTexture();
  // Where the mushrooms and the trunks stand in every lap, solved once so that none of them overlap.
  const colonies = createRapidsColonies(quality.colonies, quality.giants, random);
  const trunks = createRapidsTrunks(quality.trunks, random);
  const layout = createRapidsLayout(colonies, trunks, random);
  const layoutTexture = new THREE.DataTexture(layout.data, layout.slots, layout.laps, THREE.RGBAFormat, THREE.FloatType);
  layoutTexture.minFilter = THREE.NearestFilter;
  layoutTexture.magFilter = THREE.NearestFilter;
  layoutTexture.needsUpdate = true;
  // Uniform objects shared by reference between the layers that use them.
  const shared = {
    uTravel: { value: 0 },
    uPathPhase: { value: new THREE.Vector4() },
    uWater: { value: 0 },
    uHue: { value: RAPIDS_COLOR.hueStart as number },
    uFlow: { value: 0 },
    uWave: { value: 0 },
    uSway: { value: 0 },
    uNet: { value: 0 },
    uBeat: { value: 0 },
    uGain: { value: 1 },
    uEnergy: { value: 0 },
    uPulse: { value: 0 },
    uMids: { value: 0 },
    uSparkle: { value: 0 },
    uAwake: { value: 0 },
    uMist: { value: new THREE.Vector3() },
    uGlow: { value: new THREE.Vector3() },
    uAhead: { value: new THREE.Vector3(0, 0, -1) },
    uHaze: { value: RAPIDS_COLOR.haze as number },
    uSurgeFront: { value: new THREE.Vector3() },
    uSurgeGain: { value: new THREE.Vector3() },
    uVeins: { value: veinTexture },
    uWaves: { value: waveTexture },
    uLayout: { value: layoutTexture },
    // World units covered by one pixel at unit distance.
    uPixel: { value: 0.001 },
  };

  // The far plane triangle of the sky and the passes of the post chain share one triangle.
  const screenGeometry = new THREE.BufferGeometry();
  screenGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

  const solid = (vertexShader: string, fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"] = {}) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, side: THREE.DoubleSide, uniforms: { ...shared, ...uniforms } });
  const additive = (vertexShader: string, fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"] = {}) =>
    new THREE.ShaderMaterial({
      vertexShader, fragmentShader, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...shared, ...uniforms },
    });

  const waterMaterial = solid(WATER_VERTEX, WATER_FRAGMENT, { uSkyTint: { value: new THREE.Vector3() } });
  const skyMaterial = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    defines: quality.skyDetail ? { RAPIDS_DETAIL: "" } : {},
    depthWrite: false,
    uniforms: {
      ...shared,
      uBasis: { value: new THREE.Matrix3() },
      uTan: { value: new THREE.Vector2(1, 1) },
      uDrift: { value: 0 },
      uSky: { value: 1 },
      uRibbon: { value: 0 },
      uPixelAngle: { value: 0.001 },
      uGalaxy: { value: new THREE.Vector2().fromArray(RAPIDS_SKY.galaxy) },
      uPlanet: { value: new THREE.Vector2().fromArray(RAPIDS_SKY.planet) },
    },
  });
  const sporeMaterial = additive(SPORE_VERTEX, SPORE_FRAGMENT, { uActive: { value: 0 }, uSporeGain: { value: 1 } });

  // The scenery writes depth first, then the sky fills what is left, and the glowing threads and spores
  // are added over everything.
  const layers = [
    new THREE.Mesh(createGrid(quality.waterColumns, quality.waterRows, (column, row) =>
      [column / quality.waterColumns * 2 - 1, 0, row / quality.waterRows]), waterMaterial),
    new THREE.Mesh(createTerrainGeometry(quality.terrainColumns), solid(TERRAIN_VERTEX, TERRAIN_FRAGMENT)),
    new THREE.Mesh(createRockGeometry(quality.rocks, random), solid(ROCK_VERTEX, ROCK_FRAGMENT)),
    new THREE.Mesh(createLimbGeometry(trunks, layout.trunkSlot, quality.roots, random), solid(LIMB_VERTEX, LIMB_FRAGMENT)),
    new THREE.Mesh(createMushroomGeometry(colonies), solid(MUSHROOM_VERTEX, MUSHROOM_FRAGMENT)),
    new THREE.Mesh(createFoliageGeometry(quality.foliageClusters, random), solid(FOLIAGE_VERTEX, FOLIAGE_FRAGMENT)),
    new THREE.Mesh(createCrystalGeometry(quality.crystalClusters, random), solid(CRYSTAL_VERTEX, CRYSTAL_FRAGMENT)),
    new THREE.Mesh(screenGeometry, skyMaterial),
    new THREE.Mesh(createVineGeometry(quality.archVines, quality.canopyVines, random), additive(VINE_VERTEX, VINE_FRAGMENT)),
    new THREE.Mesh(createStrandGeometry(colonies, random), additive(STRAND_VERTEX, STRAND_FRAGMENT)),
    new THREE.Mesh(createSporeGeometry(quality.spores, quality.wisps, random), sporeMaterial),
  ];
  layers.forEach((mesh, order) => {
    mesh.renderOrder = order;
    // Every layer is placed in its vertex shader, so bounding volumes do not describe what is drawn.
    mesh.frustumCulled = false;
    scene.add(mesh);
  });

  // Light accumulates in a half-float target and is tone-mapped once, so overlaps keep their color.
  const hdr = renderer.extensions.has("EXT_color_buffer_half_float") || renderer.extensions.has("EXT_color_buffer_float");
  const targetType = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: targetType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false,
  });
  const bloomTargets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, {
    type: targetType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false,
  }));
  const downMaterial = postMaterial(BLOOM_DOWN_FRAGMENT, {
    uSource: { value: sceneTarget.texture },
    uTexel: { value: new THREE.Vector2() },
    uThreshold: { value: RAPIDS_COLOR.bloomThreshold },
  });
  const blurMaterial = postMaterial(BLOOM_BLUR_FRAGMENT, { uSource: { value: null }, uStep: { value: new THREE.Vector2() } });
  const compositeMaterial = postMaterial(COMPOSITE_FRAGMENT, {
    uScene: { value: sceneTarget.texture },
    uBloomMap: { value: bloomTargets[0].texture },
    uBloom: { value: 0 },
    uFringe: { value: 0 },
    uExposure: { value: RAPIDS_COLOR.exposure },
    uToneMap: { value: hdr ? 1 : 0 },
    uSaturation: { value: 1 },
    uColor: { value: 0 },
    uStoppedBrightness: { value: RAPIDS_COLOR.stoppedBrightness },
    uAspect: { value: 1 },
  });
  const post = new THREE.Mesh(screenGeometry, downMaterial);
  post.frustumCulled = false;
  const postScene = new THREE.Scene();
  postScene.add(post);
  const postCamera = new THREE.Camera();
  // Without a float target the sum clips early, so the layers are dimmed instead.
  const headroom = hdr ? 1 : 0.6;
  const bufferSize = new THREE.Vector2();
  const bloomTexel = new THREE.Vector2();
  const aim = new THREE.Vector3();
  const adrift = { x: 0, y: 0, roll: 0 };

  function pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    post.material = material;
    renderer.setRenderTarget(target);
    renderer.render(postScene, postCamera);
  }

  return {
    scene,
    camera,
    resize(aspect: number) {
      renderer.getDrawingBufferSize(bufferSize);
      const width = Math.max(1, bufferSize.x);
      const height = Math.max(1, bufferSize.y);
      sceneTarget.setSize(width, height);
      const bloomWidth = Math.max(1, Math.ceil(width / BLOOM_SCALE));
      const bloomHeight = Math.max(1, Math.ceil(height / BLOOM_SCALE));
      for (const target of bloomTargets) target.setSize(bloomWidth, bloomHeight);
      downMaterial.uniforms.uTexel.value.set(1 / width, 1 / height);
      bloomTexel.set(1 / bloomWidth, 1 / bloomHeight);
      camera.fov = rapidsFov(aspect);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      compositeMaterial.uniforms.uAspect.value = aspect;
      const halfHeight = Math.tan(camera.fov * Math.PI / 360);
      const pixel = 2 * halfHeight / height;
      skyMaterial.uniforms.uTan.value.set(halfHeight * aspect, halfHeight);
      skyMaterial.uniforms.uPixelAngle.value = pixel;
      shared.uPixel.value = pixel;
    },
    update(state: RapidsState) {
      const color = RAPIDS_COLOR;
      const chroma = state.chroma;
      const energy = state.glow * chroma;
      const surge = state.surge.phases;
      const flare = lerp(RAPIDS_SURGE.restrained, 1, chroma);
      const awaken = surge.awaken * flare;
      const charge = surge.charge * flare;
      const level = lerp(color.restrainedBrightness, color.quietBrightness + color.energyBrightness * state.glow, chroma) * headroom;

      // Travel is wrapped here, in double precision, so the shaders never see a large distance.
      shared.uTravel.value = state.travel % RAPIDS.period;
      shared.uPathPhase.value.set(
        rapidsPathPhase(state.travel, 0), rapidsPathPhase(state.travel, 1),
        rapidsPathPhase(state.travel, 2), rapidsPathPhase(state.travel, 3));
      shared.uWater.value = state.water;
      shared.uHue.value = rapidsHue(state);
      shared.uFlow.value = state.flow;
      shared.uWave.value = state.wave;
      shared.uSway.value = state.sway;
      shared.uNet.value = state.net;
      shared.uBeat.value = state.beat;
      shared.uGain.value = level;
      shared.uEnergy.value = energy;
      shared.uPulse.value = state.pulse * chroma;
      shared.uMids.value = state.mids * chroma;
      shared.uSparkle.value = state.sparkle * chroma;
      shared.uAwake.value = Math.min(1, color.restingNetwork + (1 - color.restingNetwork) * state.awake * chroma + awaken);
      shared.uHaze.value = color.haze + color.hazeSurge * awaken;
      shared.uMist.value.fromArray(color.mist).multiplyScalar((0.7 + 0.6 * state.glow + 1.2 * awaken) * headroom);
      shared.uGlow.value.fromArray(color.glow).multiplyScalar((0.45 + 0.7 * energy + 0.5 * state.bass * chroma + 2 * charge + awaken) * headroom);
      shared.uSurgeFront.value.fromArray(surge.fronts);
      shared.uSurgeGain.value.fromArray(surge.frontGains).multiplyScalar(flare);
      // The light at the end of the river: the direction of the place where it vanishes into the mist.
      shared.uAhead.value.copy(rapidsPathOffset(state.travel, 0.75 * RAPIDS.depth, aim)).normalize();

      // The camera floats one eye height above the centerline that places the water, drifting and bobbing
      // a little, aims a short way downstream and leans gently into the bends.
      rapidsCameraOffset(state, adrift);
      camera.position.set(adrift.x, adrift.y, 0);
      rapidsCameraAim(state.travel, aim);
      aim.x += 0.6 * adrift.x;
      aim.y += adrift.y;
      camera.lookAt(aim);
      camera.rotateZ(adrift.roll - rapidsBank(state.travel));
      camera.updateMatrixWorld();

      const skyUniforms = skyMaterial.uniforms;
      skyUniforms.uBasis.value.setFromMatrix4(camera.matrixWorld);
      skyUniforms.uDrift.value = state.drift;
      skyUniforms.uSky.value = level * (0.8 + 0.5 * state.awake * chroma + 0.8 * awaken);
      skyUniforms.uRibbon.value = level * (0.5 + 0.8 * state.mids * chroma + 1.5 * awaken);
      waterMaterial.uniforms.uSkyTint.value.fromArray(color.skyTint).multiplyScalar(level);
      sporeMaterial.uniforms.uActive.value = Math.min(1.5, state.sparkle + 1.2 * surge.awaken);
      sporeMaterial.uniforms.uSporeGain.value = level * (0.6 + 1.2 * state.sparkle * chroma + 1.5 * awaken);

      compositeMaterial.uniforms.uBloom.value = color.bloom * (lerp(0.7, 1, chroma) + color.bloomEnergy * energy + 0.4 * awaken);
      compositeMaterial.uniforms.uFringe.value = chroma * (color.fringe + color.fringeEnergy * energy + color.fringeSurge * surge.awaken);
      compositeMaterial.uniforms.uSaturation.value = lerp(color.restrainedSaturation, 1, chroma);
      compositeMaterial.uniforms.uColor.value = state.color;
    },
    render() {
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      pass(downMaterial, bloomTargets[0]);
      for (let blur = 0; blur < quality.bloomPasses; blur++) {
        // The second pass doubles the reach for a wide, soft halo.
        const spread = blur + 1;
        blurMaterial.uniforms.uSource.value = bloomTargets[0].texture;
        blurMaterial.uniforms.uStep.value.set(bloomTexel.x * spread, 0);
        pass(blurMaterial, bloomTargets[1]);
        blurMaterial.uniforms.uSource.value = bloomTargets[1].texture;
        blurMaterial.uniforms.uStep.value.set(0, bloomTexel.y * spread);
        pass(blurMaterial, bloomTargets[0]);
      }
      pass(compositeMaterial, null);
    },
    dispose() {
      for (const mesh of layers) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      for (const material of [downMaterial, blurMaterial, compositeMaterial]) material.dispose();
      waveTexture.dispose();
      veinTexture.dispose();
      layoutTexture.dispose();
      sceneTarget.dispose();
      for (const target of bloomTargets) target.dispose();
    },
  };
}
