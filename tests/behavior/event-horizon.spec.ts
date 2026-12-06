import { test, expect } from "../support/test";
import { ENVIRONMENT_GROUPS, getShufflePool } from "../../src/app/environmentSelection";
import {
  HORIZON, HORIZON_CAMERA, HORIZON_CAPTURE, HORIZON_DISK, HORIZON_SURGE,
} from "../../src/themes/event-horizon/eventHorizonConfig";
import {
  createHorizonState, horizonCameraPose, horizonCapturePath, horizonCapturePhases, horizonDeflection, horizonFlashEnvelope,
  horizonFraming, updateHorizonState, type HorizonAudio, type HorizonState,
} from "../../src/themes/event-horizon/eventHorizonRuntime";
import { horizonSurgePhases } from "../../src/themes/event-horizon/eventHorizonSurge";

const playing = { isPlaying: true, motionEnabled: true, reducedMotion: false };
const paused = { ...playing, isPlaying: false };
const loud = { isActive: true, smoothedEnergy: 1 };
const quiet = { isActive: true, smoothedEnergy: 0 };
const { cruiseSpeed, maxSpeed } = HORIZON_CAMERA;

function advance(state: HorizonState, seconds: number, snapshot: HorizonAudio = loud, controls = playing, fps = 60) {
  for (let frame = 0; frame < Math.round(seconds * fps); frame++) updateHorizonState(state, 1 / fps, controls, snapshot);
}

// Every clock and envelope that moves or flashes something on screen.
function scene(state: HorizonState) {
  return [state.orbit, state.travel, ...state.camera, state.swirl, state.drift, state.jet, state.twinkle, state.orbits, state.hue,
    state.drive, state.speed, state.bass, state.mids, state.pulse, state.sparkle, state.activity, state.surge.ageSeconds,
    ...state.surge.phases.fronts, state.capture.wait, state.capture.age, state.lightning.charge, state.lightning.count,
    ...state.lightning.strikes.flatMap((strike) => [strike.age, strike.envelope]),
    ...state.kicks.pulses.flatMap((pulse) => [pulse.age, pulse.gain])];
}

test("Event Horizon follows Spiral Galaxy in the 3D experiences and their shuffle pools", () => {
  const experiences = ENVIRONMENT_GROUPS.find((group) => group.groupName === "3D EXPERIENCES")!.environmentIds;
  expect(experiences.indexOf("event-horizon")).toBe(experiences.indexOf("spiral-galaxy") + 1);
  expect(ENVIRONMENT_GROUPS.flatMap((group) => group.environmentIds).filter((id) => id === "event-horizon")).toHaveLength(1);
  expect(getShufflePool("shuffle-3d")).toContain("event-horizon");
  expect(getShufflePool("shuffle-all")).toContain("event-horizon");
  expect(getShufflePool("shuffle-depth")).not.toContain("event-horizon");
});

test("Event Horizon keeps the whole shadow in view from above the disk on every orbit and viewport shape", () => {
  const state = createHorizonState();
  let nearest = Infinity;
  let farthest = 0;
  let largestStep = 0;
  let before = horizonCameraPose(state).distance;
  for (let frame = 0; frame < 60 * 1800; frame++) {
    updateHorizonState(state, 1 / 60, playing, frame % 1200 < 600 ? loud : quiet);
    if (frame % 20) continue;
    const pose = horizonCameraPose(state);
    largestStep = Math.max(largestStep, Math.abs(pose.distance - before));
    before = pose.distance;
    nearest = Math.min(nearest, pose.distance);
    farthest = Math.max(farthest, pose.distance);
    // Always above the plane of the disk, never over the pole, and far outside the disk's bright body.
    expect(pose.elevation).toBeGreaterThan(0.08);
    expect(pose.elevation).toBeLessThan(0.65);
    expect(pose.distance).toBeGreaterThan(HORIZON_DISK.bright + 1);
    expect(Math.abs(pose.roll)).toBeLessThanOrEqual(HORIZON_CAMERA.roll);
    // The aim stays close enough to the hole that the shadow cannot leave even the narrowest frame.
    const offAxis = Math.atan(Math.hypot(pose.aimX, pose.aimY, pose.aimZ) / pose.distance) + Math.asin(HORIZON.shadow / pose.distance);
    for (const aspect of [21 / 9, 16 / 9, 1, 390 / 844]) {
      const halfHeight = Math.tan(horizonFraming(aspect).fov * Math.PI / 360);
      expect(offAxis, `aspect ${aspect}`).toBeLessThan(Math.atan(halfHeight * Math.min(1, aspect)) * 0.9);
    }
  }
  // It drifts nearer and farther, with close passes that make the hole loom, and never lurches.
  expect(nearest).toBeLessThan(14);
  expect(farthest).toBeGreaterThan(20);
  expect(largestStep).toBeLessThan(0.25);
});

test("Event Horizon bends light more the closer it passes, without bound at the edge of the shadow", () => {
  expect(horizonDeflection(200)).toBeCloseTo(2 / 200, 3);
  let last = 0;
  for (let impact = 60; impact > HORIZON.shadow; impact *= 0.97) {
    const bend = horizonDeflection(impact);
    expect(bend).toBeGreaterThan(last);
    last = bend;
  }
  expect(horizonDeflection(HORIZON.shadow * 1.001)).toBeGreaterThan(Math.PI);
  expect(Number.isFinite(horizonDeflection(HORIZON.shadow))).toBe(true);
});

test("Event Horizon eases its orbit between cruise and top speed, and kicks only send waves through the disk", () => {
  const state = createHorizonState();
  advance(state, 12, quiet);
  expect(state.velocity).toBeCloseTo(cruiseSpeed, 4);
  let largestStep = 0;
  for (const snapshot of [{ ...loud, kickPulse: 1 }, quiet]) {
    for (let frame = 0; frame < 900; frame++) {
      const before = state.velocity;
      updateHorizonState(state, 1 / 60, playing, snapshot);
      largestStep = Math.max(largestStep, Math.abs(state.velocity - before));
    }
    expect(state.velocity).toBeLessThanOrEqual(maxSpeed + HORIZON_SURGE.speedBoost);
  }
  expect(state.velocity).toBeCloseTo(cruiseSpeed, 3);
  expect(largestStep).toBeLessThan((maxSpeed - cruiseSpeed) * 0.03);

  const steady = createHorizonState();
  const kicked = createHorizonState();
  for (let frame = 0; frame < 600; frame++) {
    updateHorizonState(steady, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulseAcceptedEventSequence: 3 });
    updateHorizonState(kicked, 1 / 60, playing, {
      isActive: true, smoothedEnergy: 0.4, kickPulse: frame % 26 < 3 ? 1 : 0, kickPulseAcceptedEventSequence: 3 + Math.floor(frame / 26),
    });
  }
  expect(kicked.travel).toBe(steady.travel);
  expect(kicked.swirl).toBe(steady.swirl);
  expect(steady.kicks.count).toBe(0);
  expect(kicked.kicks.count).toBeGreaterThan(15);
  expect(kicked.kicks.pulses.some((pulse) => pulse.active && pulse.gain > 0)).toBe(true);

  const invalid = createHorizonState();
  updateHorizonState(invalid, Number.NaN, playing, { isActive: true, smoothedEnergy: Number.NaN });
  updateHorizonState(invalid, 30, playing, { isActive: true, smoothedEnergy: Number.POSITIVE_INFINITY, energy: Number.NaN });
  updateHorizonState(invalid, 1 / 60, playing, null);
  expect(scene(invalid).every(Number.isFinite)).toBe(true);
});

test("Event Horizon holds a still frame on pause and MOTION off, in grayscale only while stopped", () => {
  const state = createHorizonState();
  expect(state.color).toBe(0);
  advance(state, 8, { ...loud, bass: 0.8, mids: 0.5, highs: 0.6, kickPulse: 0.6 });
  expect(state.color).toBe(1);
  // Stop in the middle of a discharge, so the freeze has something to hold.
  while (!state.lightning.strikes.some((strike) => strike.active && strike.envelope > 0.2)) advance(state, 1 / 60);
  const moving = state.velocity;
  const held = scene(state);
  for (const frozen of [{ ...playing, motionEnabled: false }, { ...playing, reducedMotion: true }]) {
    advance(state, 3, { ...quiet, bass: 0.1, kickPulse: 1, kickPulseAcceptedEventSequence: 9 }, frozen);
    expect(state.velocity).toBe(0);
    expect(scene(state)).toEqual(held);
    // MOTION off is not stopped playback: the scene keeps its color and its glow still follows the music.
    expect(state.color).toBe(1);
    expect(state.glow).toBeLessThan(0.2);
  }
  const glow = state.glow;
  advance(state, 3, loud, paused);
  expect(scene(state)).toEqual(held);
  expect(state.glow).toBe(glow);
  expect(state.color).toBe(0);
  updateHorizonState(state, 1 / 60, playing, loud);
  expect(state.velocity).toBeCloseTo(moving, 2);
  expect(state.travel).toBeGreaterThan(held[1]);
});

test("Event Horizon discharges follow sustained energy and never strobe", () => {
  const calm = createHorizonState();
  const fierce = createHorizonState();
  advance(calm, 60, quiet);
  advance(fierce, 60, { ...loud, highs: 0.5 });
  expect(fierce.surge.count).toBe(0);
  expect(calm.lightning.count).toBeGreaterThan(0);
  expect(fierce.lightning.count).toBeGreaterThan(calm.lightning.count * 3);
  expect([horizonFlashEnvelope(0), horizonFlashEnvelope(1 / 120), horizonFlashEnvelope(10)].every((level) => level < 0.1)).toBe(true);
  expect(horizonFlashEnvelope(0.11)).toBeGreaterThan(0.6);
});

test("Event Horizon captures are occasional, fall inward only and never overlap", () => {
  // The path only ever falls, speeds up as it nears the hole and ends outside the shadow's photon sphere.
  const point = { x: 0, y: 0, z: 0, radius: 0 };
  for (const kind of [0, 1, 2]) {
    const orbit = { kind, azimuth: 1, node: 2, incline: HORIZON_CAPTURE.incline };
    let radius = Infinity;
    let angle = -Infinity;
    for (let seconds = 0; seconds <= HORIZON_CAPTURE.seconds[kind]; seconds += 0.25) {
      horizonCapturePath(seconds, orbit, point);
      expect(Math.hypot(point.x, point.y, point.z)).toBeLessThan(point.radius * 1.05);
      expect(point.radius).toBeLessThan(radius);
      radius = point.radius;
      const turned = Math.atan2(point.z, point.x);
      if (seconds > 0 && turned < angle - Math.PI) angle -= 2 * Math.PI;
      expect(turned).toBeGreaterThan(angle);
      angle = turned;
    }
    expect(radius).toBeCloseTo(HORIZON_CAPTURE.endRadius, 3);
    expect(radius).toBeGreaterThan(HORIZON.photonSphere);
    for (const age of [0, HORIZON_CAPTURE.seconds[kind] + HORIZON_CAPTURE.tail]) {
      expect(horizonCapturePhases(age, orbit).gain).toBe(0);
    }
    const late = horizonCapturePhases(HORIZON_CAPTURE.seconds[kind] - 2, orbit);
    expect([late.heat, late.dissolve, late.gain]).toEqual([1, 1, 1]);
  }

  const state = createHorizonState();
  let active = 0;
  let starts = 0;
  let was = false;
  const kinds: number[] = [];
  for (let frame = 0; frame < 60 * 600; frame++) {
    updateHorizonState(state, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4 });
    if (state.capture.active) active++;
    if (state.capture.active && !was) {
      starts++;
      kinds.push(state.capture.orbit.kind);
    }
    was = state.capture.active;
  }
  // A few in ten minutes, each kind in turn, with the hole left alone for a good share of the time.
  expect(starts).toBeGreaterThanOrEqual(3);
  expect(starts).toBeLessThanOrEqual(6);
  expect(kinds.slice(0, 3)).toEqual([0, 1, 2]);
  expect(active / (60 * 600)).toBeLessThan(0.62);
  expect(state.capture.count).toBe(starts);
});

test("Event Horizon SURGE uses shared qualification, erupts in stages, never overlaps and fully recovers", () => {
  const state = createHorizonState();
  advance(state, 2, loud);
  // Sustained energy alone never arms the shared qualifier.
  expect(state.surge.count).toBe(0);
  advance(state, 1, quiet);
  expect(state.surge.qualification.armed).toBe(true);
  advance(state, 0.1, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(true);

  const strikesBefore = state.lightning.count;
  advance(state, 2.2, loud);
  expect(state.surge.phases.jets).toBeGreaterThan(0.9);
  expect(state.surge.phases.storm).toBeGreaterThan(0.9);
  expect(Math.max(...state.surge.phases.frontGains)).toBeGreaterThan(0.3);
  const age = state.surge.ageSeconds;
  const fronts = [...state.surge.phases.fronts];
  for (const frozen of [paused, { ...playing, motionEnabled: false }]) {
    advance(state, 2, loud, frozen);
    expect(state.surge.ageSeconds).toBe(age);
    expect(state.surge.phases.fronts).toEqual(fronts);
  }
  // A drop and a second rise during the event do not start another one.
  advance(state, 0.6, quiet);
  advance(state, 1.2, loud);
  expect(state.lightning.count - strikesBefore).toBeGreaterThanOrEqual(4);
  advance(state, HORIZON_SURGE.durationSeconds, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(false);
  const rest = (phases: ReturnType<typeof horizonSurgePhases>) =>
    [phases.charge, phases.flare, phases.jets, phases.storm, phases.lens, phases.renewal, phases.boost, ...phases.frontGains];
  expect(rest(state.surge.phases).every((value) => value === 0)).toBe(true);

  // Charge, then release: the disk gathers light before the jets erupt, and the waves run outward.
  const charging = horizonSurgePhases(HORIZON_SURGE.chargeSeconds * 0.8);
  expect(charging.charge).toBeGreaterThan(0.5);
  expect(charging.jets).toBe(0);
  expect(charging.frontGains).toEqual([0, 0, 0]);
  const early = horizonSurgePhases(HORIZON_SURGE.chargeSeconds + 0.4);
  const later = horizonSurgePhases(HORIZON_SURGE.chargeSeconds + 1.2);
  expect(later.fronts[0]).toBeGreaterThan(early.fronts[0]);
  expect(early.fronts[0]).toBeGreaterThan(HORIZON_SURGE.waveStart);
  for (const edge of [0, HORIZON_SURGE.durationSeconds]) {
    expect(rest(horizonSurgePhases(edge)).every((value) => value === 0)).toBe(true);
  }
});
