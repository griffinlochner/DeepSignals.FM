import * as THREE from "three";
import {
  HORIZON, HORIZON_CAPTURE, HORIZON_COLOR, HORIZON_JET, HORIZON_KICK, HORIZON_LIGHTNING, HORIZON_MATTER, HORIZON_MOON,
  HORIZON_NEBULA, HORIZON_PLANETS, HORIZON_SURGE,
} from "./eventHorizonConfig";
import {
  createHorizonRandom, horizonCameraPose, horizonCloudBelt, horizonFraming, horizonHue, horizonPlanetPosition,
  type HorizonState, type HorizonStrike, type horizonQuality,
} from "./eventHorizonRuntime";
import {
  BLOOM_BLUR_FRAGMENT, BLOOM_DOWN_FRAGMENT, BOLT_FRAGMENT, BOLT_VERTEX, COMPOSITE_FRAGMENT, DEBRIS_VERTEX, GRAIN_FRAGMENT,
  LENS_FRAGMENT, LENS_VERTEX, MATTER_VERTEX, POST_VERTEX,
} from "./eventHorizonShaders";

type HorizonQuality = ReturnType<typeof horizonQuality>;

const TAU = Math.PI * 2;
const BLOOM_SCALE = 4;
const BODIES = HORIZON_PLANETS.length + 2;
// Per kind of capture: grain size multiplier, brightness and the colour of the cold debris.
const CAPTURE_LOOK = [
  { size: 1, gain: 1, tint: [0.5, 0.3, 0.2] },
  { size: 1.6, gain: 0.9, tint: [0.6, 0.45, 0.36] },
  { size: 9, gain: 0.1, tint: [0.12, 0.32, 0.6] },
] as const;

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

// Tileable cloud texture. r: height of rounded billows (two scales of cell noise), gb: its gradient,
// a: soft fractal noise. The gradient lets one fetch light the clouds' relief.
function createNoiseTexture() {
  const size = HORIZON.noiseSize;
  const random = createHorizonRandom(HORIZON.seed ^ 0xc10d);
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
  const slope = size / (2 * HORIZON.noiseGradientRange);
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
  // No mipmaps: the disk and the shells wind the texture around a seam that mip selection would draw as a line.
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// One quad drawn once per grain; the vertex shaders place and size it.
function createGrainGeometry(attributes: Record<string, { data: Float32Array; size: number }>, count: number) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  for (const [name, { data, size }] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
  }
  geometry.instanceCount = count;
  return geometry;
}

// Dust on tilted orbits, the asteroid belt and the grains of the inward streams.
function createMatterGeometry(quality: HorizonQuality) {
  const random = createHorizonRandom(HORIZON.seed ^ 0x3a77);
  const matter = HORIZON_MATTER;
  const count = quality.dust + quality.belt + quality.streams;
  const orbit = new Float32Array(count * 4);
  const look = new Float32Array(count * 4);
  const type = new Float32Array(count);
  const turnsAt = (radius: number) => Math.max(1, Math.round(matter.turnsAtTen * Math.pow(radius / 10, -1.5)));
  for (let index = 0; index < count; index++) {
    const kind = index < quality.dust ? 0 : index < quality.dust + quality.belt ? 1 : 2;
    type[index] = kind;
    if (kind === 2) {
      const arm = Math.floor(random() * matter.streamArms);
      orbit.set([(random() - 0.5) * 1.1, (random() - 0.5) * 0.06, arm * TAU / matter.streamArms + (random() - 0.5) * 0.24, random()], index * 4);
      look.set([40 + Math.floor(random() * 21), lerp(0.06, 0.14, random()), lerp(0.8, 2, random()), 0.2 * arm + 0.15 * random()], index * 4);
      continue;
    }
    const radius = kind === 0 ? lerp(9, 60, Math.pow(random(), 1.5)) : lerp(matter.beltInner, matter.beltOuter, random());
    orbit.set([radius, (random() - 0.5) * (kind === 0 ? 0.7 : 0.08), random() * TAU, random() * TAU], index * 4);
    look.set([
      turnsAt(radius),
      kind === 0 ? lerp(0.05, 0.12, random()) : lerp(0.07, 0.22, Math.pow(random(), 2)),
      kind === 0 ? lerp(0.25, 0.9, random()) : lerp(0.5, 1.4, random()),
      random(),
    ], index * 4);
  }
  return createGrainGeometry({ aOrbit: { data: orbit, size: 4 }, aLook: { data: look, size: 4 }, aType: { data: type, size: 1 } }, count);
}

function createDebrisGeometry(count: number) {
  const random = createHorizonRandom(HORIZON.seed ^ 0x9e21);
  const seed = new Float32Array(count * 4);
  const look = new Float32Array(count * 4);
  for (let index = 0; index < count; index++) {
    // Offsets fill a ball, and most grains keep near the middle of the stream.
    let x = 1;
    let y = 1;
    let z = 1;
    while (x * x + y * y + z * z > 1) {
      x = random() * 2 - 1;
      y = random() * 2 - 1;
      z = random() * 2 - 1;
    }
    seed.set([(random() < 0.5 ? -1 : 1) * Math.pow(random(), 1.4), x, y, z], index * 4);
    look.set([lerp(0.05, 0.16, Math.pow(random(), 2)), lerp(0.5, 1.6, random()), random(), random()], index * 4);
  }
  return createGrainGeometry({ aSeed: { data: seed, size: 4 }, aLook: { data: look, size: 4 } }, count);
}

// Every bolt slot owns a fixed run of quads, rewritten in place when its discharge changes.
function createBoltGeometry() {
  const quads = HORIZON_LIGHTNING.slots * HORIZON_LIGHTNING.segments;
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

// Grows a forked bolt from a discharge's seed into its slot: a jittered walk whose forks split off at an
// angle. It works in world units on the unrolled cloud shell (arc length, height).
function createBoltWriter(segments: Float32Array, params: Float32Array) {
  const capacity = HORIZON_LIGHTNING.segments;
  const shell = HORIZON_NEBULA.radius;
  let random = Math.random;
  let slot = 0;
  let used = 0;

  function emit(ax: number, ay: number, bx: number, by: number, thickness: number, order: number) {
    if (used >= capacity) return;
    for (let corner = 0; corner < 4; corner++) {
      const offset = ((slot * capacity + used) * 4 + corner) * 4;
      segments[offset] = ax / shell;
      segments[offset + 1] = ay;
      segments[offset + 2] = bx / shell;
      segments[offset + 3] = by;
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
    if (length < 1e-3) return;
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

  return (index: number, strike: HorizonStrike) => {
    slot = index;
    used = 0;
    random = createHorizonRandom(strike.seed);
    if (strike.kind !== 2) {
      const steps = 14 + Math.round(6 * random());
      const thickness = 0.55 + 0.4 * strike.strength;
      const forkChance = 0.16 + 0.14 * Math.min(1, strike.strength);
      const x = strike.azimuth * shell;
      const belt = horizonCloudBelt(strike.azimuth);
      if (strike.kind === 0) {
        // Through the clouds, mostly along the belt.
        const angle = (random() - 0.5) * 1.2 + (random() < 0.5 ? 0 : Math.PI);
        const reach = lerp(26, 56, random()) + 10 * strike.strength;
        branch(x, strike.height, x + Math.cos(angle) * reach, strike.height + Math.sin(angle) * reach, steps, thickness, 0, 1, 0, forkChance);
      } else {
        // Out of the clouds into open space, away from the middle of the belt.
        const away = strike.height >= belt.center ? 1 : -1;
        const angle = away * lerp(0.2, 0.8, random()) * Math.PI;
        const reach = lerp(30, 52, random()) + 12 * strike.strength;
        branch(x, strike.height, x + Math.cos(angle) * reach, strike.height + Math.sin(angle) * reach, steps, thickness, 0, 1, 0, forkChance * 1.5);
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

export function createHorizonField(renderer: THREE.WebGLRenderer, quality: HorizonQuality) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(HORIZON.fov, 1, HORIZON.near, HORIZON.far);
  const slots = HORIZON_LIGHTNING.slots;

  // Uniform objects shared by reference between the layers that use them.
  const shared = {
    uCam: { value: new THREE.Vector3() },
    uHue: { value: HORIZON_COLOR.hueStart as number },
    uGain: { value: 1 },
    uFront: { value: new THREE.Vector3() },
    uFrontGain: { value: new THREE.Vector3() },
  };
  const view = {
    uBasis: { value: new THREE.Matrix3() },
    uTan: { value: new THREE.Vector2(1, 1) },
  };
  const grain = {
    uViewport: { value: new THREE.Vector2(1, 1) },
    uPixelScale: { value: 1 },
  };

  const noiseTexture = createNoiseTexture();
  // The lens pass and the passes of the post chain share one triangle.
  const screenGeometry = new THREE.BufferGeometry();
  screenGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

  const flashes = Array.from({ length: slots }, () => new THREE.Vector4(0, 0, 1, 0));
  const flashColors = Array.from({ length: slots }, () => new THREE.Vector3());
  const kicks = Array.from({ length: HORIZON_KICK.slots }, () => new THREE.Vector4());
  const bodies = Array.from({ length: BODIES }, () => new THREE.Vector4());
  const bodyLooks = Array.from({ length: BODIES }, (_, index) => new THREE.Vector4(0, 0, 0, 0.37 * index + 0.11));
  const lensMaterial = new THREE.ShaderMaterial({
    vertexShader: LENS_VERTEX,
    fragmentShader: LENS_FRAGMENT,
    defines: quality.detail ? { HORIZON_DETAIL: "" } : {},
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    uniforms: {
      ...shared,
      ...view,
      uNoise: { value: noiseTexture },
      uPixelAngle: { value: 0.001 },
      uSwirl: { value: 0 },
      uDrift: { value: 0 },
      uJetClock: { value: 0 },
      uTwinkle: { value: 0 },
      uEnergy: { value: 0 },
      uBass: { value: 0 },
      uPulse: { value: 0 },
      uSparkle: { value: 0 },
      uInner: { value: 0 },
      uJet: { value: new THREE.Vector3(0, HORIZON_JET.reach, 1) },
      uRing: { value: 1 },
      uLens: { value: 0 },
      uFlare: { value: 0 },
      uDiskLight: { value: new THREE.Vector3() },
      uKick: { value: kicks },
      uFlash: { value: flashes },
      uFlashColor: { value: flashColors },
      uBody: { value: bodies },
      uBodyLook: { value: bodyLooks },
    },
  });

  // Layers drawn after the lens pass add their light scaled by its alpha, so the shadow, the disk and the
  // planets hide them, and they leave that alpha as it is.
  const behind = (vertexShader: string, fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"]) =>
    new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.DstAlphaFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { ...shared, ...uniforms },
    });

  const bolts = createBoltGeometry();
  const writeBolt = createBoltWriter(bolts.segments.array as Float32Array, bolts.params.array as Float32Array);
  const boltLevels = Array.from({ length: slots }, () => new THREE.Vector2());
  const builtSerials = new Array<number>(slots).fill(0);
  const boltMaterial = behind(BOLT_VERTEX, BOLT_FRAGMENT, {
    uBolt: { value: boltLevels },
    uBoltColor: { value: flashColors },
    uViewport: grain.uViewport,
    uWidth: { value: 1.5 },
  });

  const matterGeometry = createMatterGeometry(quality);
  const matterMaterial = behind(MATTER_VERTEX, GRAIN_FRAGMENT, { ...grain, uOrbits: { value: 0 }, uSparkle: { value: 0 } });
  const debrisGeometry = createDebrisGeometry(quality.debris);
  const debrisMaterial = behind(DEBRIS_VERTEX, GRAIN_FRAGMENT, {
    ...grain,
    uCapture: { value: new THREE.Vector4(0, 1, 0, 0) },
    uCaptureOrbit: { value: new THREE.Vector4() },
    uCaptureLook: { value: new THREE.Vector3(1, 0, 1) },
    uCaptureTint: { value: new THREE.Vector3() },
    uHeat: { value: new THREE.Vector2().fromArray(HORIZON_CAPTURE.heat) },
  });

  const lens = new THREE.Mesh(screenGeometry, lensMaterial);
  const lightning = new THREE.Mesh(bolts.geometry, boltMaterial);
  const matter = new THREE.Mesh(matterGeometry, matterMaterial);
  const debris = new THREE.Mesh(debrisGeometry, debrisMaterial);
  [lens, lightning, matter, debris].forEach((mesh, order) => {
    mesh.renderOrder = order;
    // Every layer is placed in its vertex shader, so bounding volumes do not describe what is drawn.
    mesh.frustumCulled = false;
    scene.add(mesh);
  });

  // Light accumulates in a half-float target and is tone-mapped once, so overlaps keep their color.
  const hdr = renderer.extensions.has("EXT_color_buffer_half_float") || renderer.extensions.has("EXT_color_buffer_float");
  const targetType = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const targetOptions = {
    type: targetType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false,
  };
  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, targetOptions);
  const bloomTargets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, targetOptions));
  const downMaterial = postMaterial(BLOOM_DOWN_FRAGMENT, {
    uSource: { value: sceneTarget.texture },
    uTexel: { value: new THREE.Vector2() },
    uThreshold: { value: HORIZON_COLOR.bloomThreshold },
  });
  const blurMaterial = postMaterial(BLOOM_BLUR_FRAGMENT, { uSource: { value: null }, uStep: { value: new THREE.Vector2() } });
  const compositeMaterial = postMaterial(COMPOSITE_FRAGMENT, {
    uCam: shared.uCam,
    ...view,
    uScene: { value: sceneTarget.texture },
    uBloomMap: { value: bloomTargets[0].texture },
    uBloom: { value: 0 },
    uFringe: { value: 0 },
    uExposure: { value: HORIZON_COLOR.exposure },
    uToneMap: { value: hdr ? 1 : 0 },
    uSaturation: { value: 1 },
    uColor: { value: 0 },
    uStoppedBrightness: { value: HORIZON_COLOR.stoppedBrightness },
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
  const pose = horizonCameraPose({ orbit: 0, camera: [0, 0, 0, 0, 0, 0, 0, 0] });
  const aim = new THREE.Vector3();
  const place = new THREE.Vector3();
  const strikeColor = new THREE.Vector3();
  const restrainedColor = new THREE.Vector3().fromArray(HORIZON_LIGHTNING.restrainedColor);
  let frameRoll = 0;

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
      const framing = horizonFraming(aspect);
      frameRoll = framing.roll;
      camera.fov = framing.fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      compositeMaterial.uniforms.uAspect.value = aspect;
      const halfHeight = Math.tan(camera.fov * Math.PI / 360);
      view.uTan.value.set(halfHeight * aspect, halfHeight);
      lensMaterial.uniforms.uPixelAngle.value = 2 * halfHeight / height;
      grain.uViewport.value.set(width, height);
      grain.uPixelScale.value = height / (2 * halfHeight);
      boltMaterial.uniforms.uWidth.value = Math.max(1.4, height / 560);
    },
    update(state: HorizonState) {
      const color = HORIZON_COLOR;
      const chroma = state.chroma;
      const energy = state.glow * chroma;
      const surge = state.surge.phases;
      const flare = lerp(HORIZON_SURGE.restrained, 1, chroma);
      const violence = surge.storm * flare;
      const level = lerp(color.restrainedBrightness, color.quietBrightness + color.energyBrightness * state.glow, chroma) * headroom;

      // The camera circles the hole and always looks close to it, so the shadow stays in the frame.
      horizonCameraPose(state, pose);
      camera.position.set(pose.x, pose.y, pose.z);
      camera.up.set(0, 1, 0);
      camera.lookAt(aim.set(pose.aimX, pose.aimY, pose.aimZ));
      camera.rotateZ(pose.roll + frameRoll);
      camera.updateMatrixWorld();
      view.uBasis.value.setFromMatrix4(camera.matrixWorld);
      shared.uCam.value.copy(camera.position);
      shared.uHue.value = horizonHue(state);
      shared.uGain.value = level;
      shared.uFront.value.fromArray(surge.fronts);
      shared.uFrontGain.value.fromArray(surge.frontGains).multiplyScalar(flare);

      const lensUniforms = lensMaterial.uniforms;
      lensUniforms.uSwirl.value = state.swirl;
      lensUniforms.uDrift.value = state.drift;
      lensUniforms.uJetClock.value = state.jet;
      lensUniforms.uTwinkle.value = state.twinkle;
      lensUniforms.uEnergy.value = energy;
      lensUniforms.uBass.value = state.bass * chroma;
      lensUniforms.uPulse.value = state.pulse * chroma;
      lensUniforms.uSparkle.value = state.sparkle * chroma;
      lensUniforms.uInner.value = (0.16 + 0.5 * state.activity + 0.5 * state.mids * chroma + 1.5 * violence) * level;
      lensUniforms.uJet.value.set(
        (HORIZON_JET.gain + HORIZON_JET.gainActivity * state.activity + HORIZON_JET.gainSurge * surge.jets * flare) * level,
        HORIZON_JET.reach + HORIZON_JET.reachActivity * state.activity + HORIZON_JET.reachSurge * surge.jets,
        1 + 0.25 * state.activity + 0.9 * surge.jets);
      lensUniforms.uRing.value = (0.9 + 0.8 * state.bass * chroma + 0.5 * state.pulse * chroma + 2.5 * surge.charge * flare) * level;
      lensUniforms.uLens.value = surge.lens;
      lensUniforms.uFlare.value = (surge.flare + 0.8 * surge.charge) * flare;
      lensUniforms.uDiskLight.value.set(1, 0.62, 0.42).multiplyScalar((0.5 + 0.6 * state.glow + 1.2 * surge.flare * flare) * level);
      for (let index = 0; index < kicks.length; index++) {
        const pulse = state.kicks.pulses[index];
        kicks[index].set(pulse.azimuth, pulse.radius, pulse.gain * chroma, 0);
      }

      // Planets and the moon, then the planet of a capture while one is falling in.
      for (let index = 0; index <= HORIZON_PLANETS.length; index++) {
        horizonPlanetPosition(index, state.orbits, place);
        const moon = index === HORIZON_PLANETS.length;
        bodies[index].set(place.x, place.y, place.z, moon ? HORIZON_MOON.radius : HORIZON_PLANETS[index].radius);
        bodyLooks[index].z = moon ? HORIZON_MOON.hue : HORIZON_PLANETS[index].hue;
      }
      const capture = state.capture;
      const fall = capture.phases;
      const planet = capture.active && capture.orbit.kind === 0 && fall.dissolve < 0.999;
      bodies[BODIES - 1].set(fall.x, fall.y, fall.z, planet ? HORIZON_CAPTURE.clump[0] * (1 - 0.35 * fall.dissolve) * fall.appear : 0);
      bodyLooks[BODIES - 1].set(fall.heat, fall.dissolve, 0.05, 0.71 + 0.13 * capture.count);

      const kind = capture.orbit.kind;
      const debrisUniforms = debrisMaterial.uniforms;
      debris.visible = capture.active;
      debrisUniforms.uCapture.value.set(
        capture.age, HORIZON_CAPTURE.seconds[kind],
        lerp(HORIZON_CAPTURE.spread[0], HORIZON_CAPTURE.spread[1], fall.dissolve), fall.gain * CAPTURE_LOOK[kind].gain);
      debrisUniforms.uCaptureOrbit.value.set(capture.orbit.azimuth, capture.orbit.node, capture.orbit.incline, kind);
      debrisUniforms.uCaptureLook.value.set(HORIZON_CAPTURE.clump[kind], fall.dissolve, CAPTURE_LOOK[kind].size);
      debrisUniforms.uCaptureTint.value.fromArray(CAPTURE_LOOK[kind].tint);
      matterMaterial.uniforms.uOrbits.value = state.orbits;
      matterMaterial.uniforms.uSparkle.value = state.sparkle * chroma;

      // Each discharge lights the cloud around its origin.
      for (let index = 0; index < slots; index++) {
        const strike = state.lightning.strikes[index];
        if (strike.serial !== builtSerials[index]) {
          builtSerials[index] = strike.serial;
          writeBolt(index, strike);
          bolts.segments.needsUpdate = true;
          bolts.params.needsUpdate = true;
        }
        const brightness = strike.envelope * strike.strength * headroom;
        strikeColor.fromArray(HORIZON_LIGHTNING.colors[strike.color]).lerp(restrainedColor, 1 - chroma);
        flashColors[index].copy(strikeColor);
        flashes[index].set(strike.azimuth, strike.height, 1 / (strike.radius * strike.radius), 1.4 * brightness);
        boltLevels[index].set(strike.kind === 2 ? 0 : brightness, strike.reveal);
      }

      compositeMaterial.uniforms.uBloom.value = color.bloom * (lerp(0.7, 1, chroma) + color.bloomEnergy * energy + 0.4 * violence);
      compositeMaterial.uniforms.uFringe.value = chroma * (color.fringe + color.fringeEnergy * energy + color.fringeSurge * surge.flare);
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
      for (const geometry of [screenGeometry, bolts.geometry, matterGeometry, debrisGeometry]) geometry.dispose();
      for (const material of [lensMaterial, boltMaterial, matterMaterial, debrisMaterial, downMaterial, blurMaterial,
        compositeMaterial]) material.dispose();
      noiseTexture.dispose();
      sceneTarget.dispose();
      for (const target of bloomTargets) target.dispose();
    },
  };
}
