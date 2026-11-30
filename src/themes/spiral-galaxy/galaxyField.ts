import * as THREE from "three";
import { GALAXY, GALAXY_ARMS, GALAXY_CAMERA, GALAXY_COLOR, GALAXY_MOTION, GALAXY_SURGE } from "./galaxyConfig";
import type { GalaxyState, galaxyFraming, galaxyQuality } from "./galaxyRuntime";
import {
  BACKDROP_VERTEX, BEAM_FRAGMENT, BEAM_VERTEX, BULGE_FRAGMENT, BULGE_VERTEX, COMPOSITE_FRAGMENT, COMPOSITE_VERTEX,
  MIST_FRAGMENT, MIST_VERTEX, STAR_FRAGMENT, STAR_VERTEX,
} from "./galaxyShaders";
import { createGalaxyRandom, generateGalaxyBackdrop, generateGalaxyStars } from "./galaxyStars";

type GalaxyQuality = ReturnType<typeof galaxyQuality>;
type GalaxyFraming = ReturnType<typeof galaxyFraming>;

const TAU = Math.PI * 2;
const MIST_EXTENT = 1.16;
const MIST_SEGMENTS = 40;

// Seamless RGBA tile; each channel is an independent four-octave value noise.
function createNoiseTexture(size: number) {
  const random = createGalaxyRandom(GALAXY.seed ^ 0x1234567);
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
          const top = lattice[y0 * period + x0] * (1 - ux) + lattice[y0 * period + x1] * ux;
          const bottom = lattice[y1 * period + x0] * (1 - ux) + lattice[y1 * period + x1] * ux;
          value += weights[octave] * (top * (1 - uy) + bottom * uy);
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

// One instanced quad per SURGE beam: two polar jets, then rays spread around the disk plane.
function createBeamGeometry(count: number) {
  const random = createGalaxyRandom(GALAXY.seed ^ 0x5eed);
  const shape = new Float32Array(count * 4);
  const look = new Float32Array(count * 4);
  const hues = [0, 0.52, 0.76, 0.27, 0.63, 0.92, 0.13];
  const rays = Math.max(1, count - 2);
  for (let beam = 0; beam < count; beam++) {
    const jet = beam < 2;
    const ray = beam - 2;
    // Most rays hug the disk; every fourth one lifts well out of it.
    const lifted = !jet && ray % 4 === 1;
    const tilt = jet ? (beam === 0 ? 1 : -1) * (Math.PI / 2 - 0.11)
      : lifted ? (ray % 8 === 1 ? 1 : -1) * (0.3 + 0.25 * random()) : (random() - 0.5) * 0.2;
    shape[beam * 4] = jet ? TAU * random() : TAU * (ray + (random() - 0.5) * 0.7) / rays;
    shape[beam * 4 + 1] = tilt;
    shape[beam * 4 + 2] = jet ? GALAXY_SURGE.jetLength * (beam === 0 ? 1 : 0.8) : GALAXY_SURGE.beamLength * (0.5 + 0.5 * random());
    shape[beam * 4 + 3] = GALAXY_SURGE.beamWidth * (jet ? 1.9 : 0.6 + 0.9 * random());
    look[beam * 4] = jet ? (beam === 0 ? 0.94 : 0.3) : hues[ray % hues.length] + (random() - 0.5) * 0.06;
    look[beam * 4 + 1] = random();
    look[beam * 4 + 2] = (ray % 2 === 0 ? 1 : -1) * (0.4 + 0.6 * random());
    // The jet pointing away from the viewer passes behind the disk.
    look[beam * 4 + 3] = jet ? (beam === 0 ? 1 : 0.55) : 0.6 + 0.4 * random();
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("aBeam", new THREE.InstancedBufferAttribute(shape, 4));
  geometry.setAttribute("aBeamLook", new THREE.InstancedBufferAttribute(look, 4));
  geometry.instanceCount = count;
  return geometry;
}

function additiveMaterial(parameters: THREE.ShaderMaterialParameters) {
  return new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, ...parameters,
  });
}

export function createGalaxyField(renderer: THREE.WebGLRenderer, quality: GalaxyQuality) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(GALAXY_CAMERA.fov, 1, 1, GALAXY.radius * 60);

  // Uniform objects shared by reference between the layers that use them.
  const shared = {
    uRotation: { value: 0 },
    uTime: { value: 0 },
    uSaturation: { value: 1 },
    uHueShift: { value: 0 },
    uHueWave: { value: 0 },
    uHueWaveTime: { value: 0 },
    uRadius: { value: GALAXY.radius },
    uSurgeTime: { value: 0 },
    uSurgeRings: { value: new THREE.Vector3() },
    uSurgeRingGain: { value: new THREE.Vector3() },
    uSurgeRingHue: { value: new THREE.Vector3(...GALAXY_SURGE.ringHues) },
    uSurgeRingWidth: { value: GALAXY_SURGE.ringWidth },
    uSurgeGlow: { value: 0 },
    uSurgeCharge: { value: 0 },
  };

  const starData = generateGalaxyStars(quality.stars);
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starData.positions, 3));
  starGeometry.setAttribute("aStar", new THREE.BufferAttribute(starData.stars, 4));
  starGeometry.setAttribute("aKinematics", new THREE.BufferAttribute(starData.kinematics, 3));
  const starMaterial = additiveMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: {
      ...shared,
      uGain: { value: 1 },
      uDrift: { value: 0 },
      uScale: { value: 1 },
      uMinSize: { value: 1.5 },
      uMaxSize: { value: 28 },
      uTwinkle: { value: 0 },
      uSurgeStar: { value: GALAXY_SURGE.starBrightness },
      uSurgeLift: { value: GALAXY_SURGE.ringLift * GALAXY.radius },
    },
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.frustumCulled = false;

  const backdropData = generateGalaxyBackdrop(quality.backgroundStars);
  const backdropGeometry = new THREE.BufferGeometry();
  backdropGeometry.setAttribute("position", new THREE.BufferAttribute(backdropData.positions, 3));
  backdropGeometry.setAttribute("aStar", new THREE.BufferAttribute(backdropData.stars, 4));
  const backdropMaterial = additiveMaterial({
    vertexShader: BACKDROP_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: {
      uTime: shared.uTime,
      uSaturation: shared.uSaturation,
      uPixelScale: { value: 1 },
      uGain: { value: 1 },
      uTwinkle: { value: 0 },
    },
  });
  const backdrop = new THREE.Points(backdropGeometry, backdropMaterial);
  backdrop.frustumCulled = false;

  const noise = createNoiseTexture(quality.noiseSize);
  const mistGeometry = new THREE.PlaneGeometry(MIST_EXTENT * 2, MIST_EXTENT * 2, MIST_SEGMENTS, MIST_SEGMENTS);
  mistGeometry.rotateX(-Math.PI / 2);
  const mistUniforms = {
    ...shared,
    uNoise: { value: noise },
    uArmShape: { value: GALAXY_ARMS.map((arm) => new THREE.Vector4(arm.phase, arm.winding, arm.strength, arm.width)) },
    uArmExtent: { value: GALAXY_ARMS.map((arm) => new THREE.Vector4(arm.start, arm.end, arm.wobble, arm.wobbleFrequency)) },
    uArmWobblePhase: { value: GALAXY_ARMS.map((arm) => arm.wobblePhase) },
    uWarp: { value: GALAXY.warp },
    uLopsidedness: { value: GALAXY.lopsidedness },
    uBarAngle: { value: (GALAXY_ARMS[0].phase + GALAXY_ARMS[1].phase - Math.PI) / 2 },
    uBarSize: { value: new THREE.Vector2(GALAXY.barLength, GALAXY.barWidth) },
    uCoreGain: { value: 1 },
    uGain: { value: 1 },
    uSurgeMist: { value: GALAXY_SURGE.mistBrightness },
    uSurgeFilaments: { value: 0 },
    uSurgeFilamentReach: { value: 0 },
    uSurgeFilamentFlow: { value: GALAXY_SURGE.filamentFlow },
  };
  // Stacked slices give the mist parallax against the stars; the middle slice carries the nucleus.
  const mistHeights = quality.mistLayers >= 3 ? [0, -1, 1] : quality.mistLayers === 2 ? [0, 0.8] : [0];
  const mistLayers = mistHeights.map((height, layer) => {
    const middle = height === 0;
    const material = additiveMaterial({
      vertexShader: MIST_VERTEX,
      fragmentShader: MIST_FRAGMENT,
      defines: quality.surgeFilamentDetail ? { GALAXY_FILAMENT_DETAIL: 1 } : {},
      uniforms: {
        ...mistUniforms,
        uHeight: { value: height * GALAXY.thicknessCore * 0.45 },
        uLayerOffset: { value: new THREE.Vector2(0.37 * layer + 0.11, 0.61 * layer + 0.29) },
        uLayerGain: { value: (middle ? 1.3 : 0.85) / mistHeights.length },
        uCore: { value: middle ? 1 : 0 },
      },
    });
    const mesh = new THREE.Mesh(mistGeometry, material);
    mesh.frustumCulled = false;
    return mesh;
  });

  const bulgeGeometry = new THREE.PlaneGeometry(2, 2);
  const bulgeMaterial = additiveMaterial({
    vertexShader: BULGE_VERTEX,
    fragmentShader: BULGE_FRAGMENT,
    uniforms: {
      uSaturation: shared.uSaturation,
      uHueShift: shared.uHueShift,
      uSurgeTime: shared.uSurgeTime,
      uSurgeCharge: shared.uSurgeCharge,
      uSurgeFlash: { value: 0 },
      uGain: { value: 1 },
      uSize: { value: GALAXY.radius * 0.4 },
      uFlatten: { value: 0.72 },
    },
  });
  const bulge = new THREE.Mesh(bulgeGeometry, bulgeMaterial);
  bulge.frustumCulled = false;

  const beamGeometry = createBeamGeometry(quality.surgeBeams);
  const beamMaterial = additiveMaterial({
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    side: THREE.DoubleSide,
    uniforms: {
      uRotation: shared.uRotation,
      uRadius: shared.uRadius,
      uSaturation: shared.uSaturation,
      uSurgeTime: shared.uSurgeTime,
      uBeamReach: { value: 0 },
      uBeamSweep: { value: GALAXY_SURGE.beamSweep },
      uGain: { value: 0 },
    },
  });
  const beams = new THREE.Mesh(beamGeometry, beamMaterial);
  beams.frustumCulled = false;
  beams.visible = false;

  scene.add(backdrop, ...mistLayers, bulge, stars, beams);

  // Additive light accumulates in a half-float target and is tone-mapped once, so dense regions keep their color.
  const hdr = renderer.extensions.has("EXT_color_buffer_half_float") || renderer.extensions.has("EXT_color_buffer_float");
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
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
      uExposure: { value: GALAXY_COLOR.exposure },
      uToneMap: { value: hdr ? 1 : 0 },
      uSaturation: shared.uSaturation,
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
  let framing: GalaxyFraming | null = null;

  return {
    scene,
    camera,
    resize(nextFraming: GalaxyFraming, aspect: number) {
      framing = nextFraming;
      renderer.getDrawingBufferSize(bufferSize);
      target.setSize(Math.max(1, bufferSize.x), Math.max(1, bufferSize.y));
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      compositeMaterial.uniforms.uAspect.value = aspect;
      // Pixels per world unit at unit distance; sizes stay proportional to the viewport height.
      starMaterial.uniforms.uScale.value = bufferSize.y / (2 * Math.tan(GALAXY_CAMERA.fov * Math.PI / 360));
      starMaterial.uniforms.uMinSize.value = Math.max(1.5, bufferSize.y / 620);
      starMaterial.uniforms.uMaxSize.value = Math.max(12, bufferSize.y * 0.03);
      backdropMaterial.uniforms.uPixelScale.value = Math.max(1, bufferSize.y / 760);
    },
    update(state: GalaxyState) {
      const chroma = state.chroma;
      const energy = state.glow * chroma;
      const surge = state.surge.phases;
      // CHROMA off keeps the event but with less light; its colors already follow the shared saturation.
      const surgeLight = GALAXY_SURGE.restrainedIntensity + (1 - GALAXY_SURGE.restrainedIntensity) * chroma;
      const gain = (GALAXY_COLOR.restrainedBrightness + (1 - GALAXY_COLOR.restrainedBrightness) * chroma
        + GALAXY_COLOR.energyBrightness * energy + GALAXY_SURGE.brightness * surge.glow * surgeLight) * headroom;
      const coreSurge = surgeLight * (GALAXY_SURGE.coreBrightness * surge.charge + GALAXY_SURGE.flashBrightness * surge.flash);
      shared.uRotation.value = GALAXY_MOTION.direction * state.rotation;
      shared.uTime.value = state.time;
      shared.uSaturation.value = GALAXY_COLOR.restrainedSaturation + (1 - GALAXY_COLOR.restrainedSaturation) * chroma;
      shared.uHueShift.value = chroma * GALAXY_COLOR.hueDriftAmount * Math.sin(TAU * state.hueTime / GALAXY_COLOR.hueDriftSeconds);
      shared.uHueWave.value = chroma * GALAXY_COLOR.hueWaveAmount * (0.65 + 0.35 * state.glow);
      shared.uHueWaveTime.value = state.hueTime / GALAXY_COLOR.hueWaveSeconds;
      mistUniforms.uGain.value = gain * GALAXY_COLOR.mistIntensity;
      starMaterial.uniforms.uGain.value = gain * GALAXY_COLOR.starIntensity;
      starMaterial.uniforms.uDrift.value = GALAXY_MOTION.direction * state.drift;
      starMaterial.uniforms.uTwinkle.value = 0.14 + 0.26 * state.sparkle * chroma;
      backdropMaterial.uniforms.uGain.value = GALAXY_COLOR.backgroundIntensity * headroom;
      backdropMaterial.uniforms.uTwinkle.value = 0.2 + 0.2 * state.sparkle * chroma;
      mistUniforms.uCoreGain.value = GALAXY_COLOR.coreIntensity * (1 + 0.3 * state.coreGlow * chroma + coreSurge);
      bulgeMaterial.uniforms.uGain.value = gain * GALAXY_COLOR.coreIntensity * (1 + 0.3 * state.coreGlow * chroma + coreSurge);
      bulgeMaterial.uniforms.uSize.value = GALAXY.radius * 0.4 * (1 + GALAXY_SURGE.coreSwell * (surge.charge + surge.flash));
      bulgeMaterial.uniforms.uSurgeFlash.value = surge.flash;
      shared.uSurgeTime.value = state.surge.ageSeconds;
      shared.uSurgeRings.value.fromArray(surge.rings);
      shared.uSurgeRingGain.value.fromArray(surge.ringGains).multiplyScalar(surgeLight);
      shared.uSurgeGlow.value = GALAXY_SURGE.innerGlow * surge.glow * surgeLight;
      shared.uSurgeCharge.value = surge.charge;
      mistUniforms.uSurgeFilaments.value = GALAXY_SURGE.filamentIntensity * surge.filaments * surgeLight;
      mistUniforms.uSurgeFilamentReach.value = surge.filamentReach;
      beams.visible = surge.beams > 0;
      beamMaterial.uniforms.uGain.value = GALAXY_SURGE.beamIntensity * surge.beams * surgeLight * headroom;
      beamMaterial.uniforms.uBeamReach.value = surge.beamReach;
      // The distant stars creep with the galaxy so the backdrop is never perfectly fixed.
      backdrop.rotation.y = -GALAXY_MOTION.direction * state.drift * 0.06;

      if (!framing) return;
      const sway = TAU * state.time / GALAXY_CAMERA.swaySeconds;
      const radians = Math.PI / 180;
      const elevation = framing.elevation + GALAXY_CAMERA.swayElevation * radians * Math.sin(sway);
      const roll = framing.roll + GALAXY_CAMERA.swayRoll * radians * Math.sin(sway * 0.71 + 1.3);
      camera.position.set(0, framing.distance * Math.sin(elevation), framing.distance * Math.cos(elevation));
      camera.up.set(Math.sin(roll), Math.cos(roll), 0);
      camera.lookAt(0, 0, GALAXY.radius * GALAXY_CAMERA.lookAhead);
    },
    render() {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(compositeScene, compositeCamera);
    },
    dispose() {
      starGeometry.dispose();
      starMaterial.dispose();
      backdropGeometry.dispose();
      backdropMaterial.dispose();
      mistGeometry.dispose();
      for (const layer of mistLayers) layer.material.dispose();
      bulgeGeometry.dispose();
      bulgeMaterial.dispose();
      beamGeometry.dispose();
      beamMaterial.dispose();
      noise.dispose();
      compositeGeometry.dispose();
      compositeMaterial.dispose();
      target.dispose();
    },
  };
}
