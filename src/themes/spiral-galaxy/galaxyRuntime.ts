import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import { GALAXY, GALAXY_CAMERA, GALAXY_COLOR, GALAXY_MOTION, GALAXY_SURGE } from "./galaxyConfig";
import { createGalaxySurge, updateGalaxySurge } from "./galaxySurge";

export type GalaxyAudio = Partial<Pick<AudioReactiveSnapshot,
  "isActive" | "smoothedEnergy" | "bass" | "highs" | "kickPulseAcceptedEventSequence">>;
export type GalaxyControls = { isPlaying: boolean; motionEnabled: boolean; reducedMotion: boolean; chromaEnabled?: boolean };

const TAU = Math.PI * 2;
// Common period of the two palette clocks, so wrapping never causes a visible step.
const HUE_PERIOD_SECONDS = GALAXY_COLOR.hueDriftSeconds * GALAXY_COLOR.hueWaveSeconds;

function unit(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

function damp(current: number, target: number, dt: number, attack: number, release: number) {
  return current + (target - current) * (1 - Math.exp(-dt * (target > current ? attack : release)));
}

// Sustained energy only: kicks and transients never reach the rotation.
export function galaxyMusicEnergy(snapshot?: GalaxyAudio | null) {
  if (!snapshot?.isActive) return 0;
  const { energyFloor, energyCeiling, energyCurve } = GALAXY_MOTION;
  return Math.pow(unit((unit(snapshot.smoothedEnergy) - energyFloor) / (energyCeiling - energyFloor)), energyCurve);
}

export function galaxyQuality(width: number, height: number, devicePixelRatio: number, constrained: boolean) {
  const compact = constrained || Math.min(width, height) < 600;
  const pixelBudget = compact ? 1_100_000 : 2_600_000;
  return {
    pixelRatio: Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.6, Math.sqrt(pixelBudget / Math.max(1, width * height))),
    stars: compact ? 100_000 : 240_000,
    backgroundStars: compact ? 1400 : 2600,
    mistLayers: compact ? 2 : 3,
    noiseSize: compact ? 128 : 256,
    surgeBeams: compact ? GALAXY_SURGE.compactBeamCount : GALAXY_SURGE.beamCount,
    // Compact devices drop the finest octave of the plasma filaments.
    surgeFilamentDetail: !compact,
  };
}

// Sizes the disk against the tighter viewport axis and turns it toward the long axis on tall screens.
export function galaxyFraming(aspect: number) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const linear = unit((safeAspect - GALAXY_CAMERA.tallAspect) / (GALAXY_CAMERA.wideAspect - GALAXY_CAMERA.tallAspect));
  const wide = linear * linear * (3 - 2 * linear);
  const radians = Math.PI / 180;
  const elevation = (GALAXY_CAMERA.tallElevation + (GALAXY_CAMERA.wideElevation - GALAXY_CAMERA.tallElevation) * wide) * radians;
  const roll = (GALAXY_CAMERA.tallRoll + (GALAXY_CAMERA.wideRoll - GALAXY_CAMERA.tallRoll) * wide) * radians;
  const major = GALAXY.radius;
  const minor = GALAXY.radius * Math.sin(elevation);
  const halfWidth = Math.hypot(major * Math.cos(roll), minor * Math.sin(roll));
  const halfHeight = Math.hypot(major * Math.sin(roll), minor * Math.cos(roll));
  const overflow = GALAXY_CAMERA.tallOverflow + (GALAXY_CAMERA.wideOverflow - GALAXY_CAMERA.tallOverflow) * wide;
  const distance = Math.max(halfWidth / safeAspect, halfHeight) / (overflow * Math.tan(GALAXY_CAMERA.fov * radians / 2));
  return { elevation, roll, distance };
}

export function createGalaxyState() {
  return {
    // Pattern angle (wrapped) and the unwrapped extra angle of the differentially rotating populations.
    rotation: 0, drift: 0,
    time: 0, hueTime: 0,
    // flow: 0 at rest, 1 while playing. drive: smoothed music energy. speed: radians per second.
    flow: 0, drive: 0, speed: 0, targetSpeed: 0,
    glow: 0, coreGlow: 0, sparkle: 0, chroma: 1,
    surge: createGalaxySurge(),
  };
}

export type GalaxyState = ReturnType<typeof createGalaxyState>;

export function updateGalaxyState(
  state: GalaxyState,
  deltaSeconds: number,
  controls: GalaxyControls,
  snapshot?: GalaxyAudio | null,
) {
  const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.05)) : 0;
  const energy = controls.isPlaying ? galaxyMusicEnergy(snapshot) : 0;
  state.chroma = damp(state.chroma, controls.chromaEnabled === false ? 0 : 1, dt, 4, 4);
  if (controls.isPlaying) {
    // Illumination may follow the music with MOTION off; pause holds it.
    state.glow = damp(state.glow, energy, dt, 1.6, 0.8);
    state.coreGlow = damp(state.coreGlow, energy * unit(snapshot?.bass), dt, 2.2, 1);
  }
  if (!controls.motionEnabled || controls.reducedMotion) {
    // MOTION off is an immediate, complete freeze.
    state.flow = 0;
    state.speed = 0;
    state.targetSpeed = 0;
    updateGalaxySurge(state.surge, dt, false, 0, snapshot);
    return;
  }
  state.flow = damp(state.flow, controls.isPlaying ? 1 : 0, dt, GALAXY_MOTION.flowAttack, GALAXY_MOTION.flowRelease);
  updateGalaxySurge(state.surge, dt, controls.isPlaying, state.flow, snapshot);
  state.drive = damp(state.drive, energy, dt, GALAXY_MOTION.driveAttack, GALAXY_MOTION.driveRelease);
  // A SURGE adds a little spin through the same follower, so it never jolts the rotation.
  state.targetSpeed = state.flow * (GALAXY_MOTION.idleSpeed
    + (GALAXY_MOTION.maxSpeed - GALAXY_MOTION.idleSpeed) * state.drive
    + GALAXY_SURGE.spinBoost * state.surge.phases.glow);
  const previousSpeed = state.speed;
  state.speed += (state.targetSpeed - state.speed) * (1 - Math.exp(-dt * GALAXY_MOTION.speedResponse));
  if (!controls.isPlaying && state.flow < 0.004) {
    // Finish the glide so a paused galaxy is completely still.
    state.flow = 0;
    state.speed = 0;
    state.targetSpeed = 0;
  }
  const angle = (previousSpeed + state.speed) * 0.5 * dt;
  state.rotation = (state.rotation + angle) % TAU;
  state.drift += angle * GALAXY_MOTION.differentialDrift;
  state.sparkle = damp(state.sparkle, energy * unit(snapshot?.highs), dt, 3, 1.5);
  // Twinkle, sway and palette clocks glide to rest with the rotation.
  state.time += dt * state.flow;
  if (controls.chromaEnabled !== false) state.hueTime = (state.hueTime + dt * state.flow) % HUE_PERIOD_SECONDS;
}
