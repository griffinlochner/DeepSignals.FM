import * as THREE from "three";
import {
  DEEP_RUNNER, DEEP_RUNNER_COLOR, DEEP_RUNNER_FLYBY, DEEP_RUNNER_NEBULA, DEEP_RUNNER_RIBBONS, DEEP_RUNNER_STREAKS,
  DEEP_RUNNER_VORTEX,
} from "./deepRunnerConfig";
import {
  createDeepRunnerRandom, deepRunnerFov, deepRunnerHueShift,
  type DeepRunnerFlyby, type DeepRunnerState, type deepRunnerQuality,
} from "./deepRunnerRuntime";
import {
  BACKDROP_FRAGMENT, BACKDROP_VERTEX, BODY_VERTEX, COMPOSITE_FRAGMENT, COMPOSITE_VERTEX, DEBRIS_FRAGMENT, DEBRIS_VERTEX,
  FAR_STAR_FRAGMENT, FAR_STAR_VERTEX, GATE_ENERGY_FRAGMENT, GATE_FRAGMENT, GATE_VERTEX, NEBULA_FRAGMENT, NEBULA_VERTEX,
  PLANET_FRAGMENT, RIBBON_FRAGMENT, RIBBON_VERTEX, RING_FRAGMENT, STREAK_FRAGMENT, STREAK_VERTEX,
} from "./deepRunnerShaders";

type DeepRunnerQuality = ReturnType<typeof deepRunnerQuality>;

const TAU = Math.PI * 2;
// Depth at which the backdrop places the vanishing point of the bent route.
const CORE_DEPTH = 600;
// Travel distances over which the tunnel haze and the speed rays move through one noise tile.
const HAZE_TRAVEL = 650;
const RAY_TRAVEL = 2800;
const FAR_STAR_RADIUS = 1100;
// Signal Runner's cyan, green and pink lead the star colors; violet, blue and amber are accents.
const STAR_HUES = [[0.5, 0.4], [0.64, 0.16], [0, 0.18], [0.25, 0.11], [0.375, 0.09], [0.875, 0.06]];

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

// Seamless RGBA tile; each channel is an independent four-octave value noise.
function createNoiseTexture(size: number) {
  const random = createDeepRunnerRandom(DEEP_RUNNER.seed ^ 0x1234567);
  const data = new Uint8Array(size * size * 4);
  const periods = [4, 8, 16, 32];
  const weights = [0.5, 0.27, 0.15, 0.08];
  for (let channel = 0; channel < 4; channel++) {
    const lattices = periods.map((period) => Float32Array.from({ length: period * period }, () => random()));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let value = 0;
        for (let octave = 0; octave < periods.length; octave++) {
          const period = periods[octave];
          const lattice = lattices[octave];
          const px = (x / size) * period;
          const py = (y / size) * period;
          const x0 = Math.floor(px);
          const y0 = Math.floor(py);
          const fx = px - x0;
          const fy = py - y0;
          const ux = fx * fx * (3 - 2 * fx);
          const uy = fy * fy * (3 - 2 * fy);
          const x1 = (x0 + 1) % period;
          const y1 = (y0 + 1) % period;
          const top = lerp(lattice[y0 * period + x0], lattice[y0 * period + x1], ux);
          const bottom = lerp(lattice[y1 * period + x0], lattice[y1 * period + x1], ux);
          value += weights[octave] * lerp(top, bottom, uy);
        }
        data[(y * size + x) * 4 + channel] = Math.max(0, Math.min(255, Math.round(((value - 0.5) * 1.9 + 0.5) * 255)));
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createQuadGeometry(left: number) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([left, -1, 0, 1, -1, 0, 1, 1, 0, left, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

// Stars fill three nested cylinders around the travel axis; their depth is advanced in the vertex shader.
function createStreakGeometry(count: number) {
  const random = createDeepRunnerRandom(DEEP_RUNNER.seed ^ 0x57a4);
  const origins = new Float32Array(count * 3);
  const stars = new Float32Array(count * 4);
  let star = 0;
  DEEP_RUNNER_STREAKS.forEach((layer, layerIndex) => {
    const last = layerIndex === DEEP_RUNNER_STREAKS.length - 1;
    const layerCount = last ? count - star : Math.min(count - star, Math.round(count * layer.share));
    for (let index = 0; index < layerCount; index++, star++) {
      const radius = Math.sqrt(lerp(layer.innerRadius ** 2, layer.outerRadius ** 2, random()));
      const angle = random() * TAU;
      origins[star * 3] = Math.cos(angle) * radius;
      origins[star * 3 + 1] = Math.sin(angle) * radius;
      origins[star * 3 + 2] = random() * layer.depth;
      let pick = random();
      let hue = STAR_HUES[0][0];
      for (const [position, weight] of STAR_HUES) {
        hue = position;
        if ((pick -= weight) <= 0) break;
      }
      stars[star * 4] = lerp(layer.sizeMin, layer.sizeMax, random() ** 2);
      stars[star * 4 + 1] = hue + (random() - 0.5) * 0.07;
      stars[star * 4 + 2] = random();
      stars[star * 4 + 3] = layerIndex;
    }
  });
  const geometry = createQuadGeometry(0);
  geometry.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(origins, 3));
  geometry.setAttribute("aStar", new THREE.InstancedBufferAttribute(stars, 4));
  geometry.instanceCount = count;
  return geometry;
}

// The distant sky: stars at a fixed radius, with a denser tilted band so turns of the route are easy to read.
function createFarStarGeometry(count: number) {
  const random = createDeepRunnerRandom(DEEP_RUNNER.seed ^ 0xfa57);
  const positions = new Float32Array(count * 3);
  const stars = new Float32Array(count * 4);
  const direction = new THREE.Vector3();
  const tilt = new THREE.Euler(1, 0, 0.4);
  for (let index = 0; index < count; index++) {
    const band = random() < 0.45;
    const longitude = random() * TAU;
    const height = band ? Math.sin((random() + random() + random() - 1.5) * 0.3) : random() * 2 - 1;
    const ring = Math.sqrt(1 - height * height);
    direction.set(Math.cos(longitude) * ring, height, Math.sin(longitude) * ring);
    if (band) direction.applyEuler(tilt);
    direction.multiplyScalar(FAR_STAR_RADIUS).toArray(positions, index * 3);
    stars[index * 4] = 1 + 2.2 * random() ** 4;
    stars[index * 4 + 1] = random();
    stars[index * 4 + 2] = random();
    stars[index * 4 + 3] = (0.2 + 0.8 * random() ** 2) * (band ? 0.7 : 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aStar", new THREE.BufferAttribute(stars, 4));
  return geometry;
}

// One strip shared by every ribbon; the vertex shader winds each instance into its own helix.
function createRibbonGeometry(segments: number, compact: boolean) {
  const random = createDeepRunnerRandom(DEEP_RUNNER.seed ^ 0x51b0);
  const ribbons = DEEP_RUNNER_RIBBONS.filter((ribbon) => !(compact && ribbon.detail));
  const positions = new Float32Array((segments + 1) * 6);
  const indices: number[] = [];
  for (let index = 0; index <= segments; index++) {
    positions.set([index / segments, -1, 0, index / segments, 1, 0], index * 6);
    const corner = index * 2;
    if (index < segments) indices.push(corner, corner + 1, corner + 2, corner + 1, corner + 3, corner + 2);
  }
  const shapes = new Float32Array(ribbons.length * 4);
  const looks = new Float32Array(ribbons.length * 4);
  const seeds = new Float32Array(ribbons.length);
  ribbons.forEach((ribbon, index) => {
    shapes.set([ribbon.radius, ribbon.turns, ribbon.phase, ribbon.width / 2], index * 4);
    looks.set([ribbon.hue, ribbon.hueTravel, ribbon.spin, ribbon.family], index * 4);
    seeds[index] = random();
  });
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.setAttribute("aRibbon", new THREE.InstancedBufferAttribute(shapes, 4));
  geometry.setAttribute("aRibbonLook", new THREE.InstancedBufferAttribute(looks, 4));
  geometry.setAttribute("aRibbonSeed", new THREE.InstancedBufferAttribute(seeds, 1));
  geometry.instanceCount = ribbons.length;
  return geometry;
}

function createRockGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.getAttribute("position");
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    // Corners shared by several faces get the same displacement, so the faceted surface stays closed.
    const lump = Math.sin(Math.round(x * 100) * 12.9898 + Math.round(y * 100) * 78.233 + Math.round(z * 100) * 37.719) * 43758.5453;
    const scale = 0.74 + 0.5 * (lump - Math.floor(lump));
    position.setXYZ(index, x * scale, y * scale, z * scale);
  }
  return geometry;
}

function additiveMaterial(parameters: THREE.ShaderMaterialParameters) {
  return new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthTest: true, depthWrite: false, ...parameters,
  });
}

// Solid bodies write depth so they hide the light behind them, and blend so they can fade in from the distance.
function solidMaterial(parameters: THREE.ShaderMaterialParameters) {
  return new THREE.ShaderMaterial({ transparent: true, depthTest: true, depthWrite: true, ...parameters });
}

export function createDeepRunnerField(renderer: THREE.WebGLRenderer, quality: DeepRunnerQuality) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(DEEP_RUNNER.fov, 1, DEEP_RUNNER.near, DEEP_RUNNER.far);
  const noise = createNoiseTexture(quality.noiseSize);

  // Uniform objects shared by reference between the layers that use them.
  const shared = {
    uBend: { value: new THREE.Vector2() },
    uHueShift: { value: 0 },
    uSaturation: { value: 1 },
    uTime: { value: 0 },
    uNoise: { value: noise },
  };
  const flybyShared = {
    uBend: shared.uBend,
    uHueShift: shared.uHueShift,
    uSaturation: shared.uSaturation,
    uSpawnDepth: { value: DEEP_RUNNER_FLYBY.spawnDepth },
    uGain: { value: 1 },
  };

  const backdropGeometry = new THREE.BufferGeometry();
  backdropGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const backdropMaterial = new THREE.ShaderMaterial({
    vertexShader: BACKDROP_VERTEX,
    fragmentShader: BACKDROP_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uNoise: shared.uNoise,
      uHueShift: shared.uHueShift,
      uSaturation: shared.uSaturation,
      uFrustum: { value: new THREE.Vector2(1, 1) },
      uRoll: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uCore: { value: 0 },
      uCoreSize: { value: 0.04 },
      uRays: { value: 0 },
      uRayDrift: { value: 0 },
      uHaze: { value: 0 },
      uHazeTravel: { value: 0 },
    },
  });
  const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial);
  backdrop.renderOrder = -1;

  const farStarGeometry = createFarStarGeometry(quality.farStars);
  const farStarMaterial = additiveMaterial({
    vertexShader: FAR_STAR_VERTEX,
    fragmentShader: FAR_STAR_FRAGMENT,
    depthTest: false,
    uniforms: {
      uHueShift: shared.uHueShift,
      uSaturation: shared.uSaturation,
      uTime: shared.uTime,
      uPixelScale: { value: 1 },
      uGain: { value: 1 },
      uTwinkle: { value: 0 },
    },
  });
  const farStars = new THREE.Points(farStarGeometry, farStarMaterial);
  farStars.renderOrder = 0;

  const nebulaGeometry = createQuadGeometry(-1);
  const nebulaCenters = new THREE.InstancedBufferAttribute(new Float32Array(quality.nebulae * 3), 3);
  const nebulaShapes = new THREE.InstancedBufferAttribute(new Float32Array(quality.nebulae * 4), 4);
  const nebulaLooks = new THREE.InstancedBufferAttribute(new Float32Array(quality.nebulae * 4), 4);
  for (const attribute of [nebulaCenters, nebulaShapes, nebulaLooks]) attribute.setUsage(THREE.DynamicDrawUsage);
  nebulaGeometry.setAttribute("aCenter", nebulaCenters);
  nebulaGeometry.setAttribute("aShape", nebulaShapes);
  nebulaGeometry.setAttribute("aLook", nebulaLooks);
  nebulaGeometry.instanceCount = 0;
  const nebulaMaterial = additiveMaterial({
    vertexShader: NEBULA_VERTEX,
    fragmentShader: NEBULA_FRAGMENT,
    uniforms: { ...shared, uSpawnDepth: { value: DEEP_RUNNER_NEBULA.spawnDepth }, uGain: { value: 1 } },
  });
  const nebulae = new THREE.Mesh(nebulaGeometry, nebulaMaterial);
  nebulae.renderOrder = 2;

  const ribbonGeometry = createRibbonGeometry(quality.ribbonSegments, quality.compact);
  const ribbonMaterial = additiveMaterial({
    vertexShader: RIBBON_VERTEX,
    fragmentShader: RIBBON_FRAGMENT,
    side: THREE.DoubleSide,
    uniforms: {
      uBend: shared.uBend,
      uHueShift: shared.uHueShift,
      uSaturation: shared.uSaturation,
      uTravel: { value: 0 },
      uPeriod: { value: DEEP_RUNNER_VORTEX.period },
      uDepth: { value: DEEP_RUNNER_VORTEX.depth },
      uBehind: { value: DEEP_RUNNER_VORTEX.behind },
      uSpin: { value: 0 },
      uFlow: { value: 0 },
      uPackets: { value: DEEP_RUNNER_VORTEX.packets },
      // A family is present while the cosine of its route angle is above this threshold.
      uPresence: {
        value: new THREE.Vector2(Math.cos(Math.PI * DEEP_RUNNER_VORTEX.outerPresence), Math.cos(Math.PI * DEEP_RUNNER_VORTEX.innerPresence)),
      },
      uGain: { value: 1 },
      uPulse: { value: 0 },
      uBass: { value: 0 },
    },
  });
  const ribbons = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
  ribbons.renderOrder = 3;

  const streakGeometry = createStreakGeometry(quality.streaks);
  const streakMaterial = additiveMaterial({
    vertexShader: STREAK_VERTEX,
    fragmentShader: STREAK_FRAGMENT,
    uniforms: {
      uBend: shared.uBend,
      uHueShift: shared.uHueShift,
      uSaturation: shared.uSaturation,
      uTime: shared.uTime,
      uTravel: { value: new THREE.Vector3() },
      uDepth: { value: new THREE.Vector3().fromArray(DEEP_RUNNER_STREAKS.map((layer) => layer.depth)) },
      uStreak: { value: new THREE.Vector3() },
      uLayerGain: { value: new THREE.Vector3().fromArray(DEEP_RUNNER_STREAKS.map((layer) => layer.gain)) },
      uViewport: { value: new THREE.Vector2(1, 1) },
      uPixelsPerUnit: { value: 1 },
      uMinWidth: { value: 1 },
      uMaxWidth: { value: 8 },
      uGain: { value: 1 },
      uTwinkle: { value: 0 },
    },
  });
  const streaks = new THREE.Mesh(streakGeometry, streakMaterial);
  streaks.renderOrder = 5;

  // Flyby features are pooled: one planet with an optional ring, one row of gates and one debris field.
  const planetGeometry = new THREE.SphereGeometry(1, quality.planetSegments, Math.round(quality.planetSegments * 0.6));
  const planetMaterial = solidMaterial({
    vertexShader: BODY_VERTEX,
    fragmentShader: PLANET_FRAGMENT,
    uniforms: {
      ...flybyShared,
      uNoise: shared.uNoise,
      uLight: { value: new THREE.Vector3(0, 0, -1) },
      uPlanet: { value: new THREE.Vector4() },
      uPlanetHue: { value: new THREE.Vector3() },
    },
  });
  const planet = new THREE.Mesh(planetGeometry, planetMaterial);
  planet.renderOrder = 1;
  const ringGeometry = new THREE.RingGeometry(DEEP_RUNNER_FLYBY.ringInner, DEEP_RUNNER_FLYBY.ringOuter, 96, 1);
  const ringMaterial = additiveMaterial({
    vertexShader: BODY_VERTEX,
    fragmentShader: RING_FRAGMENT,
    side: THREE.DoubleSide,
    uniforms: { ...flybyShared, uNoise: shared.uNoise, uRing: { value: new THREE.Vector4() } },
  });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.renderOrder = 4;
  // The ring lies in the planet's equatorial plane, across its cloud bands.
  ring.rotation.x = Math.PI / 2;
  const planetGroup = new THREE.Group();
  planetGroup.add(planet, ring);

  const gateCapacity = DEEP_RUNNER_FLYBY.gateMax;
  const gateGeometry = new THREE.TorusGeometry(1, 0.055, 10, 144);
  const gatePhases = new THREE.InstancedBufferAttribute(new Float32Array(gateCapacity), 1);
  gateGeometry.setAttribute("aGatePhase", gatePhases);
  const gateUniforms = { ...flybyShared, uTime: shared.uTime, uGateHue: { value: 0 }, uEnergy: { value: 0 }, uPulse: { value: 0 } };
  const gateMaterial = solidMaterial({ vertexShader: GATE_VERTEX, fragmentShader: GATE_FRAGMENT, uniforms: gateUniforms });
  const gates = new THREE.InstancedMesh(gateGeometry, gateMaterial, gateCapacity);
  gates.renderOrder = 1;
  const gateEnergyGeometry = new THREE.RingGeometry(0.72, 1.3, 128, 1);
  gateEnergyGeometry.setAttribute("aGatePhase", gatePhases);
  const gateEnergyMaterial = additiveMaterial({
    vertexShader: GATE_VERTEX, fragmentShader: GATE_ENERGY_FRAGMENT, side: THREE.DoubleSide, uniforms: gateUniforms,
  });
  const gateEnergy = new THREE.InstancedMesh(gateEnergyGeometry, gateEnergyMaterial, gateCapacity);
  gateEnergy.renderOrder = 4;
  const gateGroup = new THREE.Group();
  gateGroup.add(gates, gateEnergy);

  const debrisGeometry = createRockGeometry();
  const debrisTumbles = new Float32Array(quality.debris * 4);
  const debrisSeeds = new Float32Array(quality.debris);
  const tumbleRandom = createDeepRunnerRandom(DEEP_RUNNER.seed ^ 0xdeb5);
  const tumbleAxis = new THREE.Vector3();
  for (let index = 0; index < quality.debris; index++) {
    tumbleAxis.set(tumbleRandom() - 0.5, tumbleRandom() - 0.5, tumbleRandom() - 0.5).normalize().toArray(debrisTumbles, index * 4);
    debrisTumbles[index * 4 + 3] = (tumbleRandom() < 0.5 ? -1 : 1) * (0.05 + 0.3 * tumbleRandom());
    debrisSeeds[index] = tumbleRandom();
  }
  debrisGeometry.setAttribute("aTumble", new THREE.InstancedBufferAttribute(debrisTumbles, 4));
  debrisGeometry.setAttribute("aRockSeed", new THREE.InstancedBufferAttribute(debrisSeeds, 1));
  const debrisMaterial = solidMaterial({
    vertexShader: DEBRIS_VERTEX,
    fragmentShader: DEBRIS_FRAGMENT,
    uniforms: { ...flybyShared, uTime: shared.uTime, uCoreDirection: { value: new THREE.Vector3(0, 0, -1) } },
  });
  const debris = new THREE.InstancedMesh(debrisGeometry, debrisMaterial, quality.debris);
  debris.renderOrder = 1;

  planetGroup.visible = false;
  gateGroup.visible = false;
  debris.visible = false;
  scene.add(backdrop, farStars, planetGroup, gateGroup, debris, nebulae, ribbons, streaks);
  // Every layer is displaced in its vertex shader, so bounding volumes do not describe what is drawn.
  scene.traverse((object) => { object.frustumCulled = false; });

  // Additive light accumulates in a half-float target and is tone-mapped once, so overlaps keep their color.
  const hdr = renderer.extensions.has("EXT_color_buffer_half_float") || renderer.extensions.has("EXT_color_buffer_float");
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
  const compositeGeometry = new THREE.BufferGeometry();
  compositeGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const compositeMaterial = new THREE.ShaderMaterial({
    vertexShader: COMPOSITE_VERTEX,
    fragmentShader: COMPOSITE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uScene: { value: target.texture },
      uExposure: { value: DEEP_RUNNER_COLOR.exposure },
      uToneMap: { value: hdr ? 1 : 0 },
      uColor: { value: 0 },
      uStoppedBrightness: { value: DEEP_RUNNER_COLOR.stoppedBrightness },
      uAspect: { value: 1 },
    },
  });
  const composite = new THREE.Mesh(compositeGeometry, compositeMaterial);
  composite.frustumCulled = false;
  const compositeScene = new THREE.Scene();
  compositeScene.add(composite);
  const compositeCamera = new THREE.Camera();
  // Without a float target the sum clips early, so the layers are dimmed instead.
  const headroom = hdr ? 1 : 0.6;
  const bufferSize = new THREE.Vector2();
  const placement = new THREE.Object3D();
  let flybySerial = 0;
  let planetTurn = 0;

  // Lays out the pooled meshes for a newly spawned flyby from its seed.
  function configureFlyby(flyby: DeepRunnerFlyby) {
    const random = createDeepRunnerRandom(Math.floor(flyby.seed * 0xffffffff));
    const config = DEEP_RUNNER_FLYBY;
    if (flyby.kind === "planet") {
      planetGroup.scale.setScalar(flyby.radius);
      planetGroup.rotation.set(0.22 + 0.3 * random(), 0, flyby.tilt);
      planetTurn = random() * TAU;
      ring.visible = flyby.ringed;
      planetMaterial.uniforms.uPlanet.value.set(flyby.moon ? 0 : 9 + 16 * random(), 0.15 + 0.35 * random(), flyby.seed, flyby.moon ? 1 : 0);
      planetMaterial.uniforms.uPlanetHue.value.set(flyby.hue, flyby.hue + 0.12 + 0.2 * random(), flyby.hue + 0.45);
      // Lit from the route and from ahead: a crescent on approach that fills out as the planet comes alongside.
      planetMaterial.uniforms.uLight.value.set(-flyby.x, -flyby.y, -0.55 * Math.hypot(flyby.x, flyby.y)).normalize();
      ringMaterial.uniforms.uRing.value.set(config.ringInner, config.ringOuter, flyby.seed, flyby.hue + 0.3);
    } else if (flyby.kind === "gate") {
      const count = Math.min(gateCapacity, flyby.count);
      for (let index = 0; index < count; index++) {
        placement.position.set(0, 0, -index * flyby.spacing);
        placement.rotation.set(0, 0, random() * TAU);
        placement.scale.setScalar(flyby.radius * (index % 2 === 0 ? 1 : 0.9));
        placement.updateMatrix();
        gates.setMatrixAt(index, placement.matrix);
        gateEnergy.setMatrixAt(index, placement.matrix);
        gatePhases.setX(index, random());
      }
      gates.count = count;
      gateEnergy.count = count;
      gates.instanceMatrix.needsUpdate = true;
      gateEnergy.instanceMatrix.needsUpdate = true;
      gatePhases.needsUpdate = true;
      gateUniforms.uGateHue.value = flyby.hue;
    } else if (flyby.kind === "debris") {
      placement.rotation.set(0, 0, 0);
      for (let index = 0; index < quality.debris; index++) {
        // A few boulders among many small fragments, all clear of the route.
        const size = 1 + 6.5 * random() ** 3;
        const innerRadius = Math.max(config.debrisInnerRadius, config.debrisClearance + size * 1.8);
        const radius = lerp(innerRadius, config.debrisOuterRadius, Math.sqrt(random()));
        const angle = random() * TAU;
        placement.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, -random() * config.debrisLength);
        placement.scale.setScalar(size);
        placement.updateMatrix();
        debris.setMatrixAt(index, placement.matrix);
      }
      debris.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    scene,
    camera,
    resize(aspect: number) {
      renderer.getDrawingBufferSize(bufferSize);
      target.setSize(Math.max(1, bufferSize.x), Math.max(1, bufferSize.y));
      camera.fov = deepRunnerFov(aspect);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const slope = Math.tan(camera.fov * Math.PI / 360);
      backdropMaterial.uniforms.uFrustum.value.set(slope * aspect, slope);
      compositeMaterial.uniforms.uAspect.value = aspect;
      streakMaterial.uniforms.uViewport.value.copy(bufferSize);
      // Pixels per world unit at unit distance; sizes stay proportional to the viewport height.
      streakMaterial.uniforms.uPixelsPerUnit.value = bufferSize.y / (2 * slope);
      streakMaterial.uniforms.uMinWidth.value = Math.max(1, bufferSize.y / 900);
      streakMaterial.uniforms.uMaxWidth.value = Math.max(6, bufferSize.y * 0.011);
      farStarMaterial.uniforms.uPixelScale.value = Math.max(1, bufferSize.y / 760);
    },
    update(state: DeepRunnerState) {
      const chroma = state.chroma;
      const energy = state.glow * chroma;
      const color = DEEP_RUNNER_COLOR;
      const level = (color.restrainedBrightness + (1 - color.restrainedBrightness) * chroma + color.energyBrightness * energy) * headroom;
      shared.uBend.value.set(state.bendX, state.bendY);
      shared.uHueShift.value = deepRunnerHueShift(state);
      shared.uSaturation.value = color.restrainedSaturation + (1 - color.restrainedSaturation) * chroma;
      shared.uTime.value = state.time;
      camera.rotation.z = state.roll;
      farStars.quaternion.fromArray(state.heading);

      const backdropUniforms = backdropMaterial.uniforms;
      backdropUniforms.uRoll.value = state.roll;
      backdropUniforms.uCenter.value.set(state.bendX * CORE_DEPTH, state.bendY * CORE_DEPTH);
      backdropUniforms.uCore.value = color.coreIntensity * level * (0.4 + 0.6 * state.glow + 0.25 * state.pulse * chroma);
      backdropUniforms.uCoreSize.value = 0.035 + 0.05 * state.streak + 0.02 * state.bass * chroma;
      backdropUniforms.uRays.value = color.rayIntensity * level * state.streak * (0.6 + 0.4 * state.glow);
      backdropUniforms.uRayDrift.value = (state.travel / RAY_TRAVEL) % 1;
      backdropUniforms.uHaze.value = color.hazeIntensity * level * state.haze * (0.55 + 0.45 * state.glow);
      backdropUniforms.uHazeTravel.value = (state.travel / HAZE_TRAVEL) % 1;

      farStarMaterial.uniforms.uGain.value = color.farStarIntensity * headroom;
      farStarMaterial.uniforms.uTwinkle.value = 0.18 + 0.22 * state.sparkle * chroma;

      // Travel is wrapped per layer here, in double precision, so the shaders never see a large distance.
      const streakUniforms = streakMaterial.uniforms;
      DEEP_RUNNER_STREAKS.forEach((layer, index) => {
        streakUniforms.uTravel.value.setComponent(index, (state.travel * layer.parallax) % layer.depth);
        streakUniforms.uStreak.value.setComponent(index, state.streakLength * layer.stretch * layer.parallax);
      });
      streakUniforms.uGain.value = color.streakIntensity * level * (0.85 + 0.4 * state.streak);
      streakUniforms.uTwinkle.value = 0.12 + 0.3 * state.sparkle * chroma;

      const ribbonUniforms = ribbonMaterial.uniforms;
      ribbonUniforms.uTravel.value = state.travel % DEEP_RUNNER_VORTEX.period;
      ribbonUniforms.uSpin.value = state.spin;
      ribbonUniforms.uFlow.value = state.flow;
      ribbonUniforms.uGain.value = DEEP_RUNNER_VORTEX.gain * level * (1 + 0.5 * energy);
      ribbonUniforms.uPulse.value = state.pulse * chroma;
      ribbonUniforms.uBass.value = state.bass * chroma;

      let clouds = 0;
      for (const cloud of state.nebulae) {
        if (!cloud.active || clouds >= quality.nebulae) continue;
        nebulaCenters.setXYZ(clouds, cloud.x, cloud.y, cloud.z);
        nebulaShapes.setXYZW(clouds, cloud.size, cloud.aspect, cloud.rotation, cloud.curtain);
        nebulaLooks.setXYZW(clouds, cloud.hue, cloud.hueSpread, cloud.seed, cloud.gain);
        clouds += 1;
      }
      nebulae.visible = clouds > 0;
      nebulaGeometry.instanceCount = clouds;
      if (clouds > 0) {
        nebulaCenters.needsUpdate = true;
        nebulaShapes.needsUpdate = true;
        nebulaLooks.needsUpdate = true;
      }
      nebulaMaterial.uniforms.uGain.value = DEEP_RUNNER_NEBULA.gain * level * (0.7 + 0.5 * energy);

      const { flyby } = state;
      if (flyby.serial !== flybySerial) {
        flybySerial = flyby.serial;
        configureFlyby(flyby);
      }
      planetGroup.visible = flyby.kind === "planet";
      gateGroup.visible = flyby.kind === "gate";
      debris.visible = flyby.kind === "debris";
      planetGroup.position.set(flyby.x, flyby.y, flyby.z);
      // The planet turns on the frozen animation clock.
      planet.rotation.y = planetTurn + state.time * 0.02;
      gateGroup.position.z = flyby.z;
      debris.position.z = flyby.z;
      flybyShared.uGain.value = level;
      gateUniforms.uEnergy.value = energy;
      gateUniforms.uPulse.value = state.pulse * chroma;
      debrisMaterial.uniforms.uCoreDirection.value.set(state.bendX * CORE_DEPTH, state.bendY * CORE_DEPTH, -1).normalize();

      compositeMaterial.uniforms.uColor.value = state.color;
    },
    render() {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(compositeScene, compositeCamera);
    },
    dispose() {
      for (const geometry of [backdropGeometry, farStarGeometry, nebulaGeometry, ribbonGeometry, streakGeometry, planetGeometry,
        ringGeometry, gateGeometry, gateEnergyGeometry, debrisGeometry, compositeGeometry]) geometry.dispose();
      for (const material of [backdropMaterial, farStarMaterial, nebulaMaterial, ribbonMaterial, streakMaterial, planetMaterial,
        ringMaterial, gateMaterial, gateEnergyMaterial, debrisMaterial, compositeMaterial]) material.dispose();
      for (const mesh of [gates, gateEnergy, debris]) mesh.dispose();
      noise.dispose();
      target.dispose();
    },
  };
}
