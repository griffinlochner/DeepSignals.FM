import * as THREE from "three";
import {
  PSY_TUNNEL, PSY_TUNNEL_COLOR, PSY_TUNNEL_PATH, PSY_TUNNEL_RIBBONS, PSY_TUNNEL_SHAPE, PSY_TUNNEL_SURGE, PSY_TUNNEL_TRACERS,
} from "./psyTunnelConfig";
import {
  createPsyTunnelRandom, psyTunnelFov, psyTunnelHue, psyTunnelPathOffset, psyTunnelPathPhase, psyTunnelRoll,
  type PsyTunnelState, type psyTunnelQuality,
} from "./psyTunnelRuntime";
import {
  BLOOM_BLUR_FRAGMENT, BLOOM_DOWN_FRAGMENT, COMPOSITE_FRAGMENT, CORE_FRAGMENT, CORE_VERTEX, POST_VERTEX, RIBBON_FRAGMENT,
  RIBBON_VERTEX, RIB_FRAGMENT, RIB_VERTEX, TRACER_FRAGMENT, TRACER_VERTEX, WALL_FRAGMENT, WALL_VERTEX,
} from "./psyTunnelShaders";

type PsyTunnelQuality = ReturnType<typeof psyTunnelQuality>;

const SPAN = PSY_TUNNEL.depth + PSY_TUNNEL.behind;
const RIB_COUNT = SPAN / PSY_TUNNEL.ribSpacing + 1;
// The far disc reaches past the corners of the polygonal sections.
const CORE_REACH = 1.9;
const BLOOM_SCALE = 4;

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

// Vertices of a (columns x rows) grid carry their own fractions in x and y; the shaders do the rest.
function gridAttributes(columns: number, rows: number, x: (column: number) => number, y: (row: number) => number) {
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const vertex = row * (columns + 1) + column;
      positions[vertex * 3] = x(column);
      positions[vertex * 3 + 1] = y(row);
      if (row < rows && column < columns) {
        indices.push(vertex, vertex + 1, vertex + columns + 1, vertex + 1, vertex + columns + 2, vertex + columns + 1);
      }
    }
  }
  return { positions, indices };
}

function createGridGeometry<T extends THREE.BufferGeometry>(geometry: T, grid: ReturnType<typeof gridAttributes>) {
  geometry.setAttribute("position", new THREE.BufferAttribute(grid.positions, 3));
  geometry.setIndex(grid.indices);
  return geometry;
}

function createRibGeometry(sides: number) {
  const geometry = createGridGeometry(new THREE.InstancedBufferGeometry(),
    gridAttributes(sides, 1, (column) => column / sides, (row) => row));
  geometry.setAttribute("aIndex", new THREE.InstancedBufferAttribute(Float32Array.from({ length: RIB_COUNT }, (_, index) => index), 1));
  geometry.instanceCount = RIB_COUNT;
  return geometry;
}

function createRibbonGeometry(segments: number, detail: boolean) {
  const ribbons = PSY_TUNNEL_RIBBONS.filter((ribbon) => detail || !ribbon.detail);
  const geometry = createGridGeometry(new THREE.InstancedBufferGeometry(),
    gridAttributes(segments, 1, (column) => column / segments, (row) => row * 2 - 1));
  geometry.setAttribute("aHelix", new THREE.InstancedBufferAttribute(
    Float32Array.from(ribbons.flatMap((ribbon) => [ribbon.phase, ribbon.radius, ribbon.turns, ribbon.width])), 4));
  geometry.setAttribute("aLook", new THREE.InstancedBufferAttribute(
    Float32Array.from(ribbons.flatMap((ribbon) => [ribbon.hue, ribbon.spin, ribbon.family])), 3));
  geometry.instanceCount = ribbons.length;
  return geometry;
}

function createTracerGeometry(count: number) {
  const random = createPsyTunnelRandom(PSY_TUNNEL.seed ^ 0x7ace);
  const tracers = PSY_TUNNEL_TRACERS;
  const places = new Float32Array(count * 4);
  const looks = new Float32Array(count * 4);
  for (let index = 0; index < count; index++) {
    const runner = random() < tracers.runnerShare;
    places[index * 4] = random();
    places[index * 4 + 1] = lerp(tracers.innerRadius, tracers.outerRadius, Math.sqrt(random()));
    places[index * 4 + 2] = random() * SPAN;
    places[index * 4 + 3] = random();
    looks[index * 4] = random() * 0.3;
    looks[index * 4 + 1] = lerp(0.02, 0.055, random() ** 2);
    looks[index * 4 + 2] = runner ? lerp(3, 7, random()) : lerp(0.3, 0.8, random());
    // Whole eighths between one and two keep the wrapped runner clock seamless.
    looks[index * 4 + 3] = runner ? (8 + Math.floor(random() * 9)) / 8 : 0;
  }
  const geometry = createGridGeometry(new THREE.InstancedBufferGeometry(), gridAttributes(1, 1, (column) => column, (row) => row * 2 - 1));
  geometry.setAttribute("aPlace", new THREE.InstancedBufferAttribute(places, 4));
  geometry.setAttribute("aLook", new THREE.InstancedBufferAttribute(looks, 4));
  geometry.instanceCount = count;
  return geometry;
}

function additiveMaterial(parameters: THREE.ShaderMaterialParameters) {
  return new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide, ...parameters,
  });
}

function postMaterial(fragmentShader: string, uniforms: THREE.ShaderMaterialParameters["uniforms"]) {
  return new THREE.ShaderMaterial({ vertexShader: POST_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });
}

export function createPsyTunnelField(renderer: THREE.WebGLRenderer, quality: PsyTunnelQuality) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(PSY_TUNNEL.fov, 1, PSY_TUNNEL.near, PSY_TUNNEL.far);

  // Uniform objects shared by reference between the layers that use them.
  const shared = {
    uTravel: { value: 0 },
    uPathPhase: { value: new THREE.Vector4() },
    uBreath: { value: new THREE.Vector2() },
    uFlow: { value: 0 },
    uBeat: { value: 0 },
    uSpin: { value: 0 },
    uDrift: { value: 0 },
    uHue: { value: PSY_TUNNEL_COLOR.hueStart as number },
    uSaturation: { value: 1 },
    uGain: { value: 1 },
    uActivity: { value: 0 },
    uSequence: { value: 0 },
    uPulse: { value: 0 },
    uHaze: { value: 0 },
    uSurgeFront: { value: new THREE.Vector3() },
    uSurgeGain: { value: new THREE.Vector3() },
  };

  const wallGeometry = createGridGeometry(new THREE.BufferGeometry(), gridAttributes(
    quality.wallSides, quality.wallRows, (column) => column / quality.wallSides, (row) => row / quality.wallRows));
  const wallMaterial = new THREE.ShaderMaterial({
    vertexShader: WALL_VERTEX,
    fragmentShader: WALL_FRAGMENT,
    side: THREE.DoubleSide,
    defines: quality.wallDetail ? { PSY_DETAIL: "" } : {},
    uniforms: {
      ...shared,
      uSectionOn: { value: new THREE.Vector4() },
      uWall: { value: new THREE.Vector4() },
      uBands: { value: PSY_TUNNEL_COLOR.wallBands },
      uGate: { value: PSY_TUNNEL_COLOR.gateIntensity },
    },
  });
  const wall = new THREE.Mesh(wallGeometry, wallMaterial);

  const coreGeometry = new THREE.PlaneGeometry(2, 2);
  const coreMaterial = new THREE.ShaderMaterial({
    vertexShader: CORE_VERTEX,
    fragmentShader: CORE_FRAGMENT,
    uniforms: { ...shared, uReach: { value: CORE_REACH }, uCore: { value: 0 } },
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.scale.setScalar(PSY_TUNNEL.radius * CORE_REACH);

  const ribGeometry = createRibGeometry(quality.wallSides);
  const ribMaterial = additiveMaterial({
    vertexShader: RIB_VERTEX,
    fragmentShader: RIB_FRAGMENT,
    uniforms: { ...shared, uGain: { value: 0 }, uRibOffset: { value: 0 }, uNodes: { value: 0 }, uGlow: { value: 0 } },
  });
  const ribs = new THREE.Mesh(ribGeometry, ribMaterial);

  const ribbonGeometry = createRibbonGeometry(quality.ribbonSegments, quality.detailRibbons);
  const ribbonMaterial = additiveMaterial({
    vertexShader: RIBBON_VERTEX,
    fragmentShader: RIBBON_FRAGMENT,
    uniforms: { ...shared, uGain: { value: 0 }, uSummon: { value: 0 } },
  });
  const ribbons = new THREE.Mesh(ribbonGeometry, ribbonMaterial);

  const tracerGeometry = createTracerGeometry(quality.tracers);
  const tracerMaterial = additiveMaterial({
    vertexShader: TRACER_VERTEX,
    fragmentShader: TRACER_FRAGMENT,
    uniforms: {
      ...shared,
      uGain: { value: 0 },
      uTracerTravel: { value: 0 },
      uRunner: { value: 0 },
      uStretch: { value: 0 },
      uPixel: { value: 0.001 },
      uSparkle: { value: 0 },
    },
  });
  const tracers = new THREE.Mesh(tracerGeometry, tracerMaterial);

  // The wall and the far core write depth; the light layers are additive and only test against them.
  [wall, core, ribs, ribbons, tracers].forEach((mesh, order) => {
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
  const postGeometry = new THREE.BufferGeometry();
  postGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const downMaterial = postMaterial(BLOOM_DOWN_FRAGMENT, {
    uSource: { value: sceneTarget.texture },
    uTexel: { value: new THREE.Vector2() },
    uThreshold: { value: PSY_TUNNEL_COLOR.bloomThreshold },
  });
  const blurMaterial = postMaterial(BLOOM_BLUR_FRAGMENT, { uSource: { value: null }, uStep: { value: new THREE.Vector2() } });
  const compositeMaterial = postMaterial(COMPOSITE_FRAGMENT, {
    uScene: { value: sceneTarget.texture },
    uBloomMap: { value: bloomTargets[0].texture },
    uBloom: { value: 0 },
    uFringe: { value: 0 },
    uExposure: { value: PSY_TUNNEL_COLOR.exposure },
    uToneMap: { value: hdr ? 1 : 0 },
    uColor: { value: 0 },
    uStoppedBrightness: { value: PSY_TUNNEL_COLOR.stoppedBrightness },
    uAspect: { value: 1 },
  });
  const post = new THREE.Mesh(postGeometry, downMaterial);
  post.frustumCulled = false;
  const postScene = new THREE.Scene();
  postScene.add(post);
  const postCamera = new THREE.Camera();
  // Without a float target the sum clips early, so the layers are dimmed instead.
  const headroom = hdr ? 1 : 0.6;
  const bufferSize = new THREE.Vector2();
  const bloomTexel = new THREE.Vector2();
  const aim = new THREE.Vector3();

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
      camera.fov = psyTunnelFov(aspect);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      compositeMaterial.uniforms.uAspect.value = aspect;
      // World units covered by 0.6 pixels at unit distance: the thinnest a tracer may be drawn.
      tracerMaterial.uniforms.uPixel.value = 0.6 * 2 * Math.tan(camera.fov * Math.PI / 360) / height;
    },
    update(state: PsyTunnelState) {
      const color = PSY_TUNNEL_COLOR;
      const chroma = state.chroma;
      const energy = state.glow * chroma;
      const pulse = state.pulse * chroma;
      const surge = state.surge.phases;
      const flare = lerp(PSY_TUNNEL_SURGE.restrained, 1, chroma);
      const level = lerp(color.restrainedBrightness, color.quietBrightness + color.energyBrightness * state.glow, chroma) * headroom;
      // How busy the travelling light is: CHROMA off holds it at a calm authored level.
      const activity = lerp(color.restrainedActivity, 0.3 + 0.7 * Math.max(state.drive, state.mids), chroma);
      const sequence = lerp(color.restrainedActivity, 0.35 + 0.65 * state.glow, chroma);

      // Travel is wrapped here, in double precision, so the shaders never see a large distance.
      const travel = state.travel % PSY_TUNNEL.period;
      shared.uTravel.value = travel;
      shared.uPathPhase.value.set(
        psyTunnelPathPhase(state.travel, 0), psyTunnelPathPhase(state.travel, 1),
        psyTunnelPathPhase(state.travel, 2), psyTunnelPathPhase(state.travel, 3));
      shared.uBreath.value.set(PSY_TUNNEL_SHAPE.bassSwell * state.bass, PSY_TUNNEL_SHAPE.waveSwell * state.drive);
      shared.uFlow.value = state.flow;
      shared.uBeat.value = state.beat;
      shared.uSpin.value = state.spin;
      shared.uDrift.value = state.drift;
      shared.uHue.value = psyTunnelHue(state);
      shared.uSaturation.value = lerp(color.restrainedSaturation, lerp(color.quietSaturation, 1, state.glow), chroma);
      shared.uGain.value = level;
      shared.uActivity.value = activity;
      shared.uSequence.value = sequence;
      shared.uPulse.value = pulse;
      shared.uHaze.value = color.hazeIntensity * level * (0.55 + 0.45 * energy + 0.8 * surge.charge * flare);
      shared.uSurgeFront.value.fromArray(surge.fronts);
      shared.uSurgeGain.value.fromArray(surge.frontGains).multiplyScalar(flare);

      // The camera aims a little way down the route and banks into the curve.
      camera.lookAt(psyTunnelPathOffset(state.travel, PSY_TUNNEL_PATH.lookAhead, aim));
      camera.rotateZ(psyTunnelRoll(state.travel));
      psyTunnelPathOffset(state.travel, PSY_TUNNEL.coreDepth, core.position);
      core.quaternion.copy(camera.quaternion);

      const wallUniforms = wallMaterial.uniforms;
      const sections = wallUniforms.uSectionOn.value as THREE.Vector4;
      sections.set(0, 0, 0, 0);
      const firstSection = Math.floor((travel - PSY_TUNNEL.behind) / PSY_TUNNEL.sectionLength);
      const lastSection = Math.floor((travel + PSY_TUNNEL.depth) / PSY_TUNNEL.sectionLength);
      for (let section = firstSection; section <= lastSection; section++) sections.setComponent(((section % 4) + 4) % 4, 1);
      wallUniforms.uWall.value.set(color.wallBase, color.wallFill, color.wallLines, color.wallSparks);

      coreMaterial.uniforms.uCore.value = color.coreIntensity
        * (0.45 + 0.55 * energy + 0.5 * state.bass * chroma + 1.6 * surge.charge * flare);

      // The rib, ribbon and tracer layers scale the shared level by their own intensity.
      ribMaterial.uniforms.uGain.value = level * color.ribIntensity;
      ribMaterial.uniforms.uRibOffset.value = travel % PSY_TUNNEL.ribSpacing;
      ribMaterial.uniforms.uNodes.value = color.nodeIntensity / color.ribIntensity;
      ribMaterial.uniforms.uGlow.value = energy;

      ribbonMaterial.uniforms.uGain.value = level * color.ribbonIntensity;
      ribbonMaterial.uniforms.uSummon.value = surge.glow * flare;

      const tracerUniforms = tracerMaterial.uniforms;
      tracerUniforms.uGain.value = level * color.tracerIntensity;
      tracerUniforms.uTracerTravel.value = state.travel % SPAN;
      tracerUniforms.uRunner.value = state.runner;
      tracerUniforms.uStretch.value = state.velocity * PSY_TUNNEL_TRACERS.exposure;
      tracerUniforms.uSparkle.value = 0.6 * state.sparkle * chroma;

      compositeMaterial.uniforms.uBloom.value = color.bloom * (lerp(0.7, 1, chroma) + color.bloomEnergy * energy + 0.4 * surge.glow * flare);
      compositeMaterial.uniforms.uFringe.value = chroma * (color.fringe + color.fringeEnergy * energy + color.fringeSurge * surge.glow);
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
      for (const geometry of [wallGeometry, coreGeometry, ribGeometry, ribbonGeometry, tracerGeometry, postGeometry]) geometry.dispose();
      for (const material of [wallMaterial, coreMaterial, ribMaterial, ribbonMaterial, tracerMaterial, downMaterial, blurMaterial,
        compositeMaterial]) material.dispose();
      sceneTarget.dispose();
      for (const target of bloomTargets) target.dispose();
    },
  };
}
