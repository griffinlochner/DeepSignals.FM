import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import {
  RAPIDS, RAPIDS_CAMERA, RAPIDS_COLOR, RAPIDS_FLORA, RAPIDS_FLOW, RAPIDS_MOTION, RAPIDS_PATH, RAPIDS_RIVER, RAPIDS_SURGE,
} from "./mycelialRapidsConfig";
import { createRapidsSurge, updateRapidsSurge } from "./mycelialRapidsSurge";

export type RapidsAudio = Partial<Pick<AudioReactiveSnapshot,
  "isActive" | "energy" | "smoothedEnergy" | "bass" | "mids" | "highs" | "kickPulse" | "kickPulseAcceptedEventSequence">>;
export type RapidsControls = {
  isPlaying: boolean;
  motionEnabled: boolean;
  reducedMotion: boolean;
  chromaEnabled?: boolean;
  sourceBpm?: number | null;
};

const TAU = Math.PI * 2;

function unit(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

function smoothstep(low: number, high: number, value: number) {
  const x = unit((value - low) / (high - low));
  return x * x * (3 - 2 * x);
}

function damp(current: number, target: number, dt: number, attack: number, release: number) {
  return current + (target - current) * (1 - Math.exp(-dt * (target > current ? attack : release)));
}

export function createRapidsRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Mostly sustained energy with a little raw energy for life. Kicks and transients never reach travel.
export function rapidsEnergy(snapshot?: RapidsAudio | null) {
  if (!snapshot?.isActive) return 0;
  const { energyFloor, energyCeiling, rawEnergyMix } = RAPIDS_MOTION;
  const smoothed = unit(snapshot.smoothedEnergy);
  const raw = Number.isFinite(snapshot.energy) ? unit(snapshot.energy) : smoothed;
  return unit((lerp(smoothed, raw, rawEnergyMix) - energyFloor) / (energyCeiling - energyFloor));
}

// Speed in calm water for a normalized follower value; the current multiplies it.
export function rapidsVelocity(speed: number) {
  const { driftSpeed, maxSpeed, speedCurve } = RAPIDS_MOTION;
  return driftSpeed + (maxSpeed - driftSpeed) * Math.pow(unit(speed), speedCurve);
}

export function rapidsQuality(width: number, height: number, devicePixelRatio: number, constrained: boolean) {
  const compact = constrained || Math.min(width, height) < 600;
  const pixelBudget = compact ? 1_000_000 : 2_300_000;
  return {
    compact,
    pixelRatio: Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.7, Math.sqrt(pixelBudget / Math.max(1, width * height))),
    waterRows: compact ? 100 : 150,
    waterColumns: compact ? 14 : 20,
    terrainColumns: compact ? 22 : 30,
    colonies: compact ? 26 : 48,
    giants: compact ? 5 : 9,
    trunks: compact ? 18 : 30,
    roots: compact ? 16 : 30,
    foliageClusters: compact ? 60 : 110,
    rocks: compact ? 36 : 64,
    crystalClusters: compact ? 7 : 12,
    archVines: compact ? 14 : 26,
    canopyVines: compact ? 40 : 76,
    spores: compact ? 320 : 700,
    wisps: compact ? 6 : 12,
    // Compact devices drop the lower leaf canopy, the planet, the ribbons of light and the wider bloom blur.
    skyDetail: !compact,
    bloomPasses: compact ? 1 : 2,
  };
}

// Tall viewports get a wider vertical field of view so the canopy and the banks stay in the frame.
export function rapidsFov(aspect: number) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return lerp(RAPIDS.tallFov, RAPIDS.fov, smoothstep(RAPIDS.tallAspect, RAPIDS.wideAspect, safeAspect));
}

// Phase of one centerline term at the camera, wrapped in double precision so shaders never see a large distance.
export function rapidsPathPhase(travel: number, term: number) {
  return (RAPIDS_PATH.frequency[term] * travel + RAPIDS_PATH.phase[term]) % TAU;
}

// Cascades passed by a distance, as a smooth staircase: whole steps plus the share of the one in progress.
function cascadeSteps(distance: number) {
  const { cascadeSpacing, cascadeLength } = RAPIDS_PATH;
  const steps = distance / cascadeSpacing;
  const half = 0.5 * cascadeLength / cascadeSpacing;
  return Math.floor(steps) + smoothstep(0.5 - half, 0.5 + half, steps - Math.floor(steps));
}

// Centerline position `ahead` units downstream of the camera, relative to the point of the centerline under
// it. The calm water surface is one eye height below this.
export function rapidsPathOffset<T extends { x: number; y: number; z: number }>(travel: number, ahead: number, target: T) {
  const { amplitude, frequency, grade, cascadeDrop } = RAPIDS_PATH;
  let x = 0;
  let y = 0;
  for (let term = 0; term < 4; term++) {
    const phase = rapidsPathPhase(travel, term);
    const wave = amplitude[term] * (Math.sin(phase + frequency[term] * ahead) - Math.sin(phase));
    if (term < 2) x += wave;
    else y += wave;
  }
  target.x = x;
  target.y = y - grade * ahead - cascadeDrop * (cascadeSteps(travel + ahead) - cascadeSteps(travel));
  target.z = -ahead;
  return target;
}

// How steeply the river falls (drop per unit) at a distance along the route. Never negative.
export function rapidsDescent(distance: number) {
  const { amplitude, frequency, phase, grade, cascadeDrop, cascadeSpacing, cascadeLength } = RAPIDS_PATH;
  let fall = grade;
  for (let term = 2; term < 4; term++) fall -= amplitude[term] * frequency[term] * Math.cos(frequency[term] * distance + phase[term]);
  const steps = distance / cascadeSpacing;
  const x = unit(((steps - Math.floor(steps)) * cascadeSpacing - 0.5 * (cascadeSpacing - cascadeLength)) / cascadeLength);
  return fall + cascadeDrop * 6 * x * (1 - x) / cascadeLength;
}

// 0 in calm water, 1 in full rapids.
export function rapidsRapid(distance: number) {
  return smoothstep(RAPIDS_PATH.rapidLow, RAPIDS_PATH.rapidHigh, rapidsDescent(distance));
}

// Distance from the centerline to the shoreline on one side (-1 or 1). The shaders use the same sum.
export function rapidsHalfWidth(distance: number, side: number) {
  const river = RAPIDS_RIVER;
  let width = river.halfWidth;
  for (let term = 0; term < 4; term++) {
    width += river.widthAmplitude[term]
      * Math.sin(TAU * distance / river.widthLength[term] + river.widthPhase[term] + river.widthSidePhase[term] * side);
  }
  return width;
}

// 1 under dense canopy, 0 in an open clearing. The shaders use the same sum.
export function rapidsCanopy(distance: number) {
  return smoothstep(-0.35, 0.45, Math.sin(TAU * distance / 960 + 0.6) + 0.45 * Math.sin(TAU * distance / 384 + 2));
}

// Height above the calm water of the underside of a root arch, `across` units from the centerline, for a
// river of the given half widths. The limb shader builds the arch from the same profile.
export function rapidsArchUnderside(across: number, apex: number, thickness: number, leftWidth: number, rightWidth: number) {
  const flora = RAPIDS_FLORA;
  const left = leftWidth + flora.archReach;
  const t = unit((across + left) / (left + rightWidth + flora.archReach));
  const center = apex * Math.pow(Math.max(Math.sin(Math.PI * t), 0), 0.7) - flora.archSink;
  return center - thickness * (0.6 + 0.4 * Math.pow(Math.abs(2 * t - 1), 1.5));
}

// Where the camera looks: one eye height above the centerline a little way downstream.
export function rapidsCameraAim<T extends { x: number; y: number; z: number }>(travel: number, target: T) {
  rapidsPathOffset(travel, RAPIDS_PATH.lookAhead, target);
  target.y += RAPIDS_PATH.lookAhead * RAPIDS_PATH.pitchBias;
  return target;
}

const MAX_TURN = RAPIDS_PATH.amplitude[0] * RAPIDS_PATH.frequency[0] ** 2
  + RAPIDS_PATH.amplitude[1] * RAPIDS_PATH.frequency[1] ** 2;

// Roll of the camera into the bend it is in (radians, positive in a right-hand bend).
export function rapidsBank(travel: number) {
  const { amplitude, frequency, bank } = RAPIDS_PATH;
  let turn = 0;
  for (let term = 0; term < 2; term++) turn += amplitude[term] * frequency[term] ** 2 * Math.sin(rapidsPathPhase(travel, term));
  return -bank * turn / MAX_TURN;
}

export function createRapidsState() {
  return {
    // travel is the unwrapped distance along the route. drive: smoothed music energy. speed: normalized
    // follower of drive. current: eased share of rapids under the camera. velocity: world units per second.
    travel: 0, drive: 0, speed: 0, current: 0, velocity: 0, targetVelocity: 0,
    // Distance the water's surface has moved downstream, wrapped at the pattern period.
    water: 0,
    // Wrapped decorative clocks; all of them hold while the journey is frozen.
    beat: 0, flow: 0, wave: 0, sway: 0, net: 0, drift: 0, hue: 0,
    // awake is the slow follower of sustained energy that sets how much of the mycelium is lit.
    glow: 0, bass: 0, mids: 0, pulse: 0, sparkle: 0, awake: 0,
    // chroma: 0 restrained, 1 full. color: 0 grayscale (stopped), 1 colorized (playing).
    chroma: 1, color: 0,
    surge: createRapidsSurge(),
  };
}

export type RapidsState = ReturnType<typeof createRapidsState>;

// Palette position of the river beside the camera. CHROMA off holds it at the authored start.
export function rapidsHue(state: RapidsState) {
  return RAPIDS_COLOR.hueStart + state.chroma * (state.hue + RAPIDS_COLOR.hueEnergyShift * state.glow);
}

// The float's own motion on the water: x sideways, y up, roll in radians. Every term is a smooth function
// of a wrapped clock (in multiples of 1 / wrap), so it holds with them and never jumps.
export function rapidsCameraOffset<T extends { x: number; y: number; roll: number }>(
  state: Pick<RapidsState, "sway" | "wave" | "current">, target: T,
) {
  const camera = RAPIDS_CAMERA;
  const sway = TAU * state.sway;
  target.x = camera.drift * (0.65 * Math.sin(0.25 * sway) + 0.35 * Math.sin(0.4375 * sway + 1.3));
  target.y = (camera.bob + camera.bobRapid * state.current) * Math.sin(0.5 * TAU * state.wave);
  target.roll = camera.roll * Math.sin(0.375 * sway + 0.6);
  return target;
}

export function updateRapidsState(
  state: RapidsState,
  deltaSeconds: number,
  controls: RapidsControls,
  snapshot?: RapidsAudio | null,
) {
  const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.05)) : 0;
  const audio = controls.isPlaying && snapshot?.isActive ? snapshot : null;
  const energy = rapidsEnergy(audio);
  state.chroma = damp(state.chroma, controls.chromaEnabled === false ? 0 : 1, dt, 4, 4);
  // The color fade is not motion, so it follows real time even when frames are far apart.
  const fadeDt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.25)) : 0;
  const colorTarget = controls.isPlaying ? 1 : 0;
  state.color = damp(state.color, colorTarget, fadeDt, RAPIDS_COLOR.playAttack, RAPIDS_COLOR.playRelease);
  if (Math.abs(colorTarget - state.color) < 0.002) state.color = colorTarget;
  // Brightness and palette may follow the music with MOTION off; pause holds them.
  if (controls.isPlaying) state.glow = damp(state.glow, energy, dt, 2.2, 1);
  const moving = controls.isPlaying && controls.motionEnabled && !controls.reducedMotion;
  updateRapidsSurge(state.surge, dt, moving, audio);
  if (!moving) {
    // Pause and MOTION off hold the whole journey as a still frame; it resumes exactly where it stopped.
    state.velocity = 0;
    state.targetVelocity = 0;
    return;
  }
  const motion = RAPIDS_MOTION;
  const flow = RAPIDS_FLOW;
  const surge = state.surge.phases;
  // These envelopes move light and water, so they are motion and freeze with it.
  state.bass = damp(state.bass, energy * unit(audio?.bass), dt, 2.6, 1.2);
  state.mids = damp(state.mids, energy * unit(audio?.mids), dt, 2.4, 1.2);
  state.sparkle = damp(state.sparkle, energy * unit(audio?.highs), dt, 3, 1.5);
  state.pulse = damp(state.pulse, unit(audio?.kickPulse), dt, 14, 3.5);
  state.awake = damp(state.awake, energy, dt, 0.5, 0.22);
  state.drive = damp(state.drive, energy, dt, motion.driveAttack, motion.driveRelease);
  state.speed += (state.drive - state.speed) * (1 - Math.exp(-dt * motion.speedResponse));
  // The river carries the float faster through rapids; the share is eased so a cascade never jolts it.
  state.current += (rapidsRapid(state.travel) - state.current) * (1 - Math.exp(-dt * motion.currentResponse));
  const current = motion.calmCurrent + motion.rapidCurrent * state.current;
  // The SURGE boost is already a smooth function of event age.
  const boost = RAPIDS_SURGE.speedBoost * surge.boost;
  state.targetVelocity = rapidsVelocity(energy) * current + boost;
  state.velocity = rapidsVelocity(state.speed) * current + boost;
  state.travel += state.velocity * dt;
  state.water = (state.water + dt * (motion.waterBase + motion.waterShare * state.velocity)) % RAPIDS.period;
  const bpm = typeof controls.sourceBpm === "number" && controls.sourceBpm >= flow.minBpm && controls.sourceBpm <= flow.maxBpm
    ? controls.sourceBpm : flow.defaultBpm;
  state.beat = (state.beat + dt * bpm / 60) % flow.wrap;
  state.flow = (state.flow + dt * (flow.flow + flow.flowEnergy * state.drive)) % flow.wrap;
  state.wave = (state.wave + dt * (flow.wave + flow.waveEnergy * state.drive + flow.waveSurge * surge.awaken)) % flow.wrap;
  state.sway = (state.sway + dt * (flow.sway + flow.swayMids * state.mids + flow.swaySurge * surge.awaken)) % flow.wrap;
  state.net = (state.net + dt * (flow.net + flow.netMids * state.mids + flow.netSurge * surge.awaken)) % flow.wrap;
  state.drift = (state.drift + dt * (flow.drift + flow.driftEnergy * state.awake)) % flow.wrap;
  if (controls.chromaEnabled !== false) {
    const rate = 1 + RAPIDS_COLOR.hueEnergyRate * state.glow + RAPIDS_SURGE.hueRate * surge.awaken;
    state.hue = (state.hue + dt * rate / RAPIDS_COLOR.hueDriftSeconds) % 1;
  }
}
