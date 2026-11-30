import { test, expect } from "../support/test";
import { ENVIRONMENT_GROUPS, getShufflePool } from "../../src/app/environmentSelection";
import { DEEP_RUNNER_FLYBY, DEEP_RUNNER_MOTION } from "../../src/themes/deep-signal-runner/deepRunnerConfig";
import {
  createDeepRunnerState, updateDeepRunnerState, type DeepRunnerAudio, type DeepRunnerState,
} from "../../src/themes/deep-signal-runner/deepRunnerRuntime";

const playing = { isPlaying: true, motionEnabled: true, reducedMotion: false };
const paused = { ...playing, isPlaying: false };
const loud = { isActive: true, smoothedEnergy: 1 };
const quiet = { isActive: true, smoothedEnergy: 0 };
const { cruiseSpeed, maxSpeed } = DEEP_RUNNER_MOTION;

function advance(state: DeepRunnerState, seconds: number, snapshot: DeepRunnerAudio = loud, controls = playing, fps = 60) {
  for (let frame = 0; frame < Math.round(seconds * fps); frame++) updateDeepRunnerState(state, 1 / fps, controls, snapshot);
}

// Every clock and position that moves something on screen.
function journey(state: DeepRunnerState) {
  return [state.travel, state.time, state.flow, state.spin, state.steerTime, state.hueTime, state.streakLength,
    state.bendX, state.roll, state.bass, state.pulse, state.flyby.z, ...state.heading, ...state.nebulae.map((cloud) => cloud.z)];
}

test("Deep Signal Runner sits beside Signal Runner in the 3D experiences and their shuffle pools", () => {
  const experiences = ENVIRONMENT_GROUPS.find((group) => group.groupName === "3D EXPERIENCES")!.environmentIds;
  expect(experiences.indexOf("deep-signal-runner")).toBe(experiences.indexOf("signal-runner") + 1);
  expect(ENVIRONMENT_GROUPS.flatMap((group) => group.environmentIds).filter((id) => id === "deep-signal-runner")).toHaveLength(1);
  expect(getShufflePool("shuffle-3d")).toContain("deep-signal-runner");
  expect(getShufflePool("shuffle-all")).toContain("deep-signal-runner");
  expect(getShufflePool("shuffle-depth")).not.toContain("deep-signal-runner");
});

test("Deep Signal Runner eases between cruise and light speed without snapping, and kicks never move it", () => {
  const state = createDeepRunnerState();
  advance(state, 10, quiet);
  expect(state.velocity).toBeCloseTo(cruiseSpeed, 3);
  // A sudden wall of sound and a sudden silence both change speed by a sliver of the range per frame.
  let largestStep = 0;
  for (const snapshot of [loud, quiet]) {
    for (let frame = 0; frame < 600; frame++) {
      const before = state.velocity;
      updateDeepRunnerState(state, 1 / 60, playing, snapshot);
      largestStep = Math.max(largestStep, Math.abs(state.velocity - before));
    }
    expect(state.velocity).toBeCloseTo(snapshot === loud ? maxSpeed : cruiseSpeed, 1);
    expect(state.velocity).toBeLessThanOrEqual(maxSpeed);
  }
  expect(largestStep).toBeLessThan((maxSpeed - cruiseSpeed) * 0.02);
  // The follower releases more slowly than it attacks, so the flight coasts down.
  const rising = createDeepRunnerState();
  advance(rising, 1, loud);
  const falling = createDeepRunnerState();
  advance(falling, 10, loud);
  advance(falling, 1, quiet);
  expect(1 - falling.speed).toBeLessThan(rising.speed);

  const steady = createDeepRunnerState();
  const kicked = createDeepRunnerState();
  for (let frame = 0; frame < 600; frame++) {
    updateDeepRunnerState(steady, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: 0 });
    updateDeepRunnerState(kicked, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: frame % 26 < 3 ? 1 : 0 });
  }
  expect(kicked.travel).toBe(steady.travel);
  expect(kicked.velocity).toBe(steady.velocity);
});

test("Deep Signal Runner holds a still frame on pause and MOTION off, in grayscale only while stopped", () => {
  const state = createDeepRunnerState();
  expect(state.color).toBe(0);
  advance(state, 6, { ...loud, bass: 0.8, kickPulse: 0.6 });
  expect(state.color).toBe(1);
  const moving = state.velocity;
  const held = journey(state);
  for (const frozen of [{ ...playing, motionEnabled: false }, { ...playing, reducedMotion: true }]) {
    advance(state, 3, { ...loud, bass: 0.1, kickPulse: 1 }, frozen);
    expect(state.velocity).toBe(0);
    expect(journey(state)).toEqual(held);
    // MOTION off is not stopped playback: the scene keeps its color.
    expect(state.color).toBe(1);
  }
  advance(state, 3, loud, paused);
  expect(state.velocity).toBe(0);
  expect(journey(state)).toEqual(held);
  expect(state.color).toBe(0);
  // Playing again continues the same flight and brings the color back.
  updateDeepRunnerState(state, 1 / 60, playing, loud);
  expect(state.velocity).toBeCloseTo(moving, 0);
  expect(state.travel).toBeGreaterThan(held[0]);
  advance(state, 3, loud);
  expect(state.color).toBe(1);
});

test("Deep Signal Runner journey is frame-rate independent, bounded and keeps large flybys off the route", () => {
  const slow = createDeepRunnerState();
  const fast = createDeepRunnerState();
  advance(slow, 12, loud, playing, 30);
  advance(fast, 12, loud, playing, 120);
  expect(slow.travel).toBeGreaterThan(900);
  expect(Math.abs(slow.travel - fast.travel) / fast.travel).toBeLessThan(0.01);

  const state = createDeepRunnerState(5);
  const kinds = new Set<string>();
  let closestPlanet = Infinity;
  let mostGates = 0;
  let nearestCloud = Infinity;
  for (let frame = 0; frame < 60 * 240; frame++) {
    updateDeepRunnerState(state, 1 / 60, playing, loud);
    const { flyby } = state;
    if (flyby.kind) kinds.add(flyby.kind);
    if (flyby.kind === "planet") {
      const reach = flyby.radius * (flyby.ringed ? DEEP_RUNNER_FLYBY.ringOuter : 1);
      closestPlanet = Math.min(closestPlanet, Math.hypot(flyby.x, flyby.y) - reach);
    }
    if (flyby.kind === "gate") mostGates = Math.max(mostGates, flyby.count);
    // Depth of each cloud in units of its own size.
    for (const cloud of state.nebulae) if (cloud.active) nearestCloud = Math.min(nearestCloud, -cloud.z / cloud.size);
  }
  expect(closestPlanet).toBeGreaterThan(DEEP_RUNNER_FLYBY.planetClearance * 0.49);
  expect(mostGates).toBeLessThanOrEqual(DEEP_RUNNER_FLYBY.gateMax);
  // Clouds have dissolved before they reach the camera.
  expect(nearestCloud).toBeGreaterThanOrEqual(0.5);
  expect(state.nebulae).toHaveLength(5);
  expect([...kinds].sort()).toEqual(["debris", "gate", "planet"]);

  const invalid = createDeepRunnerState();
  updateDeepRunnerState(invalid, Number.NaN, playing, { isActive: true, smoothedEnergy: Number.NaN });
  updateDeepRunnerState(invalid, 30, playing, { isActive: true, smoothedEnergy: Number.POSITIVE_INFINITY });
  updateDeepRunnerState(invalid, 1 / 60, playing, null);
  expect(Object.values(invalid).filter((value) => typeof value === "number").every(Number.isFinite)).toBe(true);
  expect(invalid.travel).toBeLessThan(maxSpeed * 0.07);
});
