import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import { createSharedSurgeQualificationState, updateSharedSurgeQualification } from "../../app/sharedSurgeQualification";
import type { ThemeSceneProps } from "../themeTypes";

export const ROUTE = {
  span: 768, behind: 48, period: 15360, eye: 2.1, halfWidth: 8,
  amplitude: [44, 15, 8, 3],
  frequency: [0.0042, 0.011, 0.0065, 0.018],
  phase: [1.2, 1.6, 2.3, 1.1],
  bank: 0.055, bankSample: 32, lookAhead: 34, pitchBias: 0.035, descentRamp: 80,
  boardSpacing: 384, firstBoard: 108,
} as const;

// Atlas rows for one route period; -1 leaves the whole slot (including posts) clear.
export const BOARD_FACES = [
  0, 3, -1, 1, 4, 2, 3, -1,
  0, 4, 1, -1, 3, 2, -1, 4,
  0, 3, -1, 1, 4, 2, 3, 4,
  0, 3, 1, -1, 4, 2, -1, 3,
  0, 4, -1, 1, 3, 2, 4, -1,
] as const;

const portalProfile = { rise: 1, fall: 899, length: 900, height: 0 } as const;

// The same smooth lift profile is sampled by the camera, deck, props and valley floor.
export const SECTIONS = {
  bridge: { rise: 340, fall: 780, length: 1120, height: 45 },
  descent: { rise: 410, fall: 420, length: 1020, height: 72 },
  portals: portalProfile,
  gridPortals: portalProfile,
  spirals: { rise: 1, fall: 639, length: 640, height: 0 },
  saucer: { rise: 1, fall: 479, length: 480, height: 0 },
} as const;
type Section = keyof typeof SECTIONS;
const sections = Object.keys(SECTIONS) as Section[];
const TAU = Math.PI * 2;
const SURGE_SECONDS = 6;
const MAX_SPEED = 62;
const turnScale = ROUTE.amplitude[0] * ROUTE.frequency[0] ** 2 + ROUTE.amplitude[1] * ROUTE.frequency[1] ** 2;
type Audio = Partial<Pick<AudioReactiveSnapshot, "isActive" | "smoothedEnergy" | "energy" | "bass" | "mids" |
  "highs" | "kickPulse" | "kickPulseAcceptedEventSequence">>;
type Controls = Pick<ThemeSceneProps, "isPlaying" | "motionEnabled" | "reducedMotion" | "chromaEnabled" | "sourceBpm">;

function unit(value = 0) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

function smooth(a: number, b: number, x: number) {
  const f = unit((x - a) / (b - a));
  return f * f * (3 - 2 * f);
}

function follow(value: number, target: number, dt: number, attack: number, release = attack) {
  return value + (target - value) * (1 - Math.exp(-dt * (target > value ? attack : release)));
}

function drawSection(bag: Section[], random: () => number, previous?: Section) {
  if (!bag.length) bag.push(...sections);
  let index = Math.floor(random() * bag.length);
  if (bag[index] === previous) index = (index + 1) % bag.length;
  return bag.splice(index, 1)[0];
}

export function createHighwayState(random = Math.random) {
  const bag: Section[] = [];
  return {
    random, bag, section: drawSection(bag, random), start: 920, variant: random(),
    travel: 0, velocity: 0, targetVelocity: 0, drive: 0, speed: 0,
    bass: 0, mids: 0, highs: 0, pulse: 0, flow: 0, spin: 0, drift: 0, day: 0,
    chroma: 1, color: 0,
    elapsedMs: 0, lastSample: -Infinity, lastSurge: -Infinity, surgeCount: 0, wire: 0,
    qualification: createSharedSurgeQualificationState(),
  };
}
export type HighwayState = ReturnType<typeof createHighwayState>;

export function isPortalSection(section: Section) {
  return section === "portals" || section === "gridPortals";
}

export function insideHighwayPortal(state: HighwayState) {
  return isPortalSection(state.section) && state.travel >= state.start && state.travel < state.start + portalProfile.length;
}

export function highwayEquationOpacity(state: HighwayState) {
  if (insideHighwayPortal(state)) {
    const progress = (state.travel - state.start) / portalProfile.length;
    const center = .32 + .36 * state.variant;
    return 1 - smooth(.025, .13, Math.abs(progress - center));
  }
  if (!state.wire || state.surgeCount % 3 !== 2) return 0;
  const age = (state.elapsedMs - state.lastSurge) / 1000;
  return smooth(.85, 2.1, age) * (1 - smooth(3.3, 4.65, age));
}

export function highwayPhase(travel: number, i: number) {
  return (ROUTE.phase[i] + travel * ROUTE.frequency[i]) % TAU;
}

export function highwayLift(state: HighwayState, ahead: number) {
  const { rise, fall, length, height } = SECTIONS[state.section];
  const s = state.travel - state.start + ahead;
  if (state.section === "descent" && s > fall) {
    // Reach maximum grade early, then unwind it slowly so the rest of the road is visible below.
    const t = unit((s - fall) / (length - fall));
    const ramp = ROUTE.descentRamp / (length - fall);
    return height * (t < ramp ? 1 - t * t / ramp : (1 - t) ** 2 / (1 - ramp));
  }
  return height * smooth(0, rise, s) * (1 - smooth(fall, length, s));
}

function pathWave(state: HighwayState, ahead: number, i: number) {
  const wave = ROUTE.amplitude[i] * Math.sin(highwayPhase(state.travel, i) + ROUTE.frequency[i] * ahead);
  if (state.section !== "descent") return wave;
  const t = state.travel - state.start + ahead;
  const weight = smooth(0, 380, t) * (1 - smooth(650, SECTIONS.descent.length, t));
  const bend = i === 0 ? 31 * Math.sin(.011 * (t - 520)) * (state.variant < .5 ? -1 : 1) : 0;
  return wave + (bend - wave) * weight;
}

export function highwayOffset<T extends { x: number; y: number; z: number }>(state: HighwayState, ahead: number, point: T) {
  point.x = 0;
  point.y = highwayLift(state, ahead) - highwayLift(state, 0);
  point.z = -ahead;
  for (let i = 0; i < 4; i++) {
    const wave = pathWave(state, ahead, i) - pathWave(state, 0, i);
    if (i < 2) point.x += wave;
    else point.y += wave;
  }
  return point;
}

export function highwayBank(state: HighwayState) {
  if (state.section === "descent") {
    // Average curvature across the joins where the descent blend's second derivative jumps.
    const r = ROUTE.bankSample;
    let delta = 0;
    for (let i = 0; i < 2; i++) {
      delta += pathWave(state, r, i) + pathWave(state, -r, i) - 2 * pathWave(state, 0, i);
    }
    return ROUTE.bank * Math.max(-1, Math.min(1, delta / (r * r * turnScale)));
  }
  let turn = 0;
  for (let i = 0; i < 2; i++) {
    turn += ROUTE.amplitude[i] * ROUTE.frequency[i] ** 2 * Math.sin(highwayPhase(state.travel, i));
  }
  return -ROUTE.bank * turn / turnScale;
}

// Reserve the approach as well as the section: even at top speed a surge must finish before the reveal.
function updateSurge(state: HighwayState, dt: number, moving: boolean, audio?: Audio | null) {
  if (moving) state.elapsedMs += dt * 1000;
  const available = state.start - state.travel > MAX_SPEED * SURGE_SECONDS + 320
    && state.elapsedMs - state.lastSurge >= 15000;
  const usable = moving && available && !!audio?.isActive && Number.isFinite(audio.smoothedEnergy);
  if (usable ? state.elapsedMs - state.lastSample >= 50 : state.qualification.armed || state.qualification.lowSinceMs !== null) {
    const result = updateSharedSurgeQualification(state.qualification, {
      nowMs: state.elapsedMs, smoothedEnergy: unit(audio?.smoothedEnergy),
      acceptedSequence: audio?.kickPulseAcceptedEventSequence ?? 0, isPlaying: usable, motionEnabled: moving,
    });
    state.qualification = result.state;
    state.lastSample = state.elapsedMs;
    if (result.triggered) {
      state.lastSurge = state.elapsedMs;
      state.surgeCount++;
    }
  }
  const age = (state.elapsedMs - state.lastSurge) / 1000;
  state.wire = smooth(0, 0.85, age) * (1 - smooth(SURGE_SECONDS - 1.35, SURGE_SECONDS, age));
}

export function updateHighway(state: HighwayState, seconds: number, controls: Controls, snapshot?: Audio | null) {
  const dt = Math.min(0.05, unit(seconds));
  const moving = controls.isPlaying && controls.motionEnabled !== false && !controls.reducedMotion;
  const audio = snapshot?.isActive ? snapshot : null;
  const color = controls.isPlaying ? 1 : 0;
  state.color = follow(state.color, color, Math.min(0.25, unit(seconds)), 3.2, 4.5);
  if (Math.abs(color - state.color) < 0.002) state.color = color;
  state.chroma = follow(state.chroma, controls.chromaEnabled === false ? 0 : 1, dt, 4);
  updateSurge(state, dt, moving, audio);
  if (!moving) {
    state.velocity = state.targetVelocity = 0;
    return;
  }

  const sustained = unit(audio?.smoothedEnergy);
  const energy = unit((0.8 * sustained + 0.2 * unit(audio?.energy ?? sustained) - 0.04) / 0.68);
  state.bass = follow(state.bass, energy * unit(audio?.bass), dt, 3, 1.4);
  state.mids = follow(state.mids, energy * unit(audio?.mids), dt, 2.4, 1);
  state.highs = follow(state.highs, energy * unit(audio?.highs), dt, 3, 1.5);
  state.pulse = follow(state.pulse, unit(audio?.kickPulse), dt, 12, 3);
  state.drive = follow(state.drive, energy, dt, 3, 1.1);
  state.speed = follow(state.speed, state.drive, dt, 2.4);
  const progress = state.travel - state.start;
  const downhill = state.section === "descent" ? smooth(420, 610, progress) * (1 - smooth(820, 1020, progress)) : 0;
  const boost = 4 * state.bass + 9 * downhill + 6 * state.wire;
  state.targetVelocity = Math.min(MAX_SPEED, 12 + 38 * energy ** 1.35 + boost);
  state.velocity = Math.min(MAX_SPEED, 12 + 38 * state.speed ** 1.35 + boost);
  state.travel += dt * state.velocity;
  if (state.travel > state.start + SECTIONS[state.section].length + 120) {
    state.section = drawSection(state.bag, state.random, state.section);
    state.start = state.travel + 1100 + 700 * state.random();
    state.variant = state.random();
  }
  const bpm = controls.sourceBpm && controls.sourceBpm >= 70 && controls.sourceBpm <= 200 ? controls.sourceBpm : 144;
  // Clocks are in turns; shader frequencies are multiples of 1/16 to keep the wraps seamless.
  const inside = insideHighwayPortal(state);
  state.flow = (state.flow + dt * bpm / 240) % 16;
  state.spin = (state.spin + dt * (0.052 + 0.1 * state.mids + 0.04 * state.highs + 0.07 * state.wire + (inside ? 0.06 : 0))) % 16;
  state.drift = (state.drift + dt * (0.013 + 0.006 * state.drive)) % 16;
  state.day = (state.day + dt * (0.008 + 0.004 * state.drive)) % 1;
}
