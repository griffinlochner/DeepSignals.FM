import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import {
  PSY_TUNNEL, PSY_TUNNEL_COLOR, PSY_TUNNEL_FLOW, PSY_TUNNEL_MOTION, PSY_TUNNEL_PATH, PSY_TUNNEL_SURGE,
} from "./psyTunnelConfig";
import { createPsyTunnelSurge, updatePsyTunnelSurge } from "./psyTunnelSurge";

export type PsyTunnelAudio = Partial<Pick<AudioReactiveSnapshot,
  "isActive" | "energy" | "smoothedEnergy" | "bass" | "mids" | "highs" | "kickPulse" | "kickPulseAcceptedEventSequence">>;
export type PsyTunnelControls = {
  isPlaying: boolean;
  motionEnabled: boolean;
  reducedMotion: boolean;
  chromaEnabled?: boolean;
  sourceBpm?: number | null;
};

const TAU = Math.PI * 2;
// Signal tracers move in eighth steps of the runner clock, so it wraps after eight tunnel lengths.
const RUNNER_WRAP = 8 * (PSY_TUNNEL.depth + PSY_TUNNEL.behind);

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

export function createPsyTunnelRandom(seed: number) {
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
export function psyTunnelEnergy(snapshot?: PsyTunnelAudio | null) {
  if (!snapshot?.isActive) return 0;
  const { energyFloor, energyCeiling, rawEnergyMix } = PSY_TUNNEL_MOTION;
  const smoothed = unit(snapshot.smoothedEnergy);
  const raw = Number.isFinite(snapshot.energy) ? unit(snapshot.energy) : smoothed;
  return unit((lerp(smoothed, raw, rawEnergyMix) - energyFloor) / (energyCeiling - energyFloor));
}

export function psyTunnelVelocity(speed: number) {
  const { cruiseSpeed, maxSpeed, speedCurve } = PSY_TUNNEL_MOTION;
  return cruiseSpeed + (maxSpeed - cruiseSpeed) * Math.pow(unit(speed), speedCurve);
}

export function psyTunnelQuality(width: number, height: number, devicePixelRatio: number, constrained: boolean) {
  const compact = constrained || Math.min(width, height) < 600;
  const pixelBudget = compact ? 1_000_000 : 2_400_000;
  return {
    compact,
    pixelRatio: Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.7, Math.sqrt(pixelBudget / Math.max(1, width * height))),
    // Divisible by 24, so the corners of the hexagonal and octagonal sections land near vertices.
    wallSides: compact ? 72 : 96,
    wallRows: compact ? 112 : 176,
    ribbonSegments: compact ? 110 : 190,
    detailRibbons: !compact,
    tracers: compact ? 180 : 420,
    // Compact devices drop the finest wall overlays and the second, wider bloom blur.
    wallDetail: !compact,
    bloomPasses: compact ? 1 : 2,
  };
}

// Tall viewports get a wider vertical field of view so the walls stay in frame at the sides.
export function psyTunnelFov(aspect: number) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return lerp(PSY_TUNNEL.tallFov, PSY_TUNNEL.fov, smoothstep(PSY_TUNNEL.tallAspect, PSY_TUNNEL.wideAspect, safeAspect));
}

// Phase of one centerline term at the camera, wrapped in double precision so shaders never see a large distance.
export function psyTunnelPathPhase(travel: number, term: number) {
  return (PSY_TUNNEL_PATH.frequency[term] * travel + PSY_TUNNEL_PATH.phase[term]) % TAU;
}

// Centerline position `ahead` units in front of the camera, relative to the camera.
export function psyTunnelPathOffset<T extends { x: number; y: number; z: number }>(travel: number, ahead: number, target: T) {
  const { amplitude, frequency } = PSY_TUNNEL_PATH;
  let x = 0;
  let y = 0;
  for (let term = 0; term < 4; term++) {
    const phase = psyTunnelPathPhase(travel, term);
    const wave = amplitude[term] * (Math.sin(phase + frequency[term] * ahead) - Math.sin(phase));
    if (term < 2) x += wave;
    else y += wave;
  }
  target.x = x;
  target.y = y;
  target.z = -ahead;
  return target;
}

const MAX_TURN = PSY_TUNNEL_PATH.amplitude[0] * PSY_TUNNEL_PATH.frequency[0] ** 2
  + PSY_TUNNEL_PATH.amplitude[1] * PSY_TUNNEL_PATH.frequency[1] ** 2;

// Camera roll into the current sideways curve of the route.
export function psyTunnelRoll(travel: number) {
  const { amplitude, frequency, bank } = PSY_TUNNEL_PATH;
  let turn = 0;
  for (let term = 0; term < 2; term++) turn += amplitude[term] * frequency[term] ** 2 * Math.sin(psyTunnelPathPhase(travel, term));
  return bank * turn / MAX_TURN;
}

export function createPsyTunnelState() {
  return {
    // travel is the unwrapped distance along the route. drive: smoothed music energy. speed: normalized
    // follower of drive. velocity: world units per second.
    travel: 0, drive: 0, speed: 0, velocity: 0, targetVelocity: 0,
    // Wrapped decorative clocks; all of them hold while the journey is frozen.
    beat: 0, flow: 0, spin: 0, drift: 0, runner: 0, hue: 0,
    glow: 0, bass: 0, mids: 0, pulse: 0, sparkle: 0,
    // chroma: 0 restrained, 1 full. color: 0 grayscale (stopped), 1 colorized (playing).
    chroma: 1, color: 0,
    surge: createPsyTunnelSurge(),
  };
}

export type PsyTunnelState = ReturnType<typeof createPsyTunnelState>;

// Palette position of the wall beside the camera. CHROMA off holds it at the authored start.
export function psyTunnelHue(state: PsyTunnelState) {
  return PSY_TUNNEL_COLOR.hueStart + state.chroma * state.hue;
}

export function updatePsyTunnelState(
  state: PsyTunnelState,
  deltaSeconds: number,
  controls: PsyTunnelControls,
  snapshot?: PsyTunnelAudio | null,
) {
  const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.05)) : 0;
  const audio = controls.isPlaying && snapshot?.isActive ? snapshot : null;
  const energy = psyTunnelEnergy(audio);
  state.chroma = damp(state.chroma, controls.chromaEnabled === false ? 0 : 1, dt, 4, 4);
  // The color fade is not motion, so it follows real time even when frames are far apart.
  const fadeDt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.25)) : 0;
  const colorTarget = controls.isPlaying ? 1 : 0;
  state.color = damp(state.color, colorTarget, fadeDt, PSY_TUNNEL_COLOR.playAttack, PSY_TUNNEL_COLOR.playRelease);
  if (Math.abs(colorTarget - state.color) < 0.002) state.color = colorTarget;
  // Brightness and vividness may follow the music with MOTION off; pause holds them.
  if (controls.isPlaying) state.glow = damp(state.glow, energy, dt, 2.2, 1);
  const moving = controls.isPlaying && controls.motionEnabled && !controls.reducedMotion;
  updatePsyTunnelSurge(state.surge, dt, moving, audio);
  if (!moving) {
    // Pause and MOTION off hold the whole journey as a still frame; it resumes exactly where it stopped.
    state.velocity = 0;
    state.targetVelocity = 0;
    return;
  }
  const motion = PSY_TUNNEL_MOTION;
  const flow = PSY_TUNNEL_FLOW;
  const surge = state.surge.phases;
  // These envelopes breathe the bore and flash the lights, so they are motion and freeze with it.
  state.bass = damp(state.bass, energy * unit(audio?.bass), dt, 2.6, 1.2);
  state.mids = damp(state.mids, energy * unit(audio?.mids), dt, 2.4, 1.2);
  state.sparkle = damp(state.sparkle, energy * unit(audio?.highs), dt, 3, 1.5);
  state.pulse = damp(state.pulse, unit(audio?.kickPulse), dt, 14, 3.5);
  state.drive = damp(state.drive, energy, dt, motion.driveAttack, motion.driveRelease);
  state.speed += (state.drive - state.speed) * (1 - Math.exp(-dt * motion.speedResponse));
  // The SURGE boost is already a smooth function of event age, so it never jolts the ride.
  const boost = PSY_TUNNEL_SURGE.speedBoost * surge.boost;
  state.targetVelocity = psyTunnelVelocity(energy) + boost;
  state.velocity = psyTunnelVelocity(state.speed) + boost;
  state.travel += state.velocity * dt;
  const bpm = typeof controls.sourceBpm === "number" && controls.sourceBpm >= flow.minBpm && controls.sourceBpm <= flow.maxBpm
    ? controls.sourceBpm : flow.defaultBpm;
  state.beat = (state.beat + dt * bpm / 60) % flow.wrap;
  state.flow = (state.flow + dt * (flow.bandSpeed + flow.bandSpeedEnergy * state.drive) / flow.bandLength) % flow.wrap;
  state.spin = (state.spin + dt * (flow.spin + flow.spinEnergy * state.drive + PSY_TUNNEL_SURGE.spinBoost * surge.glow)) % flow.wrap;
  state.drift = (state.drift + dt * flow.drift) % flow.wrap;
  state.runner = (state.runner + dt * flow.runnerSpeed) % RUNNER_WRAP;
  if (controls.chromaEnabled !== false) {
    const rate = 1 + PSY_TUNNEL_COLOR.hueEnergyRate * state.glow + PSY_TUNNEL_SURGE.hueRate * surge.glow;
    state.hue = (state.hue + dt * rate / PSY_TUNNEL_COLOR.hueDriftSeconds) % 1;
  }
}
