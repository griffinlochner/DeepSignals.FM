import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import {
  STORM, STORM_COLOR, STORM_FLOW, STORM_LIGHTNING, STORM_MOTION, STORM_PATH, STORM_SKY, STORM_SURGE,
} from "./stormChaserConfig";
import { createStormSurge, updateStormSurge } from "./stormChaserSurge";

export type StormAudio = Partial<Pick<AudioReactiveSnapshot,
  "isActive" | "energy" | "smoothedEnergy" | "bass" | "mids" | "highs" | "kickPulse" | "kickPulseAcceptedEventSequence">>;
export type StormControls = {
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

export function createStormRandom(seed: number) {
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
export function stormEnergy(snapshot?: StormAudio | null) {
  if (!snapshot?.isActive) return 0;
  const { energyFloor, energyCeiling, rawEnergyMix } = STORM_MOTION;
  const smoothed = unit(snapshot.smoothedEnergy);
  const raw = Number.isFinite(snapshot.energy) ? unit(snapshot.energy) : smoothed;
  return unit((lerp(smoothed, raw, rawEnergyMix) - energyFloor) / (energyCeiling - energyFloor));
}

export function stormVelocity(speed: number) {
  const { cruiseSpeed, maxSpeed, speedCurve } = STORM_MOTION;
  return cruiseSpeed + (maxSpeed - cruiseSpeed) * Math.pow(unit(speed), speedCurve);
}

export function stormQuality(width: number, height: number, devicePixelRatio: number, constrained: boolean) {
  const compact = constrained || Math.min(width, height) < 600;
  const pixelBudget = compact ? 1_000_000 : 2_300_000;
  return {
    compact,
    pixelRatio: Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.7, Math.sqrt(pixelBudget / Math.max(1, width * height))),
    roadRows: compact ? 96 : 150,
    terrainColumns: compact ? 18 : 26,
    crystalClusters: compact ? 14 : 26,
    ribbonSegments: compact ? 56 : 96,
    detailRibbons: !compact,
    // Compact devices drop the rear cloud deck, the finest cloud detail, the planet and the wider bloom blur.
    skyDetail: !compact,
    bloomPasses: compact ? 1 : 2,
  };
}

// Tall viewports get a wider vertical field of view so the storm keeps its place above the road.
export function stormFov(aspect: number) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return lerp(STORM.tallFov, STORM.fov, smoothstep(STORM.tallAspect, STORM.wideAspect, safeAspect));
}

// Phase of one centerline term at the camera, wrapped in double precision so shaders never see a large distance.
export function stormPathPhase(travel: number, term: number) {
  return (STORM_PATH.frequency[term] * travel + STORM_PATH.phase[term]) % TAU;
}

// Centerline position `ahead` units in front of the camera, relative to the point of the centerline under it.
// The road surface is one eye height below this.
export function stormPathOffset<T extends { x: number; y: number; z: number }>(travel: number, ahead: number, target: T) {
  const { amplitude, frequency } = STORM_PATH;
  let x = 0;
  let y = 0;
  for (let term = 0; term < 4; term++) {
    const phase = stormPathPhase(travel, term);
    const wave = amplitude[term] * (Math.sin(phase + frequency[term] * ahead) - Math.sin(phase));
    if (term < 2) x += wave;
    else y += wave;
  }
  target.x = x;
  target.y = y;
  target.z = -ahead;
  return target;
}

// Where the camera looks: one eye height above the centerline a little way down the road.
export function stormCameraAim<T extends { x: number; y: number; z: number }>(travel: number, target: T) {
  stormPathOffset(travel, STORM_PATH.lookAhead, target);
  target.y += STORM_PATH.lookAhead * STORM_PATH.pitchBias;
  return target;
}

const MAX_TURN = STORM_PATH.amplitude[0] * STORM_PATH.frequency[0] ** 2
  + STORM_PATH.amplitude[1] * STORM_PATH.frequency[1] ** 2;

// Bank of the road surface `ahead` of the camera (radians, positive in a right-hand turn). The camera rolls
// by the same amount, so the road stays level in the frame and the horizon leans instead.
export function stormBank(travel: number, ahead = 0) {
  const { amplitude, frequency, bank } = STORM_PATH;
  let turn = 0;
  for (let term = 0; term < 2; term++) {
    turn += amplitude[term] * frequency[term] ** 2 * Math.sin(stormPathPhase(travel, term) + frequency[term] * ahead);
  }
  return -bank * turn / MAX_TURN;
}

// Elevation of the storm's cloud top at an azimuth. The sky shader uses the same profile.
export function stormCloudTop(azimuth: number) {
  const span = azimuth / STORM_SKY.halfWidth;
  return STORM_SKY.top * Math.exp(-1.6 * span * span) + 0.05;
}

// Brightness of a strike at an age: soft rise, decay, one softer return stroke, exactly zero at both ends.
export function stormFlashEnvelope(ageSeconds: number) {
  const flash = STORM_LIGHTNING;
  if (!(ageSeconds > 0) || ageSeconds >= flash.flashSeconds) return 0;
  const restrike = flash.restrike * Math.exp(-(((ageSeconds - flash.restrikeAt) / flash.restrikeWidth) ** 2));
  return smoothstep(0, flash.riseSeconds, ageSeconds)
    * Math.min(1, 1.3 * Math.exp(-ageSeconds / flash.decaySeconds) + restrike)
    * (1 - smoothstep(flash.flashSeconds * 0.55, flash.flashSeconds, ageSeconds));
}

function createStormStrike() {
  return {
    // Counts reuses of the slot, so the renderer knows when to rebuild its bolt. 0: never used.
    serial: 0,
    seed: 0,
    // 0: bolt from the cloud base to the ground. 1: bolt leaving the cloud into open sky. 2: flash inside the cloud.
    kind: 2,
    azimuth: 0,
    elevation: 0,
    // Angular radius of the glow inside the cloud.
    radius: 0.2,
    color: 0,
    strength: 0,
    active: false,
    age: 0,
    envelope: 0,
    // How much of the bolt has grown from its origin (0 to 1).
    reveal: 0,
  };
}

export type StormStrike = ReturnType<typeof createStormStrike>;

export function createStormLightning() {
  return {
    random: createStormRandom(STORM.seed ^ 0x1f9b),
    // Strikes fire when the charge reaches the threshold, which is redrawn after each one.
    charge: 0,
    threshold: 1,
    count: 0,
    strikes: Array.from({ length: STORM_LIGHTNING.slots }, createStormStrike),
  };
}

export type StormLightning = ReturnType<typeof createStormLightning>;

function launchStormStrike(lightning: StormLightning, intensity: number, violence: number) {
  const { random, strikes } = lightning;
  let slot = strikes[0];
  for (const strike of strikes) {
    if (!strike.active) { slot = strike; break; }
    if (strike.age > slot.age) slot = strike;
  }
  const boltChance = 0.45 + 0.25 * intensity + 0.3 * violence;
  slot.kind = random() > boltChance ? 2 : random() < 0.42 ? 1 : 0;
  slot.azimuth = (random() * 2 - 1) * STORM_SKY.halfWidth * 0.7;
  const top = stormCloudTop(slot.azimuth);
  const height = slot.kind === 0 ? lerp(0.25, 0.5, random()) : slot.kind === 1 ? lerp(0.55, 0.9, random()) : lerp(0.25, 0.8, random());
  slot.elevation = lerp(STORM_SKY.base, top, height);
  slot.radius = 0.12 + 0.12 * random() + (slot.kind === 2 ? 0.08 : 0) + 0.06 * violence;
  slot.strength = Math.min(1.6, 0.5 + 0.4 * random() + 0.2 * intensity + 0.6 * violence);
  let pick = random();
  slot.color = 0;
  while (slot.color < STORM_LIGHTNING.weights.length - 1 && pick >= STORM_LIGHTNING.weights[slot.color]) {
    pick -= STORM_LIGHTNING.weights[slot.color];
    slot.color++;
  }
  slot.seed = Math.floor(random() * 4294967296);
  slot.serial++;
  slot.active = true;
  slot.age = 0;
  slot.envelope = 0;
  slot.reveal = 0;
  lightning.count++;
}

// rate: strikes per second. intensity and violence (0 to 1) size the strikes. Only called while moving, so
// pause and MOTION off hold every strike mid-flash.
export function updateStormLightning(lightning: StormLightning, dt: number, rate: number, intensity: number, violence: number) {
  for (const strike of lightning.strikes) {
    if (!strike.active) continue;
    strike.age += dt;
    if (strike.age >= STORM_LIGHTNING.flashSeconds) {
      strike.active = false;
      strike.envelope = 0;
      continue;
    }
    strike.envelope = stormFlashEnvelope(strike.age);
    strike.reveal = Math.min(1, strike.age / STORM_LIGHTNING.revealSeconds);
  }
  lightning.charge += Math.max(0, rate) * dt;
  if (lightning.charge >= lightning.threshold) {
    lightning.charge = 0;
    lightning.threshold = STORM_LIGHTNING.thresholdMin + STORM_LIGHTNING.thresholdRange * lightning.random();
    launchStormStrike(lightning, intensity, violence);
  }
}

export function createStormState() {
  return {
    // travel is the unwrapped distance along the route. drive: smoothed music energy. speed: normalized
    // follower of drive. velocity: world units per second.
    travel: 0, drive: 0, speed: 0, velocity: 0, targetVelocity: 0,
    // Wrapped decorative clocks; all of them hold while the journey is frozen.
    beat: 0, flow: 0, drift: 0, spin: 0, ribbon: 0, hue: 0,
    // storm is the slow follower of sustained energy that sets how active the thunderstorm is.
    glow: 0, bass: 0, mids: 0, pulse: 0, sparkle: 0, storm: 0,
    // chroma: 0 restrained, 1 full. color: 0 grayscale (stopped), 1 colorized (playing).
    chroma: 1, color: 0,
    surge: createStormSurge(),
    lightning: createStormLightning(),
  };
}

export type StormState = ReturnType<typeof createStormState>;

// Palette position of the road beside the camera. CHROMA off holds it at the authored start.
export function stormHue(state: StormState) {
  return STORM_COLOR.hueStart + state.chroma * (state.hue + STORM_COLOR.hueEnergyShift * state.glow);
}

export function updateStormState(
  state: StormState,
  deltaSeconds: number,
  controls: StormControls,
  snapshot?: StormAudio | null,
) {
  const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.05)) : 0;
  const audio = controls.isPlaying && snapshot?.isActive ? snapshot : null;
  const energy = stormEnergy(audio);
  state.chroma = damp(state.chroma, controls.chromaEnabled === false ? 0 : 1, dt, 4, 4);
  // The color fade is not motion, so it follows real time even when frames are far apart.
  const fadeDt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.25)) : 0;
  const colorTarget = controls.isPlaying ? 1 : 0;
  state.color = damp(state.color, colorTarget, fadeDt, STORM_COLOR.playAttack, STORM_COLOR.playRelease);
  if (Math.abs(colorTarget - state.color) < 0.002) state.color = colorTarget;
  // Brightness and palette may follow the music with MOTION off; pause holds them.
  if (controls.isPlaying) state.glow = damp(state.glow, energy, dt, 2.2, 1);
  const moving = controls.isPlaying && controls.motionEnabled && !controls.reducedMotion;
  const surgeStarted = updateStormSurge(state.surge, dt, moving, audio);
  if (!moving) {
    // Pause and MOTION off hold the whole journey as a still frame; it resumes exactly where it stopped.
    state.velocity = 0;
    state.targetVelocity = 0;
    return;
  }
  const motion = STORM_MOTION;
  const flow = STORM_FLOW;
  const surge = state.surge.phases;
  // These envelopes move light and weather, so they are motion and freeze with it.
  state.bass = damp(state.bass, energy * unit(audio?.bass), dt, 2.6, 1.2);
  state.mids = damp(state.mids, energy * unit(audio?.mids), dt, 2.4, 1.2);
  state.sparkle = damp(state.sparkle, energy * unit(audio?.highs), dt, 3, 1.5);
  state.pulse = damp(state.pulse, unit(audio?.kickPulse), dt, 14, 3.5);
  state.storm = damp(state.storm, energy, dt, 0.5, 0.22);
  state.drive = damp(state.drive, energy, dt, motion.driveAttack, motion.driveRelease);
  state.speed += (state.drive - state.speed) * (1 - Math.exp(-dt * motion.speedResponse));
  // The SURGE boost is already a smooth function of event age, so it never jolts the ride.
  const boost = STORM_SURGE.speedBoost * surge.boost;
  state.targetVelocity = stormVelocity(energy) + boost;
  state.velocity = stormVelocity(state.speed) + boost;
  state.travel += state.velocity * dt;
  const bpm = typeof controls.sourceBpm === "number" && controls.sourceBpm >= flow.minBpm && controls.sourceBpm <= flow.maxBpm
    ? controls.sourceBpm : flow.defaultBpm;
  state.beat = (state.beat + dt * bpm / 60) % flow.wrap;
  state.flow = (state.flow + dt * (flow.flow + flow.flowEnergy * state.drive)) % flow.wrap;
  state.drift = (state.drift + dt * (flow.drift + flow.driftStorm * state.storm + flow.driftSurge * surge.storm)) % flow.wrap;
  state.spin = (state.spin + dt * (flow.spin + flow.spinStorm * state.storm + flow.spinSurge * surge.storm)) % flow.wrap;
  state.ribbon = (state.ribbon + dt * (flow.ribbon + flow.ribbonMids * state.mids + flow.ribbonSurge * surge.storm)) % flow.wrap;
  if (controls.chromaEnabled !== false) {
    const rate = 1 + STORM_COLOR.hueEnergyRate * state.glow + STORM_SURGE.hueRate * surge.storm;
    state.hue = (state.hue + dt * rate / STORM_COLOR.hueDriftSeconds) % 1;
  }
  const lightning = STORM_LIGHTNING;
  // The storm breaks close to the end of the SURGE charge instead of whenever the next strike was due.
  if (surgeStarted) state.lightning.charge = Math.max(state.lightning.charge, state.lightning.threshold - 0.9);
  updateStormLightning(
    state.lightning, dt,
    lightning.quietRate + lightning.stormRate * state.storm + lightning.sparkleRate * state.sparkle + lightning.surgeRate * surge.storm,
    state.storm, surge.storm);
}
