import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import { mapSmoothedEnergyToHue } from "../../app/sharedChroma";
import {
  DEEP_RUNNER, DEEP_RUNNER_COLOR, DEEP_RUNNER_FLYBY, DEEP_RUNNER_MOTION, DEEP_RUNNER_NEBULA, DEEP_RUNNER_STEERING,
  DEEP_RUNNER_VORTEX,
} from "./deepRunnerConfig";

export type DeepRunnerAudio = Partial<Pick<AudioReactiveSnapshot,
  "isActive" | "smoothedEnergy" | "bass" | "highs" | "kickPulse">>;
export type DeepRunnerControls = {
  isPlaying: boolean;
  motionEnabled: boolean;
  reducedMotion: boolean;
  chromaEnabled?: boolean;
  signalId?: string | null;
};
export type DeepRunnerFlybyKind = (typeof DEEP_RUNNER_FLYBY.sequence)[number];

export type DeepRunnerNebula = {
  active: boolean;
  x: number; y: number; z: number;
  size: number; aspect: number; rotation: number;
  // 0: rounded cloud, 1: plasma curtain.
  curtain: number;
  hue: number; hueSpread: number; seed: number; gain: number;
};

export type DeepRunnerFlyby = {
  kind: DeepRunnerFlybyKind | null;
  // Increments on every spawn so the renderer knows to reconfigure its pooled meshes.
  serial: number;
  x: number; y: number; z: number;
  radius: number;
  ringed: boolean; moon: boolean;
  tilt: number; hue: number; seed: number;
  // Gates in a row and the distance between them.
  count: number; spacing: number;
  // Distance past the camera at which the whole feature has left.
  exit: number;
};

export type DeepRunnerState = {
  signalId: string | null | undefined;
  // drive: smoothed music energy. speed: normalized 0..1 follower of drive. velocity: world units per second.
  drive: number; speed: number; velocity: number; targetVelocity: number;
  streak: number; streakLength: number;
  // Clocks; all of them hold while the journey is frozen.
  travel: number; time: number; flow: number; spin: number; steerTime: number; hueTime: number;
  // Energy-mapped hue in degrees, as in Signal Runner.
  hueOffset: number;
  glow: number; bass: number; pulse: number; sparkle: number;
  // chroma: 0 restrained, 1 full. color: 0 grayscale (stopped), 1 colorized (playing).
  chroma: number; color: number;
  bendX: number; bendY: number; roll: number; haze: number;
  // Orientation of the distant sky as a quaternion (x, y, z, w); it turns against the route.
  heading: [number, number, number, number];
  random: () => number;
  nebulae: DeepRunnerNebula[];
  nextNebulaAt: number;
  flyby: DeepRunnerFlyby;
  flybyIndex: number;
  nextFlybyAt: number;
};

const TAU = Math.PI * 2;
// The shared ribbon spin wraps here; ribbon spin multiples are quarter steps, so the wrap is invisible.
const SPIN_PERIOD = TAU * 4;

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

export function createDeepRunnerRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Sustained energy only: kicks and transients never reach the travel speed.
export function deepRunnerEnergy(snapshot?: DeepRunnerAudio | null) {
  if (!snapshot?.isActive) return 0;
  const { energyFloor, energyCeiling } = DEEP_RUNNER_MOTION;
  return unit((unit(snapshot.smoothedEnergy) - energyFloor) / (energyCeiling - energyFloor));
}

export function deepRunnerVelocity(speed: number) {
  const { cruiseSpeed, maxSpeed, speedCurve } = DEEP_RUNNER_MOTION;
  return cruiseSpeed + (maxSpeed - cruiseSpeed) * Math.pow(unit(speed), speedCurve);
}

// Palette travel as a fraction of the loop: a slow drift plus the energy-mapped offset. CHROMA off holds it at zero.
export function deepRunnerHueShift(state: DeepRunnerState) {
  return state.chroma * (state.hueTime / DEEP_RUNNER_COLOR.hueDriftSeconds + state.hueOffset / 360);
}

export function deepRunnerQuality(width: number, height: number, devicePixelRatio: number, constrained: boolean) {
  const compact = constrained || Math.min(width, height) < 600;
  const pixelBudget = compact ? 1_000_000 : 2_400_000;
  return {
    compact,
    pixelRatio: Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.7, Math.sqrt(pixelBudget / Math.max(1, width * height))),
    streaks: compact ? 1500 : 3200,
    farStars: compact ? 900 : 1800,
    ribbonSegments: compact ? 130 : 220,
    nebulae: compact ? 5 : 9,
    debris: compact ? 24 : 44,
    planetSegments: compact ? 32 : 56,
    noiseSize: compact ? 128 : 256,
  };
}

// Tall viewports get a wider vertical field of view so the route keeps its sideways sweep.
export function deepRunnerFov(aspect: number) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const wide = smoothstep(DEEP_RUNNER.tallAspect, DEEP_RUNNER.wideAspect, safeAspect);
  return lerp(DEEP_RUNNER.tallFov, DEEP_RUNNER.fov, wide);
}

function steer(state: DeepRunnerState) {
  const { bend, verticalBend, yawSeconds, pitchSeconds, bank } = DEEP_RUNNER_STEERING;
  const clock = state.steerTime;
  const yaw = 0.62 * Math.sin(TAU * clock / yawSeconds[0]) + 0.38 * Math.sin(TAU * clock / yawSeconds[1] + 1.3);
  const pitch = 0.7 * Math.sin(TAU * clock / pitchSeconds[0] + 2.1) + 0.3 * Math.sin(TAU * clock / pitchSeconds[1] + 0.4);
  state.bendX = bend * yaw;
  state.bendY = bend * verticalBend * pitch;
  state.roll = -bank * yaw;
}

// The route's curvature is twice its bend, so this distance turns the ship and the far sky swings the other way.
function turnHeading(state: DeepRunnerState, distance: number) {
  const ax = -state.bendY * distance;
  const ay = state.bendX * distance;
  const [bx, by, bz, bw] = state.heading;
  // (ax, ay, 0, 1) * heading: a small turn applied in the camera's frame.
  const x = bx + ax * bw + ay * bz;
  const y = by - ax * bz + ay * bw;
  const z = bz + ax * by - ay * bx;
  const w = bw - ax * bx - ay * by;
  const length = Math.hypot(x, y, z, w) || 1;
  state.heading[0] = x / length;
  state.heading[1] = y / length;
  state.heading[2] = z / length;
  state.heading[3] = w / length;
}

// Tunnel haze around the vanishing point comes and goes with distance instead of being a constant fog.
function routeHaze(travel: number) {
  const [slow, fast] = DEEP_RUNNER_NEBULA.hazePeriods;
  return smoothstep(0.15, 0.8, 0.55 * Math.sin(TAU * travel / slow + 0.8) + 0.45 * Math.sin(TAU * travel / fast + 2.6));
}

function spawnNebulaCluster(state: DeepRunnerState) {
  const { random } = state;
  const nebula = DEEP_RUNNER_NEBULA;
  const free = state.nebulae.filter((cloud) => !cloud.active);
  const wanted = nebula.clusterMin + Math.floor(random() * (nebula.clusterMax - nebula.clusterMin + 1));
  const count = Math.min(free.length, wanted);
  const angle = random() * TAU;
  const hue = random();
  const curtain = random() < nebula.curtainChance ? 1 : 0;
  for (let index = 0; index < count; index++) {
    const cloud = free[index];
    const around = angle + (random() - 0.5) * nebula.clusterArc;
    cloud.active = true;
    cloud.size = lerp(nebula.sizeMin, nebula.sizeMax, random());
    const lateral = cloud.size * lerp(nebula.lateralMin, nebula.lateralMax, random());
    cloud.x = Math.cos(around) * lateral;
    cloud.y = Math.sin(around) * lateral;
    cloud.z = -(nebula.spawnDepth + (index + random()) * nebula.clusterSpacing);
    cloud.curtain = curtain;
    cloud.aspect = curtain ? 2.2 + random() * 1.4 : 0.7 + random() * 0.6;
    // Curtains hang across the radial direction, like a stretch of wall beside the route.
    cloud.rotation = curtain ? around + (random() - 0.5) * 0.5 : random() * TAU;
    cloud.hue = hue + (random() - 0.5) * 0.12;
    cloud.hueSpread = 0.1 + random() * 0.16;
    cloud.seed = random();
    cloud.gain = 0.7 + random() * 0.5;
  }
  // Open space follows once the whole cluster has reached the camera.
  state.nextNebulaAt = state.travel + nebula.spawnDepth + count * nebula.clusterSpacing
    + lerp(nebula.gapMin, nebula.gapMax, random());
}

function spawnFlyby(state: DeepRunnerState, kind: DeepRunnerFlybyKind) {
  const { random, flyby } = state;
  const config = DEEP_RUNNER_FLYBY;
  flyby.kind = kind;
  flyby.serial += 1;
  flyby.x = 0;
  flyby.y = 0;
  flyby.z = -config.spawnDepth;
  flyby.ringed = false;
  flyby.moon = false;
  flyby.count = 1;
  flyby.spacing = 0;
  flyby.tilt = (random() - 0.5) * 0.9;
  flyby.hue = random();
  flyby.seed = random();
  if (kind === "planet") {
    flyby.moon = random() < config.moonChance;
    flyby.ringed = !flyby.moon && random() < config.ringChance;
    const size = random();
    flyby.radius = flyby.moon ? lerp(config.moonRadiusMin, config.moonRadiusMax, size)
      : flyby.ringed ? lerp(config.ringedRadiusMin, config.ringedRadiusMax, size)
        : lerp(config.planetRadiusMin, config.planetRadiusMax, size);
    const reach = flyby.radius * (flyby.ringed ? config.ringOuter : 1);
    const lateral = reach + config.planetClearance * (flyby.moon ? 0.5 : 1) * (1 + random());
    const around = random() * TAU;
    flyby.x = Math.cos(around) * lateral;
    flyby.y = Math.sin(around) * lateral;
    flyby.exit = reach + 20;
  } else if (kind === "gate") {
    flyby.radius = lerp(config.gateRadiusMin, config.gateRadiusMax, random());
    flyby.count = 2 + Math.floor(random() * (config.gateMax - 1));
    flyby.spacing = lerp(config.gateSpacingMin, config.gateSpacingMax, random());
    flyby.exit = (flyby.count - 1) * flyby.spacing + 12;
  } else {
    flyby.radius = config.debrisOuterRadius;
    flyby.exit = config.debrisLength + 12;
  }
}

function advanceJourney(state: DeepRunnerState, distance: number) {
  for (const cloud of state.nebulae) {
    if (!cloud.active) continue;
    cloud.z += distance;
    // Clouds have dissolved completely by this depth.
    if (cloud.z > -cloud.size * 0.5) cloud.active = false;
  }
  if (state.travel >= state.nextNebulaAt) spawnNebulaCluster(state);
  const { flyby } = state;
  if (flyby.kind) {
    flyby.z += distance;
    if (flyby.z > flyby.exit) {
      flyby.kind = null;
      state.nextFlybyAt = state.travel + lerp(DEEP_RUNNER_FLYBY.gapMin, DEEP_RUNNER_FLYBY.gapMax, state.random());
    }
  } else if (state.travel >= state.nextFlybyAt) {
    const { sequence } = DEEP_RUNNER_FLYBY;
    spawnFlyby(state, sequence[state.flybyIndex % sequence.length]);
    state.flybyIndex += 1;
  }
}

export function createDeepRunnerState(nebulaSlots = 9): DeepRunnerState {
  const state: DeepRunnerState = {
    signalId: undefined,
    drive: 0, speed: 0, velocity: 0, targetVelocity: 0,
    streak: 0, streakLength: 0,
    travel: 0, time: 0, flow: 0, spin: 0, steerTime: 0, hueTime: 0,
    hueOffset: mapSmoothedEnergyToHue(0),
    glow: 0, bass: 0, pulse: 0, sparkle: 0,
    chroma: 1, color: 0,
    bendX: 0, bendY: 0, roll: 0, haze: 0,
    heading: [0, 0, 0, 1],
    random: createDeepRunnerRandom(DEEP_RUNNER.seed),
    nebulae: Array.from({ length: Math.max(0, nebulaSlots) }, () => ({
      active: false, x: 0, y: 0, z: 0, size: 1, aspect: 1, rotation: 0, curtain: 0, hue: 0, hueSpread: 0, seed: 0, gain: 0,
    })),
    nextNebulaAt: 0,
    flyby: {
      kind: null, serial: 0, x: 0, y: 0, z: 0, radius: 1, ringed: false, moon: false, tilt: 0, hue: 0, seed: 0,
      count: 1, spacing: 0, exit: 0,
    },
    flybyIndex: 0,
    nextFlybyAt: 0,
  };
  // The still frame shown before playback already has a cloud bank and a distant world in view.
  spawnNebulaCluster(state);
  for (const cloud of state.nebulae) if (cloud.active) cloud.z += DEEP_RUNNER_NEBULA.spawnDepth * 0.5;
  spawnFlyby(state, DEEP_RUNNER_FLYBY.sequence[0]);
  state.flybyIndex = 1;
  state.flyby.z = -DEEP_RUNNER_FLYBY.spawnDepth * 0.45;
  state.haze = routeHaze(0);
  steer(state);
  return state;
}

export function updateDeepRunnerState(
  state: DeepRunnerState,
  deltaSeconds: number,
  controls: DeepRunnerControls,
  snapshot?: DeepRunnerAudio | null,
) {
  const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.05)) : 0;
  const audio = controls.isPlaying && snapshot?.isActive ? snapshot : null;
  const energy = deepRunnerEnergy(audio);
  if (controls.signalId !== undefined && controls.signalId !== state.signalId) {
    // A new signal spins up from rest, as in Signal Runner.
    if (state.signalId !== undefined) {
      state.drive = 0;
      state.speed = 0;
    }
    state.signalId = controls.signalId;
  }
  state.chroma = damp(state.chroma, controls.chromaEnabled === false ? 0 : 1, dt, 4, 4);
  // The color fade is not motion, so it follows real time even when frames are far apart.
  const fadeDt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.25)) : 0;
  const colorTarget = controls.isPlaying ? 1 : 0;
  state.color = damp(state.color, colorTarget, fadeDt, DEEP_RUNNER_COLOR.playAttack, DEEP_RUNNER_COLOR.playRelease);
  if (Math.abs(colorTarget - state.color) < 0.002) state.color = colorTarget;
  if (controls.isPlaying) {
    // Brightness and color may follow the music with MOTION off; pause holds them.
    state.glow = damp(state.glow, energy, dt, 1.8, 0.9);
    state.sparkle = damp(state.sparkle, energy * unit(audio?.highs), dt, 3, 1.5);
    const { hueResponse } = DEEP_RUNNER_COLOR;
    state.hueOffset = damp(state.hueOffset, mapSmoothedEnergyToHue(unit(audio?.smoothedEnergy)), dt, hueResponse, hueResponse);
  }
  if (!controls.isPlaying || !controls.motionEnabled || controls.reducedMotion) {
    // Pause and MOTION off hold the whole journey as a still frame; it resumes exactly where it stopped.
    state.velocity = 0;
    state.targetVelocity = 0;
    return;
  }
  const motion = DEEP_RUNNER_MOTION;
  // These envelopes swell the core and the ribbons, so they are motion and freeze with it.
  state.bass = damp(state.bass, energy * unit(audio?.bass), dt, 2.4, 1.1);
  state.pulse = damp(state.pulse, unit(audio?.kickPulse), dt, 12, 3);
  state.drive = damp(state.drive, energy, dt, motion.driveAttack, motion.driveRelease);
  state.speed += (state.drive - state.speed) * (1 - Math.exp(-dt * motion.speedResponse));
  state.targetVelocity = deepRunnerVelocity(energy);
  state.velocity = deepRunnerVelocity(state.speed);
  const stretch = smoothstep(motion.streakStart, motion.streakFull, state.speed);
  state.streak = stretch * stretch;
  state.streakLength = state.velocity * motion.streakExposure * state.streak;
  const distance = state.velocity * dt;
  state.travel += distance;
  state.time += dt;
  state.flow = (state.flow + dt * DEEP_RUNNER_VORTEX.packetSpeed * (0.5 + 0.5 * state.drive)) % DEEP_RUNNER_VORTEX.period;
  state.spin = (state.spin + dt * (DEEP_RUNNER_VORTEX.spin + DEEP_RUNNER_VORTEX.spinEnergy * state.drive)) % SPIN_PERIOD;
  state.steerTime += dt * lerp(DEEP_RUNNER_STEERING.idleRate, 1, state.speed);
  if (controls.chromaEnabled !== false) state.hueTime = (state.hueTime + dt) % DEEP_RUNNER_COLOR.hueDriftSeconds;
  steer(state);
  turnHeading(state, distance);
  state.haze = routeHaze(state.travel);
  advanceJourney(state, distance);
}
