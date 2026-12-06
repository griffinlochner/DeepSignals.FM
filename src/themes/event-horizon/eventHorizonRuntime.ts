import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import {
  HORIZON, HORIZON_CAMERA, HORIZON_CAPTURE, HORIZON_COLOR, HORIZON_FLOW, HORIZON_KICK, HORIZON_LIGHTNING, HORIZON_MOON,
  HORIZON_MOTION, HORIZON_NEBULA, HORIZON_PLANETS, HORIZON_SURGE,
} from "./eventHorizonConfig";
import { createHorizonSurge, updateHorizonSurge } from "./eventHorizonSurge";

export type HorizonAudio = Partial<Pick<AudioReactiveSnapshot,
  "isActive" | "energy" | "smoothedEnergy" | "bass" | "mids" | "highs" | "kickPulse" | "kickPulseAcceptedEventSequence">>;
export type HorizonControls = {
  isPlaying: boolean;
  motionEnabled: boolean;
  reducedMotion: boolean;
  chromaEnabled?: boolean;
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

export function createHorizonRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Mostly sustained energy with a little raw energy for life. Kicks and transients never reach the orbit.
export function horizonEnergy(snapshot?: HorizonAudio | null) {
  if (!snapshot?.isActive) return 0;
  const { energyFloor, energyCeiling, rawEnergyMix } = HORIZON_MOTION;
  const smoothed = unit(snapshot.smoothedEnergy);
  const raw = Number.isFinite(snapshot.energy) ? unit(snapshot.energy) : smoothed;
  return unit((lerp(smoothed, raw, rawEnergyMix) - energyFloor) / (energyCeiling - energyFloor));
}

export function horizonVelocity(speed: number) {
  const { cruiseSpeed, maxSpeed, speedCurve } = HORIZON_CAMERA;
  return cruiseSpeed + (maxSpeed - cruiseSpeed) * Math.pow(unit(speed), speedCurve);
}

export function horizonQuality(width: number, height: number, devicePixelRatio: number, constrained: boolean) {
  const compact = constrained || Math.min(width, height) < 600;
  const pixelBudget = compact ? 900_000 : 2_100_000;
  return {
    compact,
    pixelRatio: Math.min(devicePixelRatio || 1, compact ? 1.25 : 1.6, Math.sqrt(pixelBudget / Math.max(1, width * height))),
    // Compact devices drop the far cloud shell, the finest cloud detail, the third image of the disk,
    // the back strands of the jets and the wider bloom blur.
    detail: !compact,
    dust: compact ? 500 : 1300,
    belt: compact ? 420 : 950,
    streams: compact ? 260 : 620,
    debris: compact ? 800 : 1800,
    bloomPasses: compact ? 1 : 2,
  };
}

// Field of view (degrees) and frame roll for a viewport shape. Tall viewports get a wider view and turn
// the disk toward their long axis.
export function horizonFraming(aspect: number) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const wide = smoothstep(HORIZON.tallAspect, HORIZON.wideAspect, safeAspect);
  return { fov: lerp(HORIZON.tallFov, HORIZON.fov, wide), roll: lerp(HORIZON.tallRoll, 0, wide) };
}

// Total bending (radians) of light that passes the hole at an impact parameter and escapes: 2 / b far
// away, growing without bound at the edge of the shadow. The lens shader uses the same closed form.
export function horizonDeflection(impact: number) {
  const x = Math.min(0.9999, HORIZON.shadow / Math.max(impact, 1e-6));
  return -Math.log(1 - x) - 0.2302 * x - 0.17 * x * x;
}

// Center height and half thickness of the near cloud belt at an azimuth. The lens shader uses the same profile.
export function horizonCloudBelt(azimuth: number) {
  const { center, centerPhase, half, halfPhase } = HORIZON_NEBULA;
  return {
    center: center[0] + center[1] * Math.sin(azimuth + centerPhase[0]) + center[2] * Math.sin(2 * azimuth + centerPhase[1]),
    half: half[0] + half[1] * Math.sin(3 * azimuth + halfPhase[0]) + half[2] * Math.sin(5 * azimuth + halfPhase[1]),
  };
}

// Brightness of a discharge at an age: soft rise, decay, one softer return stroke, exactly zero at both ends.
export function horizonFlashEnvelope(ageSeconds: number) {
  const flash = HORIZON_LIGHTNING;
  if (!(ageSeconds > 0) || ageSeconds >= flash.flashSeconds) return 0;
  const restrike = flash.restrike * Math.exp(-(((ageSeconds - flash.restrikeAt) / flash.restrikeWidth) ** 2));
  return smoothstep(0, flash.riseSeconds, ageSeconds)
    * Math.min(1, 1.3 * Math.exp(-ageSeconds / flash.decaySeconds) + restrike)
    * (1 - smoothstep(flash.flashSeconds * 0.55, flash.flashSeconds, ageSeconds));
}

function createHorizonStrike() {
  return {
    // Counts reuses of the slot, so the renderer knows when to rebuild its bolt. 0: never used.
    serial: 0,
    seed: 0,
    // 0: bolt running through the clouds. 1: bolt leaving the clouds into open space. 2: flash inside the cloud.
    kind: 2,
    // Place on the near cloud shell: azimuth and height.
    azimuth: 0,
    height: 0,
    // Radius of the glow inside the cloud (world units on the shell).
    radius: 16,
    color: 0,
    strength: 0,
    active: false,
    age: 0,
    envelope: 0,
    reveal: 0,
  };
}

export type HorizonStrike = ReturnType<typeof createHorizonStrike>;

export function createHorizonLightning() {
  return {
    random: createHorizonRandom(HORIZON.seed ^ 0x1f9b),
    charge: 0,
    threshold: 1,
    count: 0,
    strikes: Array.from({ length: HORIZON_LIGHTNING.slots }, createHorizonStrike),
  };
}

export type HorizonLightning = ReturnType<typeof createHorizonLightning>;

function launchHorizonStrike(lightning: HorizonLightning, farSide: number, intensity: number, violence: number) {
  const { random, strikes } = lightning;
  let slot = strikes[0];
  for (const strike of strikes) {
    if (!strike.active) { slot = strike; break; }
    if (strike.age > slot.age) slot = strike;
  }
  // A few tries at an azimuth where the belt is thick enough to hold a discharge.
  let azimuth = farSide;
  let belt = horizonCloudBelt(azimuth);
  for (let attempt = 0; attempt < 6; attempt++) {
    azimuth = farSide + (random() * 2 - 1) * HORIZON_LIGHTNING.spread;
    belt = horizonCloudBelt(azimuth);
    if (belt.half > 14) break;
  }
  const boltChance = 0.45 + 0.25 * intensity + 0.3 * violence;
  slot.kind = random() > boltChance ? 2 : random() < 0.45 ? 1 : 0;
  slot.azimuth = azimuth;
  slot.height = belt.center + (random() * 2 - 1) * 0.6 * Math.max(6, belt.half);
  slot.radius = 13 + 12 * random() + (slot.kind === 2 ? 8 : 0) + 8 * violence;
  slot.strength = Math.min(1.6, 0.5 + 0.4 * random() + 0.2 * intensity + 0.6 * violence);
  let pick = random();
  slot.color = 0;
  while (slot.color < HORIZON_LIGHTNING.weights.length - 1 && pick >= HORIZON_LIGHTNING.weights[slot.color]) {
    pick -= HORIZON_LIGHTNING.weights[slot.color];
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

// rate: discharges per second. Only called while moving, so pause and MOTION off hold every flash.
export function updateHorizonLightning(
  lightning: HorizonLightning, dt: number, rate: number, farSide: number, intensity: number, violence: number,
) {
  for (const strike of lightning.strikes) {
    if (!strike.active) continue;
    strike.age += dt;
    if (strike.age >= HORIZON_LIGHTNING.flashSeconds) {
      strike.active = false;
      strike.envelope = 0;
      continue;
    }
    strike.envelope = horizonFlashEnvelope(strike.age);
    strike.reveal = Math.min(1, strike.age / HORIZON_LIGHTNING.revealSeconds);
  }
  lightning.charge += Math.max(0, rate) * dt;
  if (lightning.charge >= lightning.threshold) {
    lightning.charge = 0;
    lightning.threshold = HORIZON_LIGHTNING.thresholdMin + HORIZON_LIGHTNING.thresholdRange * lightning.random();
    launchHorizonStrike(lightning, farSide, intensity, violence);
  }
}

// Waves that accepted kicks send out through the disk.
export function createHorizonKicks() {
  return {
    random: createHorizonRandom(HORIZON.seed ^ 0x4b1c),
    lastSequence: -1,
    sinceLaunch: Infinity,
    count: 0,
    pulses: Array.from({ length: HORIZON_KICK.slots }, () => ({ active: false, age: 0, azimuth: 0, strength: 0, radius: 0, gain: 0 })),
  };
}

export type HorizonKicks = ReturnType<typeof createHorizonKicks>;

function updateHorizonKicks(kicks: HorizonKicks, dt: number, snapshot: HorizonAudio | null, strength: number) {
  const { seconds, minGap, travel } = HORIZON_KICK;
  kicks.sinceLaunch += dt;
  for (const pulse of kicks.pulses) {
    if (!pulse.active) continue;
    pulse.age += dt;
    if (pulse.age >= seconds) {
      pulse.active = false;
      pulse.gain = 0;
      continue;
    }
    const life = pulse.age / seconds;
    pulse.radius = travel * (1 - (1 - life) * (1 - life));
    pulse.gain = pulse.strength * smoothstep(0, 0.08, life) * (1 - life) * (1 - life);
  }
  const sequence = snapshot?.kickPulseAcceptedEventSequence;
  if (typeof sequence !== "number" || !Number.isFinite(sequence)) return;
  const fresh = kicks.lastSequence >= 0 && sequence !== kicks.lastSequence && kicks.sinceLaunch >= minGap;
  kicks.lastSequence = sequence;
  if (!fresh) return;
  let slot = kicks.pulses[0];
  for (const pulse of kicks.pulses) {
    if (!pulse.active) { slot = pulse; break; }
    if (pulse.age > slot.age) slot = pulse;
  }
  slot.active = true;
  slot.age = 0;
  slot.azimuth = kicks.random() * TAU;
  slot.strength = 0.45 + 0.55 * strength;
  slot.radius = 0;
  slot.gain = 0;
  kicks.sinceLaunch = 0;
  kicks.count++;
}

export function createHorizonCapturePhases() {
  return {
    // Seconds along the path of the head of the object, its distance from the hole and its position.
    path: 0, radius: HORIZON_CAPTURE.startRadius, x: 0, y: 0, z: 0,
    // Fade in far away, glow of the heating surface, how far it has come apart, and the final fade.
    appear: 0, heat: 0, dissolve: 0, gain: 0,
  };
}

export type HorizonCapturePhases = ReturnType<typeof createHorizonCapturePhases>;
export type HorizonCaptureOrbit = { kind: number; azimuth: number; node: number; incline: number };

// A logarithmic spiral whose angular speed follows Kepler's law, so it whips around as it nears the
// hole. `seconds` runs from 0 to the fall time of the kind. The debris shader walks the same path.
export function horizonCapturePath<T extends { x: number; y: number; z: number; radius: number }>(
  seconds: number, orbit: HorizonCaptureOrbit, target: T,
) {
  const capture = HORIZON_CAPTURE;
  const fall = capture.seconds[orbit.kind];
  const endQ = Math.pow(capture.endRadius / capture.startRadius, 1.5);
  const q = 1 - Math.max(0, Math.min(fall, seconds)) / fall * (1 - endQ);
  const radius = capture.startRadius * Math.pow(q, 2 / 3);
  const angle = orbit.azimuth + capture.turns * TAU * Math.log(q) / Math.log(endQ);
  const incline = orbit.incline * smoothstep(capture.dissolve[1], capture.startRadius * 0.7, radius);
  target.x = radius * Math.cos(angle);
  target.y = radius * Math.sin(incline) * Math.sin(angle - orbit.node);
  target.z = radius * Math.sin(angle);
  target.radius = radius;
  return target;
}

// Every layer of a capture is a pure function of its age, so holding the age holds the whole event.
export function horizonCapturePhases(ageSeconds: number, orbit: HorizonCaptureOrbit, phases = createHorizonCapturePhases()) {
  const capture = HORIZON_CAPTURE;
  const fall = capture.seconds[orbit.kind];
  const end = fall + capture.tail;
  const active = ageSeconds > 0 && ageSeconds < end;
  phases.path = active ? Math.min(ageSeconds, fall) : 0;
  horizonCapturePath(phases.path, orbit, phases);
  phases.appear = active ? smoothstep(0, 6, ageSeconds) : 0;
  phases.heat = active ? smoothstep(capture.heat[0], capture.heat[1], phases.radius) : 0;
  phases.dissolve = active ? smoothstep(capture.dissolve[0], capture.dissolve[1], phases.radius) : 0;
  phases.gain = active ? phases.appear * (1 - smoothstep(fall + 1, end, ageSeconds)) : 0;
  return phases;
}

export function createHorizonCapture() {
  return {
    random: createHorizonRandom(HORIZON.seed ^ 0x7c3d),
    // Seconds of motion until the next capture begins.
    wait: HORIZON_CAPTURE.firstDelay as number,
    count: 0,
    active: false,
    age: 0,
    orbit: { kind: 0, azimuth: 0, node: 0, incline: HORIZON_CAPTURE.incline as number },
    phases: createHorizonCapturePhases(),
  };
}

export type HorizonCapture = ReturnType<typeof createHorizonCapture>;

function updateHorizonCapture(capture: HorizonCapture, dt: number) {
  if (!capture.active) {
    capture.wait -= dt;
    if (capture.wait > 0) return;
    // Planet, asteroid cluster, gas cloud, in turn; each on its own seeded orbit.
    capture.orbit.kind = capture.count % 3;
    capture.orbit.azimuth = capture.random() * TAU;
    capture.orbit.node = capture.random() * TAU;
    capture.orbit.incline = HORIZON_CAPTURE.incline * (0.5 + 0.5 * capture.random()) * (capture.random() < 0.5 ? -1 : 1);
    capture.active = true;
    capture.age = 0;
    capture.count++;
  }
  capture.age += dt;
  if (capture.age >= HORIZON_CAPTURE.seconds[capture.orbit.kind] + HORIZON_CAPTURE.tail) {
    capture.active = false;
    capture.age = 0;
    capture.wait = HORIZON_CAPTURE.gap + HORIZON_CAPTURE.gapRange * capture.random();
  }
  horizonCapturePhases(capture.age, capture.orbit, capture.phases);
}

// Position of an ambient planet (or, at index 3, the moon) for a value of the wrapped orbit clock.
export function horizonPlanetPosition<T extends { x: number; y: number; z: number }>(index: number, orbits: number, target: T) {
  const moon = index >= HORIZON_PLANETS.length;
  const planet = HORIZON_PLANETS[moon ? HORIZON_MOON.parent : index];
  const angle = planet.phase + TAU * orbits * planet.turns;
  target.x = planet.orbit * Math.cos(angle);
  target.y = planet.orbit * Math.sin(planet.incline) * Math.sin(angle - planet.node);
  target.z = planet.orbit * Math.sin(angle);
  if (moon) {
    const turn = TAU * orbits * HORIZON_MOON.turns;
    target.x += HORIZON_MOON.orbit * Math.cos(turn);
    target.y += HORIZON_MOON.orbit * 0.3 * Math.sin(turn);
    target.z += HORIZON_MOON.orbit * Math.sin(turn);
  }
  return target;
}

export function createHorizonState() {
  return {
    // orbit: wrapped azimuth of the camera around the hole. travel: the same angle unwrapped.
    // drive: smoothed music energy. speed: normalized follower of drive. velocity: radians per second.
    orbit: 0.7, travel: 0, drive: 0, speed: 0, velocity: 0, targetVelocity: 0,
    // Wrapped phases of the slow camera motions (see HORIZON_CAMERA.rates).
    camera: [...HORIZON_CAMERA.start] as number[],
    // Wrapped decorative clocks; all of them hold while the scene is frozen.
    swirl: 3.3, drift: 0, jet: 0, twinkle: 0, orbits: 0.137, hue: 0,
    // activity is the slow follower of sustained energy that sets how awake the surroundings are.
    glow: 0, bass: 0, mids: 0, pulse: 0, sparkle: 0, activity: 0,
    // chroma: 0 restrained, 1 full. color: 0 grayscale (stopped), 1 colorized (playing).
    chroma: 1, color: 0,
    surge: createHorizonSurge(),
    lightning: createHorizonLightning(),
    kicks: createHorizonKicks(),
    capture: createHorizonCapture(),
  };
}

export type HorizonState = ReturnType<typeof createHorizonState>;

// Where the camera is and where it aims. It circles the hole, rising and sinking over the disk and
// drifting nearer and farther, and always looks at a point close to the hole.
export function horizonCameraPose(state: Pick<HorizonState, "orbit" | "camera">, pose = {
  x: 0, y: 0, z: 0, aimX: 0, aimY: 0, aimZ: 0, roll: 0, distance: 0, elevation: 0,
}) {
  const camera = HORIZON_CAMERA;
  const phase = state.camera;
  const elevation = camera.elevation + camera.elevationSwing[0] * Math.sin(phase[0]) + camera.elevationSwing[1] * Math.sin(phase[1]);
  const distance = camera.distance + camera.distanceSwing[0] * Math.sin(phase[2]) + camera.distanceSwing[1] * Math.sin(phase[3])
    - camera.approach * Math.pow(0.5 + 0.5 * Math.sin(phase[4]), 6);
  const cosine = Math.cos(elevation);
  pose.x = distance * cosine * Math.cos(state.orbit);
  pose.y = distance * Math.sin(elevation);
  pose.z = distance * cosine * Math.sin(state.orbit);
  // The aim wanders sideways along the orbit and a little up and down.
  const side = camera.pan[0] * Math.sin(phase[5]);
  pose.aimX = -side * Math.sin(state.orbit);
  pose.aimY = camera.pan[1] * Math.sin(phase[6]);
  pose.aimZ = side * Math.cos(state.orbit);
  pose.roll = camera.roll * Math.sin(phase[7]);
  pose.distance = distance;
  pose.elevation = elevation;
  return pose;
}

// Palette position of the disk. CHROMA off holds it at the authored start.
export function horizonHue(state: HorizonState) {
  return HORIZON_COLOR.hueStart + state.chroma * (state.hue + HORIZON_COLOR.hueEnergyShift * state.glow);
}

export function updateHorizonState(
  state: HorizonState,
  deltaSeconds: number,
  controls: HorizonControls,
  snapshot?: HorizonAudio | null,
) {
  const dt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.05)) : 0;
  const audio = controls.isPlaying && snapshot?.isActive ? snapshot : null;
  const energy = horizonEnergy(audio);
  state.chroma = damp(state.chroma, controls.chromaEnabled === false ? 0 : 1, dt, 4, 4);
  // The color fade is not motion, so it follows real time even when frames are far apart.
  const fadeDt = Number.isFinite(deltaSeconds) ? Math.max(0, Math.min(deltaSeconds, 0.25)) : 0;
  const colorTarget = controls.isPlaying ? 1 : 0;
  state.color = damp(state.color, colorTarget, fadeDt, HORIZON_COLOR.playAttack, HORIZON_COLOR.playRelease);
  if (Math.abs(colorTarget - state.color) < 0.002) state.color = colorTarget;
  // Brightness and palette may follow the music with MOTION off; pause holds them.
  if (controls.isPlaying) state.glow = damp(state.glow, energy, dt, 2.2, 1);
  const moving = controls.isPlaying && controls.motionEnabled && !controls.reducedMotion;
  const surgeStarted = updateHorizonSurge(state.surge, dt, moving, audio);
  if (!moving) {
    // Pause and MOTION off hold the whole scene as a still frame; it resumes exactly where it stopped.
    state.velocity = 0;
    state.targetVelocity = 0;
    return;
  }
  const motion = HORIZON_MOTION;
  const flow = HORIZON_FLOW;
  const surge = state.surge.phases;
  // These envelopes move light and matter, so they are motion and freeze with it.
  state.bass = damp(state.bass, energy * unit(audio?.bass), dt, 2.6, 1.2);
  state.mids = damp(state.mids, energy * unit(audio?.mids), dt, 2.4, 1.2);
  state.sparkle = damp(state.sparkle, energy * unit(audio?.highs), dt, 3, 1.5);
  state.pulse = damp(state.pulse, unit(audio?.kickPulse), dt, 14, 3.5);
  state.activity = damp(state.activity, energy, dt, 0.5, 0.22);
  state.drive = damp(state.drive, energy, dt, motion.driveAttack, motion.driveRelease);
  state.speed += (state.drive - state.speed) * (1 - Math.exp(-dt * motion.speedResponse));
  // The SURGE boost is already a smooth function of event age, so it never jolts the orbit.
  const boost = HORIZON_SURGE.speedBoost * surge.boost;
  state.targetVelocity = horizonVelocity(energy) + boost;
  state.velocity = horizonVelocity(state.speed) + boost;
  const turned = state.velocity * dt;
  state.travel += turned;
  state.orbit = (state.orbit + turned) % TAU;
  for (let index = 0; index < state.camera.length; index++) {
    state.camera[index] = (state.camera[index] + turned * HORIZON_CAMERA.rates[index]) % TAU;
  }
  state.swirl = (state.swirl + dt * (flow.swirl + flow.swirlDrive * state.drive + flow.swirlBass * state.bass
    + flow.swirlSurge * surge.flare)) % flow.wrap;
  state.drift = (state.drift + dt * (flow.drift + flow.driftMids * state.mids + flow.driftSurge * surge.storm)) % flow.wrap;
  state.jet = (state.jet + dt * (flow.jet + flow.jetActivity * state.activity + flow.jetSurge * surge.jets)) % flow.wrap;
  state.twinkle = (state.twinkle + dt * flow.twinkle) % flow.wrap;
  state.orbits = (state.orbits + dt * (1 + flow.orbitDrive * state.drive) / flow.orbitSeconds) % 1;
  if (controls.chromaEnabled !== false) {
    const rate = 1 + HORIZON_COLOR.hueMidsRate * state.mids + HORIZON_SURGE.hueRate * surge.renewal;
    state.hue = (state.hue + dt * rate / HORIZON_COLOR.hueDriftSeconds) % 1;
  }
  updateHorizonKicks(state.kicks, dt, audio, energy);
  updateHorizonCapture(state.capture, dt * (0.85 + 0.4 * state.activity));
  const lightning = HORIZON_LIGHTNING;
  // The clouds answer close to the release of a SURGE instead of whenever the next discharge was due.
  if (surgeStarted) state.lightning.charge = Math.max(state.lightning.charge, state.lightning.threshold - 0.9);
  updateHorizonLightning(
    state.lightning, dt,
    lightning.quietRate + lightning.activityRate * state.activity + lightning.sparkleRate * state.sparkle + lightning.surgeRate * surge.storm,
    state.orbit + Math.PI, state.activity, surge.storm);
}
