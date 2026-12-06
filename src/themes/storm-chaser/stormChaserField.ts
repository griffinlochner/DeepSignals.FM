import * as THREE from "three";
import {
  STORM, STORM_COLOR, STORM_LIGHTNING, STORM_RIBBONS, STORM_ROAD, STORM_SKY, STORM_SURGE, STORM_TERRAIN,
} from "./stormChaserConfig";
import {
  createStormRandom, stormBank, stormCameraAim, stormFov, stormHue, stormPathPhase,
  type StormState, type StormStrike, type stormQuality,
} from "./stormChaserRuntime";
import {
  BLOOM_BLUR_FRAGMENT, BLOOM_DOWN_FRAGMENT, BOLT_FRAGMENT, BOLT_VERTEX, BOX_FRAGMENT, BOX_VERTEX, COMPOSITE_FRAGMENT,
  CRYSTAL_FRAGMENT, CRYSTAL_VERTEX, GATE_FRAGMENT, GATE_VERTEX, POST_VERTEX, RIBBON_FRAGMENT, RIBBON_VERTEX, ROAD_FRAGMENT,
  ROAD_VERTEX, SKY_FRAGMENT, SKY_VERTEX, TERRAIN_FRAGMENT, TERRAIN_VERTEX,
} from "./stormChaserShaders";

type StormQuality = ReturnType<typeof stormQuality>;

const TAU = Math.PI * 2;
const SPAN = STORM.depth + STORM.behind;
const BLOOM_SCALE = 4;

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

// Tileable cloud texture. r: height of rounded billows (two scales of cell noise), gb: its gradient,
// a: soft fractal noise. The gradient lets one fetch light the clouds' relief.
function createNoiseTexture() {
  const size = STORM_SKY.noiseSize;
  const random = createStormRandom(STORM.seed ^ 0xc10d);
  const billows = [{ cells: 5, weight: 0.62 }, { cells: 11, weight: 0.38 }]
    .map((octave) => ({ ...octave, points: Float32Array.from({ length: octave.cells * octave.cells * 2 }, random) }));
  const lattices = [4, 8, 16, 32].map((cells) => ({ cells, values: Float32Array.from({ length: cells * cells }, random) }));
  const height = new Float32Array(size * size);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let billow = 0;
      for (const { cells, weight, points } of billows) {
        const gx = x / size * cells;
        const gy = y / size * cells;
        const cx = Math.floor(gx);
        const cy = Math.floor(gy);
        let nearest = 4;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const point = (((cy + oy + cells) % cells) * cells + (cx + ox + cells) % cells) * 2;
            const dx = gx - (cx + ox + points[point]);
            const dy = gy - (cy + oy + points[point + 1]);
            nearest = Math.min(nearest, dx * dx + dy * dy);
          }
        }
        billow += weight * Math.max(0, 1 - nearest / 0.72);
      }
      height[y * size + x] = billow;
      let soft = 0;
      let amplitude = 0.5;
      for (const { cells, values } of lattices) {
        const gx = x / size * cells;
        const gy = y / size * cells;
        const cx = Math.floor(gx);
        const cy = Math.floor(gy);
        const fx = (gx - cx) * (gx - cx) * (3 - 2 * (gx - cx));
        const fy = (gy - cy) * (gy - cy) * (3 - 2 * (gy - cy));
        const x1 = (cx + 1) % cells;
        const y1 = (cy + 1) % cells;
        soft += amplitude * lerp(
          lerp(values[cy * cells + cx], values[cy * cells + x1], fx),
          lerp(values[y1 * cells + cx], values[y1 * cells + x1], fx), fy);
        amplitude *= 0.5;
      }
      data[(y * size + x) * 4] = Math.round(255 * Math.min(1, billow));
      data[(y * size + x) * 4 + 3] = Math.round(255 * Math.min(1, soft / 0.9375));
    }
  }
  const slope = size / (2 * STORM_SKY.noiseGradientRange);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) * slope;
      const dy = (height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]) * slope;
      data[(y * size + x) * 4 + 1] = Math.round(255 * Math.max(0, Math.min(1, 0.5 + 0.5 * dx)));
      data[(y * size + x) * 4 + 2] = Math.round(255 * Math.max(0, Math.min(1, 0.5 + 0.5 * dy)));
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // No mipmaps: the vortex winds the texture around a seam that mip selection would draw as a line.
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// A grid of quads whose vertices come from `vertex(column, row)`; the shaders give them their places.
function createGrid<T extends THREE.BufferGeometry>(
  geometry: T, columns: number, rows: number, vertex: (column: number, row: number) => readonly [number, number, number],
) {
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
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function createRoadGeometry(rows: number) {
  // Across: bottom of the left fascia, left edge, right edge, bottom of the right fascia.
  const across = [[-1, 1], [-1, 0], [1, 0], [1, 1]] as const;
  return createGrid(new THREE.BufferGeometry(), 3, rows, (column, row) => [across[column][0], across[column][1], row / rows]);
}

function createTerrainGeometry(columns: number) {
  // One more row than the span holds, because the rows slide back by up to one spacing.
  const rows = SPAN / STORM_TERRAIN.rowSpacing + 1;
  const sides = [-1, 1].map((side) => createGrid(new THREE.BufferGeometry(), columns, rows, (column, row) => [column / columns, side, row]));
  const perSide = sides[0].getAttribute("position").count;
  const positions = new Float32Array(perSide * 6);
  const indices: number[] = [];
  sides.forEach((side, index) => {
    positions.set(side.getAttribute("position").array, index * perSide * 3);
    for (const vertex of side.getIndex()!.array) indices.push(vertex + index * perSide);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function instanced(source: THREE.BufferGeometry, attributes: Record<string, THREE.InstancedBufferAttribute>) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(source.getIndex());
  for (const name of ["position", "normal", "uv"]) {
    if (source.hasAttribute(name)) geometry.setAttribute(name, source.getAttribute(name));
  }
  let count = 0;
  for (const [name, attribute] of Object.entries(attributes)) {
    geometry.setAttribute(name, attribute);
    count = attribute.count;
  }
  geometry.instanceCount = count;
  return geometry;
}

// Guideposts on both sides of the road and pylons under both edges of the deck, in one instanced draw.
function createBoxGeometry() {
  const instances: number[] = [];
  for (let post = 0; post < SPAN / STORM_ROAD.postSpacing; post++) {
    for (const side of [-1, 1]) instances.push(post * STORM_ROAD.postSpacing, side, 0);
  }
  for (let pylon = 0; pylon < SPAN / STORM_ROAD.pylonSpacing; pylon++) {
    for (const side of [-1, 1]) instances.push(pylon * STORM_ROAD.pylonSpacing, side, 1);
  }
  return instanced(new THREE.BoxGeometry(1, 1, 1), { aInstance: new THREE.InstancedBufferAttribute(Float32Array.from(instances), 3) });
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
function createCrystalGeometry(clusters: number) {
  const random = createStormRandom(STORM.seed ^ 0xc457);
  const places: number[] = [];
  const shapes: number[] = [];
  for (let cluster = 0; cluster < clusters; cluster++) {
    const base = (cluster + 0.2 + 0.6 * random()) * SPAN / clusters;
    const hue = random();
    const members = 3 + Math.floor(random() * 2);
    for (let member = 0; member < members; member++) {
      const away = member === 0 ? 0 : (random() < 0.5 ? -1 : 1) * lerp(1.2, 3.4, random());
      const along = member === 0 ? 0 : lerp(-3, 3, random());
      places.push((base + along + SPAN) % SPAN, cluster + 1, away, member === 0 ? lerp(3.4, 5.6, random()) : lerp(1.3, 2.8, random()));
      shapes.push(0.07 * away + lerp(-0.07, 0.07, random()), 0.05 * along + lerp(-0.07, 0.07, random()), random() * TAU, hue + lerp(-0.08, 0.08, random()));
    }
  }
  return instanced(createCrystalShape(), {
    aPlace: new THREE.InstancedBufferAttribute(Float32Array.from(places), 4),
    aShape: new THREE.InstancedBufferAttribute(Float32Array.from(shapes), 4),
  });
}

// Two concentric hexagonal rings at each gate.
function createGateGeometry() {
  const gates: number[] = [];
  for (let gate = 0; gate < SPAN / STORM_ROAD.gateSpacing; gate++) {
    for (const ring of [0, 1]) gates.push((gate + 0.5) * STORM_ROAD.gateSpacing, ring);
  }
  return instanced(new THREE.TorusGeometry(1, 0.02, 4, 6), { aGate: new THREE.InstancedBufferAttribute(Float32Array.from(gates), 2) });
}

function createRibbonGeometry(segments: number, detail: boolean) {
  const ribbons = STORM_RIBBONS.filter((ribbon) => detail || !ribbon.detail);
  const strip = createGrid(new THREE.BufferGeometry(), segments, 1, (column, row) => [column / segments, row * 2 - 1, 0]);
  return instanced(strip, {
    aRibbon: new THREE.InstancedBufferAttribute(
      Float32Array.from(ribbons.flatMap((ribbon) => [ribbon.azimuth, ribbon.elevation, ribbon.span, ribbon.amplitude])), 4),
    aLook: new THREE.InstancedBufferAttribute(
      Float32Array.from(ribbons.flatMap((ribbon) => [ribbon.hue, ribbon.width, ribbon.phase, ribbon.tilt])), 4),
  });
}

// Every bolt slot owns a fixed run of quads, rewritten in place when its strike changes.
function createBoltGeometry() {
  const quads = STORM_LIGHTNING.slots * STORM_LIGHTNING.segments;
  const segments = new THREE.BufferAttribute(new Float32Array(quads * 16), 4);
  const params = new THREE.BufferAttribute(new Float32Array(quads * 16), 4);
  segments.setUsage(THREE.DynamicDrawUsage);
  params.setUsage(THREE.DynamicDrawUsage);
  const indices = new Uint16Array(quads * 6);
  for (let quad = 0; quad < quads; quad++) indices.set([0, 1, 2, 2, 1, 3].map((corner) => quad * 4 + corner), quad * 6);
  const geometry = new THREE.BufferGeometry();
  // The vertex shader reads everything from the two custom attributes, but a draw needs a position.
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(quads * 12), 3));
  geometry.setAttribute("aSegment", segments);
  geometry.setAttribute("aParams", params);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return { geometry, segments, params };
}

// Grows a forked bolt from a strike's seed into its slot: a jittered walk whose forks split off at an angle.
function createBoltWriter(segments: Float32Array, params: Float32Array) {
  const capacity = STORM_LIGHTNING.segments;
  let random = Math.random;
  let slot = 0;
  let used = 0;

  function emit(ax: number, ay: number, bx: number, by: number, thickness: number, order: number) {
    if (used >= capacity) return;
    for (let corner = 0; corner < 4; corner++) {
      const offset = ((slot * capacity + used) * 4 + corner) * 4;
      segments[offset] = ax;
      segments[offset + 1] = Math.max(0, ay);
      segments[offset + 2] = bx;
      segments[offset + 3] = Math.max(0, by);
      params[offset] = corner < 2 ? -1 : 1;
      params[offset + 1] = corner % 2;
      params[offset + 2] = thickness;
      // The whole part is the slot; the fraction is how far along the bolt this segment appears.
      params[offset + 3] = slot + Math.min(0.999, Math.max(0, order));
    }
    used++;
  }

  function branch(
    x: number, y: number, tx: number, ty: number, steps: number, thickness: number,
    order: number, orderEnd: number, depth: number, forkChance: number,
  ) {
    const dx = tx - x;
    const dy = ty - y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-4) return;
    let px = x;
    let py = y;
    let wander = 0;
    for (let step = 1; step <= steps && used < capacity; step++) {
      const t = step / steps;
      wander = wander * 0.88 + (random() - 0.5) * 1.3 * length / steps;
      const cx = x + dx * t - dy / length * wander;
      const cy = y + dy * t + dx / length * wander;
      const at = lerp(order, orderEnd, t);
      emit(px, py, cx, cy, thickness * (1 - 0.45 * t), at);
      if (depth < 2 && step < steps && random() < forkChance) {
        const turn = (random() < 0.5 ? -1 : 1) * lerp(0.35, 0.95, random());
        const reach = length * ((1 - t) * lerp(0.35, 0.8, random()) + 0.08);
        const cos = Math.cos(turn) / length;
        const sin = Math.sin(turn) / length;
        branch(
          cx, cy, cx + (dx * cos - dy * sin) * reach, cy + (dx * sin + dy * cos) * reach,
          Math.max(3, Math.round(steps * 0.5)), thickness * 0.55, at, Math.min(1, at + 0.6 * (orderEnd - order)), depth + 1, forkChance * 0.6);
      }
      px = cx;
      py = cy;
    }
  }

  return (index: number, strike: StormStrike) => {
    slot = index;
    used = 0;
    random = createStormRandom(strike.seed);
    if (strike.kind !== 2) {
      const steps = 14 + Math.round(6 * random());
      const thickness = 0.55 + 0.4 * strike.strength;
      const forkChance = 0.16 + 0.14 * Math.min(1, strike.strength);
      if (strike.kind === 0) {
        branch(strike.azimuth, strike.elevation, strike.azimuth + (random() - 0.5) * 0.16, 0, steps, thickness, 0, 1, 0, forkChance);
      } else {
        // Out of the cloud top, up and away from the middle of the storm.
        const angle = lerp(0.15, 0.6, random()) * Math.PI;
        const reach = 0.24 + 0.2 * random() + 0.1 * strike.strength;
        branch(
          strike.azimuth, strike.elevation,
          strike.azimuth + Math.cos(angle) * reach * (strike.azimuth < 0 ? -1 : 1), strike.elevation + Math.sin(angle) * reach * 0.8,
          steps, thickness, 0, 1, 0, forkChance * 1.5);
      }
    }
    for (let rest = used; rest < capacity; rest++) {
      for (let corner = 0; corner < 4; corner++) {
        const offset = ((slot * capacity + rest) * 4 + corner) * 4;
        params[offset + 2] = 0;
        params[offset + 3] = slot;
      }
    }
  };
}

function postMaterial(fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"]) {
  return new THREE.ShaderMaterial({ vertexShader: POST_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });
}

export function createStormField(renderer: THREE.WebGLRenderer, quality: StormQuality) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(STORM.fov, 1, STORM.near, STORM.far);
  const slots = STORM_LIGHTNING.slots;

  // Uniform objects shared by reference between the layers that use them.
  const shared = {
    uTravel: { value: 0 },
    uPathPhase: { value: new THREE.Vector4() },
    uHue: { value: STORM_COLOR.hueStart as number },
    uFlow: { value: 0 },
    uBeat: { value: 0 },
    uGain: { value: 1 },
    uEnergy: { value: 0 },
    uPulse: { value: 0 },
    uMist: { value: new THREE.Vector3().fromArray(STORM_COLOR.mist) },
    uStormGlow: { value: new THREE.Vector3() },
    uSurgeFront: { value: new THREE.Vector2() },
    uSurgeGain: { value: new THREE.Vector2() },
  };

  const noiseTexture = createNoiseTexture();
  // The far plane triangle of the sky and the passes of the post chain share one triangle.
  const screenGeometry = new THREE.BufferGeometry();
  screenGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

  const solid = (vertexShader: string, fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"] = {}) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, side: THREE.DoubleSide, uniforms: { ...shared, ...uniforms } });
  const additive = (vertexShader: string, fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"]) =>
    new THREE.ShaderMaterial({
      vertexShader, fragmentShader, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...shared, ...uniforms },
    });

  const roadGeometry = createRoadGeometry(quality.roadRows);
  const roadMaterial = solid(ROAD_VERTEX, ROAD_FRAGMENT);
  const terrainGeometry = createTerrainGeometry(quality.terrainColumns);
  const terrainMaterial = solid(TERRAIN_VERTEX, TERRAIN_FRAGMENT);
  const boxGeometry = createBoxGeometry();
  const boxMaterial = solid(BOX_VERTEX, BOX_FRAGMENT, { uPixel: { value: 0.001 } });
  const crystalGeometry = createCrystalGeometry(quality.crystalClusters);
  const crystalMaterial = solid(CRYSTAL_VERTEX, CRYSTAL_FRAGMENT);
  const gateGeometry = createGateGeometry();
  const gateMaterial = solid(GATE_VERTEX, GATE_FRAGMENT);

  const ribbonGeometry = createRibbonGeometry(quality.ribbonSegments, quality.detailRibbons);
  const ribbonMaterial = additive(RIBBON_VERTEX, RIBBON_FRAGMENT, {
    uRibbonClock: { value: 0 }, uRibbonEnergy: { value: 0 }, uRibbonGain: { value: 0 },
  });

  const flashes = Array.from({ length: slots }, () => new THREE.Vector4(0, 0, 1, 0));
  const flashColors = Array.from({ length: slots }, () => new THREE.Vector3());
  // The sky is premultiplied over the ribbons drawn before it, so the clouds and the haze hide them.
  const skyMaterial = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    defines: quality.skyDetail ? { STORM_DETAIL: "" } : {},
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      ...shared,
      uBasis: { value: new THREE.Matrix3() },
      uTan: { value: new THREE.Vector2(1, 1) },
      uNoise: { value: noiseTexture },
      uDrift: { value: 0 },
      uSpin: { value: 0 },
      uFlash: { value: flashes },
      uFlashColor: { value: flashColors },
      uInner: { value: 0 },
      uVortex: { value: 0 },
      uPixelAngle: { value: 0.001 },
      uGalaxy: { value: new THREE.Vector2(0.6, 0.5) },
      uPlanet: { value: new THREE.Vector2(-0.65, 0.48) },
    },
  });

  const bolts = createBoltGeometry();
  const writeBolt = createBoltWriter(bolts.segments.array as Float32Array, bolts.params.array as Float32Array);
  const boltLevels = Array.from({ length: slots }, () => new THREE.Vector2());
  const builtSerials = new Array<number>(slots).fill(0);
  const boltMaterial = additive(BOLT_VERTEX, BOLT_FRAGMENT, {
    uBolt: { value: boltLevels },
    uBoltColor: { value: flashColors },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uWidth: { value: 1.5 },
  });

  const road = new THREE.Mesh(roadGeometry, roadMaterial);
  const terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
  const boxes = new THREE.Mesh(boxGeometry, boxMaterial);
  const crystals = new THREE.Mesh(crystalGeometry, crystalMaterial);
  const gates = new THREE.Mesh(gateGeometry, gateMaterial);
  const ribbons = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
  const sky = new THREE.Mesh(screenGeometry, skyMaterial);
  const lightning = new THREE.Mesh(bolts.geometry, boltMaterial);
  // The scenery writes depth first; then the ribbons, the sky over them (only where nothing nearer was
  // drawn) and the bolts in front of the clouds.
  [road, terrain, boxes, crystals, gates, ribbons, sky, lightning].forEach((mesh, order) => {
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
    uThreshold: { value: STORM_COLOR.bloomThreshold },
  });
  const blurMaterial = postMaterial(BLOOM_BLUR_FRAGMENT, { uSource: { value: null }, uStep: { value: new THREE.Vector2() } });
  const compositeMaterial = postMaterial(COMPOSITE_FRAGMENT, {
    uScene: { value: sceneTarget.texture },
    uBloomMap: { value: bloomTargets[0].texture },
    uBloom: { value: 0 },
    uFringe: { value: 0 },
    uExposure: { value: STORM_COLOR.exposure },
    uToneMap: { value: hdr ? 1 : 0 },
    uSaturation: { value: 1 },
    uColor: { value: 0 },
    uStoppedBrightness: { value: STORM_COLOR.stoppedBrightness },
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
  const glow = new THREE.Vector3();
  const strikeColor = new THREE.Vector3();
  const restrainedColor = new THREE.Vector3().fromArray(STORM_LIGHTNING.restrainedColor);
  const steadyGlow = new THREE.Vector3().fromArray(STORM_COLOR.stormGlow);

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
      camera.fov = stormFov(aspect);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      compositeMaterial.uniforms.uAspect.value = aspect;
      const halfHeight = Math.tan(camera.fov * Math.PI / 360);
      const pixel = 2 * halfHeight / height;
      skyMaterial.uniforms.uTan.value.set(halfHeight * aspect, halfHeight);
      skyMaterial.uniforms.uPixelAngle.value = pixel;
      boxMaterial.uniforms.uPixel.value = pixel;
      boltMaterial.uniforms.uViewport.value.set(width, height);
      boltMaterial.uniforms.uWidth.value = Math.max(1.4, height / 560);
      // The galaxy and the planet keep to the upper corners of whatever shape the viewport is.
      const halfAcross = Math.atan(halfHeight * aspect);
      const topEdge = camera.fov * Math.PI / 360 + Math.atan(0.05);
      skyMaterial.uniforms.uGalaxy.value.set(Math.min(0.66, 0.72 * halfAcross), Math.min(0.66, 0.8 * topEdge));
      skyMaterial.uniforms.uPlanet.value.set(-Math.min(0.7, 0.76 * halfAcross), Math.min(0.6, 0.74 * topEdge));
    },
    update(state: StormState) {
      const color = STORM_COLOR;
      const chroma = state.chroma;
      const energy = state.glow * chroma;
      const surge = state.surge.phases;
      const flare = lerp(STORM_SURGE.restrained, 1, chroma);
      const violence = surge.storm * flare;
      const level = lerp(color.restrainedBrightness, color.quietBrightness + color.energyBrightness * state.glow, chroma) * headroom;

      // Travel is wrapped here, in double precision, so the shaders never see a large distance.
      shared.uTravel.value = state.travel % STORM.period;
      shared.uPathPhase.value.set(
        stormPathPhase(state.travel, 0), stormPathPhase(state.travel, 1),
        stormPathPhase(state.travel, 2), stormPathPhase(state.travel, 3));
      shared.uHue.value = stormHue(state);
      shared.uFlow.value = state.flow;
      shared.uBeat.value = state.beat;
      shared.uGain.value = level;
      shared.uEnergy.value = energy;
      shared.uPulse.value = state.pulse * chroma;
      shared.uSurgeFront.value.fromArray(surge.fronts);
      shared.uSurgeGain.value.fromArray(surge.frontGains).multiplyScalar(flare);

      // The camera sits one eye height above the centerline that places the road, aims a little way down
      // it and rolls with the bank of the surface under it.
      camera.lookAt(stormCameraAim(state.travel, aim));
      camera.rotateZ(-stormBank(state.travel));
      camera.updateMatrixWorld();
      skyMaterial.uniforms.uBasis.value.setFromMatrix4(camera.matrixWorld);

      // Each strike lights the cloud around its origin, and a share of every flash reaches the haze, the
      // road and the terrain along with the storm's steady underglow.
      glow.copy(steadyGlow).multiplyScalar((0.3 + 0.7 * state.storm + 0.8 * violence) * headroom);
      for (let index = 0; index < slots; index++) {
        const strike = state.lightning.strikes[index];
        if (strike.serial !== builtSerials[index]) {
          builtSerials[index] = strike.serial;
          writeBolt(index, strike);
          bolts.segments.needsUpdate = true;
          bolts.params.needsUpdate = true;
        }
        const brightness = strike.envelope * strike.strength * headroom;
        strikeColor.fromArray(STORM_LIGHTNING.colors[strike.color]).lerp(restrainedColor, 1 - chroma);
        flashColors[index].copy(strikeColor);
        flashes[index].set(strike.azimuth, strike.elevation, 1 / (strike.radius * strike.radius), 1.4 * brightness);
        boltLevels[index].set(strike.kind === 2 ? 0 : brightness, strike.reveal);
        glow.addScaledVector(strikeColor, color.flashSpill * brightness);
      }
      shared.uStormGlow.value.copy(glow);

      const skyUniforms = skyMaterial.uniforms;
      skyUniforms.uDrift.value = state.drift;
      skyUniforms.uSpin.value = state.spin;
      skyUniforms.uInner.value = (0.18 + 0.6 * state.storm + 1.5 * violence) * level;
      skyUniforms.uVortex.value = (0.45 + 0.6 * state.storm + 0.5 * state.bass * chroma + 1.8 * surge.charge * flare + 0.8 * violence) * headroom;

      ribbonMaterial.uniforms.uRibbonClock.value = state.ribbon;
      ribbonMaterial.uniforms.uRibbonEnergy.value = Math.min(1.5, state.mids + 1.2 * surge.storm);
      ribbonMaterial.uniforms.uRibbonGain.value = level * (0.55 + 0.6 * state.mids * chroma + 1.6 * violence);

      compositeMaterial.uniforms.uBloom.value = color.bloom * (lerp(0.7, 1, chroma) + color.bloomEnergy * energy + 0.4 * violence);
      compositeMaterial.uniforms.uFringe.value = chroma * (color.fringe + color.fringeEnergy * energy + color.fringeSurge * surge.storm);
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
      for (const geometry of [roadGeometry, terrainGeometry, boxGeometry, crystalGeometry, gateGeometry, ribbonGeometry,
        bolts.geometry, screenGeometry]) geometry.dispose();
      for (const material of [roadMaterial, terrainMaterial, boxMaterial, crystalMaterial, gateMaterial, ribbonMaterial, skyMaterial,
        boltMaterial, downMaterial, blurMaterial, compositeMaterial]) material.dispose();
      noiseTexture.dispose();
      sceneTarget.dispose();
      for (const target of bloomTargets) target.dispose();
    },
  };
}
