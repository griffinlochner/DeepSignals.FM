import { test, expect } from "../support/test";
import { ENVIRONMENT_GROUPS, getShufflePool } from "../../src/app/environmentSelection";
import { STORM, STORM_MOTION, STORM_PATH, STORM_SURGE } from "../../src/themes/storm-chaser/stormChaserConfig";
import {
  createStormState, stormBank, stormCameraAim, stormFlashEnvelope, stormPathOffset, updateStormState,
  type StormAudio, type StormState,
} from "../../src/themes/storm-chaser/stormChaserRuntime";
import { stormSurgePhases } from "../../src/themes/storm-chaser/stormChaserSurge";

const playing = { isPlaying: true, motionEnabled: true, reducedMotion: false };
const paused = { ...playing, isPlaying: false };
const loud = { isActive: true, smoothedEnergy: 1 };
const quiet = { isActive: true, smoothedEnergy: 0 };
const { cruiseSpeed, maxSpeed } = STORM_MOTION;

function advance(state: StormState, seconds: number, snapshot: StormAudio = loud, controls = playing, fps = 60) {
  for (let frame = 0; frame < Math.round(seconds * fps); frame++) updateStormState(state, 1 / fps, controls, snapshot);
}

// Every clock and envelope that moves or flashes something on screen.
function journey(state: StormState) {
  return [state.travel, state.beat, state.flow, state.drift, state.spin, state.ribbon, state.hue, state.drive, state.speed,
    state.bass, state.mids, state.pulse, state.sparkle, state.storm, state.surge.ageSeconds, ...state.surge.phases.fronts,
    state.lightning.charge, state.lightning.count, ...state.lightning.strikes.flatMap((strike) => [strike.age, strike.envelope])];
}

test("Storm Chaser sits beside Race to the Signal Nexus in the 3D experiences and their shuffle pools", () => {
  const experiences = ENVIRONMENT_GROUPS.find((group) => group.groupName === "3D EXPERIENCES")!.environmentIds;
  expect(experiences.indexOf("storm-chaser")).toBe(experiences.indexOf("neon-hyper-racer") + 1);
  expect(ENVIRONMENT_GROUPS.flatMap((group) => group.environmentIds).filter((id) => id === "storm-chaser")).toHaveLength(1);
  expect(getShufflePool("shuffle-3d")).toContain("storm-chaser");
  expect(getShufflePool("shuffle-all")).toContain("storm-chaser");
  expect(getShufflePool("shuffle-depth")).not.toContain("storm-chaser");
});

test("Storm Chaser keeps the camera one eye height above the road it follows, with gentle aim and bank", () => {
  const point = { x: 0, y: 0, z: 0 };
  for (let travel = 0; travel < 40_000; travel += 37.3) {
    // The road and the camera come from the same centerline, so the surface under the camera is always
    // exactly one eye height below it.
    stormPathOffset(travel, 0, point);
    expect(Math.hypot(point.x, point.y)).toBeLessThan(1e-9);
    // Nothing nearby climbs toward the eye, and the road ahead never rises steeply enough to wall off the view.
    for (const ahead of [2, 6, 12, 24, 48]) {
      const surface = stormPathOffset(travel, ahead, point).y - STORM.eyeHeight;
      expect(surface).toBeLessThan(ahead <= 12 ? -0.3 : 0.1 * ahead);
      expect(Math.abs(point.x)).toBeLessThan(0.25 * ahead);
    }
    stormCameraAim(travel, point);
    expect(Math.abs(Math.atan2(point.x, -point.z))).toBeLessThan(0.21);
    expect(Math.abs(Math.atan2(point.y, -point.z))).toBeLessThan(0.14);
    expect(Math.abs(stormBank(travel))).toBeLessThanOrEqual(STORM_PATH.bank + 1e-9);
  }
});

test("Storm Chaser eases between cruise and top speed without snapping, and kicks never move it", () => {
  const state = createStormState();
  advance(state, 10, quiet);
  expect(state.velocity).toBeCloseTo(cruiseSpeed, 3);
  // A sudden wall of sound (which also launches a SURGE) and a sudden silence both change speed by a sliver
  // of the range per frame.
  let largestStep = 0;
  for (const snapshot of [{ ...loud, kickPulse: 1 }, quiet]) {
    for (let frame = 0; frame < 720; frame++) {
      const before = state.velocity;
      updateStormState(state, 1 / 60, playing, snapshot);
      largestStep = Math.max(largestStep, Math.abs(state.velocity - before));
    }
    expect(state.velocity).toBeLessThanOrEqual(maxSpeed + STORM_SURGE.speedBoost);
  }
  expect(state.velocity).toBeCloseTo(cruiseSpeed, 1);
  expect(largestStep).toBeLessThan((maxSpeed - cruiseSpeed) * 0.04);

  const steady = createStormState();
  const kicked = createStormState();
  for (let frame = 0; frame < 600; frame++) {
    updateStormState(steady, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: 0 });
    updateStormState(kicked, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: frame % 26 < 3 ? 1 : 0 });
  }
  expect(kicked.travel).toBe(steady.travel);
  expect(kicked.pulse).toBeGreaterThan(steady.pulse);

  const invalid = createStormState();
  updateStormState(invalid, Number.NaN, playing, { isActive: true, smoothedEnergy: Number.NaN });
  updateStormState(invalid, 30, playing, { isActive: true, smoothedEnergy: Number.POSITIVE_INFINITY, energy: Number.NaN });
  updateStormState(invalid, 1 / 60, playing, null);
  expect(journey(invalid).every(Number.isFinite)).toBe(true);
  expect(invalid.travel).toBeLessThan(maxSpeed * 0.07);
});

test("Storm Chaser holds a still frame on pause and MOTION off, in grayscale only while stopped", () => {
  const state = createStormState();
  expect(state.color).toBe(0);
  advance(state, 8, { ...loud, bass: 0.8, mids: 0.5, highs: 0.6, kickPulse: 0.6 });
  expect(state.color).toBe(1);
  // Stop in the middle of a lightning flash, so the freeze has something to hold.
  while (!state.lightning.strikes.some((strike) => strike.active && strike.envelope > 0.2)) advance(state, 1 / 60);
  const moving = state.velocity;
  const held = journey(state);
  for (const frozen of [{ ...playing, motionEnabled: false }, { ...playing, reducedMotion: true }]) {
    advance(state, 3, { ...quiet, bass: 0.1, kickPulse: 1 }, frozen);
    expect(state.velocity).toBe(0);
    expect(journey(state)).toEqual(held);
    // MOTION off is not stopped playback: the scene keeps its color and its glow still follows the music.
    expect(state.color).toBe(1);
    expect(state.glow).toBeLessThan(0.2);
  }
  const glow = state.glow;
  advance(state, 3, loud, paused);
  expect(state.velocity).toBe(0);
  expect(journey(state)).toEqual(held);
  expect(state.glow).toBe(glow);
  expect(state.color).toBe(0);
  // Playing again continues the same drive and brings the color back.
  updateStormState(state, 1 / 60, playing, loud);
  expect(state.velocity).toBeCloseTo(moving, 0);
  expect(state.travel).toBeGreaterThan(held[0]);
  advance(state, 3, loud);
  expect(state.color).toBe(1);
});

test("Storm Chaser's storm follows sustained energy, with spaced strikes that fade in and out", () => {
  const calm = createStormState();
  const fierce = createStormState();
  advance(calm, 40, quiet);
  // Steady loud music never arms a SURGE, so this is the storm's ordinary top level.
  advance(fierce, 40, { ...loud, highs: 0.5 });
  expect(fierce.surge.count).toBe(0);
  expect(calm.lightning.count).toBeGreaterThan(0);
  expect(fierce.lightning.count).toBeGreaterThan(calm.lightning.count * 4);
  expect(fierce.storm).toBeGreaterThan(0.9);
  expect(calm.storm).toBe(0);

  // No strike starts or ends at full brightness, and none is a single-frame flash.
  expect([stormFlashEnvelope(0), stormFlashEnvelope(1 / 120), stormFlashEnvelope(10)].map((level) => level < 0.1)).toEqual([true, true, true]);
  expect(stormFlashEnvelope(0.1)).toBeGreaterThan(0.6);
  let last = fierce.lightning.count;
  let sinceStrike = Infinity;
  let closest = Infinity;
  for (let frame = 0; frame < 1200; frame++) {
    updateStormState(fierce, 1 / 60, playing, { ...loud, highs: 1 });
    sinceStrike += 1 / 60;
    if (fierce.lightning.count !== last) {
      closest = Math.min(closest, sinceStrike);
      sinceStrike = 0;
      last = fierce.lightning.count;
    }
  }
  expect(closest).toBeGreaterThan(0.3);
});

test("Storm Chaser SURGE uses shared qualification, makes the storm violent, never overlaps and fully recovers", () => {
  const state = createStormState();
  advance(state, 2, loud);
  // Sustained energy alone never arms the shared qualifier.
  expect(state.surge.count).toBe(0);
  advance(state, 1, quiet);
  expect(state.surge.qualification.armed).toBe(true);
  advance(state, 0.1, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(true);

  const strikesBefore = state.lightning.count;
  advance(state, 1.2, loud);
  expect(state.surge.phases.storm).toBeGreaterThan(0.9);
  expect(state.velocity).toBeGreaterThan(cruiseSpeed + STORM_SURGE.speedBoost * 0.8);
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
  // The storm broke: far more strikes in three seconds than even sustained loud music brings.
  expect(state.lightning.count - strikesBefore).toBeGreaterThanOrEqual(4);
  advance(state, STORM_SURGE.durationSeconds, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(false);
  const { charge, storm, boost, frontGains } = state.surge.phases;
  expect([charge, storm, boost, ...frontGains]).toEqual([0, 0, 0, 0, 0]);

  // Each layer is a pure function of event age: wavefronts run from the horizon toward the camera.
  const early = stormSurgePhases(STORM_SURGE.chargeSeconds + 0.3);
  const later = stormSurgePhases(STORM_SURGE.chargeSeconds + 0.9);
  expect(later.fronts[0]).toBeLessThan(early.fronts[0]);
  expect(early.fronts[0]).toBeLessThan(STORM_SURGE.waveStart);
  for (const edge of [0, STORM_SURGE.durationSeconds]) {
    const rest = stormSurgePhases(edge);
    expect([rest.charge, rest.storm, rest.boost, ...rest.frontGains]).toEqual([0, 0, 0, 0, 0]);
  }
});
