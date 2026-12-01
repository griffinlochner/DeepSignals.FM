import { test, expect } from "../support/test";
import { ENVIRONMENT_GROUPS, getShufflePool } from "../../src/app/environmentSelection";
import { PSY_TUNNEL_MOTION, PSY_TUNNEL_SURGE } from "../../src/themes/psychedelic-tunnel/psyTunnelConfig";
import {
  createPsyTunnelState, updatePsyTunnelState, type PsyTunnelAudio, type PsyTunnelState,
} from "../../src/themes/psychedelic-tunnel/psyTunnelRuntime";
import { psyTunnelSurgePhases } from "../../src/themes/psychedelic-tunnel/psyTunnelSurge";

const playing = { isPlaying: true, motionEnabled: true, reducedMotion: false };
const paused = { ...playing, isPlaying: false };
const loud = { isActive: true, smoothedEnergy: 1 };
const quiet = { isActive: true, smoothedEnergy: 0 };
const { cruiseSpeed, maxSpeed } = PSY_TUNNEL_MOTION;

function advance(state: PsyTunnelState, seconds: number, snapshot: PsyTunnelAudio = loud, controls = playing, fps = 60) {
  for (let frame = 0; frame < Math.round(seconds * fps); frame++) updatePsyTunnelState(state, 1 / fps, controls, snapshot);
}

// Every clock and envelope that moves or flashes something on screen.
function journey(state: PsyTunnelState) {
  return [state.travel, state.beat, state.flow, state.spin, state.drift, state.runner, state.hue, state.drive, state.speed,
    state.bass, state.mids, state.pulse, state.sparkle, state.surge.ageSeconds, ...state.surge.phases.fronts];
}

test("Psychedelic Tunnel sits beside Signal Tunnel in the 3D experiences and their shuffle pools", () => {
  const experiences = ENVIRONMENT_GROUPS.find((group) => group.groupName === "3D EXPERIENCES")!.environmentIds;
  expect(experiences.indexOf("psychedelic-tunnel")).toBe(experiences.indexOf("signal-tunnel") + 1);
  expect(ENVIRONMENT_GROUPS.flatMap((group) => group.environmentIds).filter((id) => id === "psychedelic-tunnel")).toHaveLength(1);
  expect(getShufflePool("shuffle-3d")).toContain("psychedelic-tunnel");
  expect(getShufflePool("shuffle-all")).toContain("psychedelic-tunnel");
  expect(getShufflePool("shuffle-depth")).not.toContain("psychedelic-tunnel");
});

test("Psychedelic Tunnel eases between cruise and top speed without snapping, and kicks never move it", () => {
  const state = createPsyTunnelState();
  advance(state, 10, quiet);
  expect(state.velocity).toBeCloseTo(cruiseSpeed, 3);
  // A sudden wall of sound (which also launches a SURGE) and a sudden silence both change speed by a sliver
  // of the range per frame.
  let largestStep = 0;
  for (const snapshot of [{ ...loud, kickPulse: 1 }, quiet]) {
    for (let frame = 0; frame < 600; frame++) {
      const before = state.velocity;
      updatePsyTunnelState(state, 1 / 60, playing, snapshot);
      largestStep = Math.max(largestStep, Math.abs(state.velocity - before));
    }
    expect(state.velocity).toBeLessThanOrEqual(maxSpeed + PSY_TUNNEL_SURGE.speedBoost);
  }
  expect(state.velocity).toBeCloseTo(cruiseSpeed, 1);
  expect(largestStep).toBeLessThan((maxSpeed - cruiseSpeed) * 0.04);

  const steady = createPsyTunnelState();
  const kicked = createPsyTunnelState();
  for (let frame = 0; frame < 600; frame++) {
    updatePsyTunnelState(steady, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: 0 });
    updatePsyTunnelState(kicked, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: frame % 26 < 3 ? 1 : 0 });
  }
  expect(kicked.travel).toBe(steady.travel);
  expect(kicked.pulse).toBeGreaterThan(steady.pulse);

  const invalid = createPsyTunnelState();
  updatePsyTunnelState(invalid, Number.NaN, playing, { isActive: true, smoothedEnergy: Number.NaN });
  updatePsyTunnelState(invalid, 30, playing, { isActive: true, smoothedEnergy: Number.POSITIVE_INFINITY, energy: Number.NaN });
  updatePsyTunnelState(invalid, 1 / 60, playing, null);
  expect(journey(invalid).every(Number.isFinite)).toBe(true);
  expect(invalid.travel).toBeLessThan(maxSpeed * 0.07);
});

test("Psychedelic Tunnel holds a still frame on pause and MOTION off, in grayscale only while stopped", () => {
  const state = createPsyTunnelState();
  expect(state.color).toBe(0);
  advance(state, 6, { ...loud, bass: 0.8, mids: 0.5, highs: 0.4, kickPulse: 0.6 });
  expect(state.color).toBe(1);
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
  // Playing again continues the same ride and brings the color back.
  updatePsyTunnelState(state, 1 / 60, playing, loud);
  expect(state.velocity).toBeCloseTo(moving, 0);
  expect(state.travel).toBeGreaterThan(held[0]);
  advance(state, 3, loud);
  expect(state.color).toBe(1);
});

test("Psychedelic Tunnel SURGE uses shared qualification, never overlaps, freezes with the ride and fully recovers", () => {
  const state = createPsyTunnelState();
  advance(state, 2, loud);
  // Sustained energy alone never arms the shared qualifier.
  expect(state.surge.count).toBe(0);
  advance(state, 1, quiet);
  expect(state.surge.qualification.armed).toBe(true);
  advance(state, 0.1, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(true);

  advance(state, 1, loud);
  const age = state.surge.ageSeconds;
  const fronts = [...state.surge.phases.fronts];
  expect(Math.max(...state.surge.phases.frontGains)).toBeGreaterThan(0.3);
  for (const frozen of [paused, { ...playing, motionEnabled: false }]) {
    advance(state, 2, loud, frozen);
    expect(state.surge.ageSeconds).toBe(age);
    expect(state.surge.phases.fronts).toEqual(fronts);
  }

  // A drop and a second rise during the event do not start another one.
  advance(state, 0.6, quiet);
  advance(state, PSY_TUNNEL_SURGE.durationSeconds, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(false);
  const { charge, glow, boost, frontGains } = state.surge.phases;
  expect([charge, glow, boost, ...frontGains]).toEqual([0, 0, 0, 0, 0, 0]);

  // Each layer is a pure function of event age: wavefronts run from the far end toward the camera.
  const early = psyTunnelSurgePhases(PSY_TUNNEL_SURGE.chargeSeconds + 0.3);
  const later = psyTunnelSurgePhases(PSY_TUNNEL_SURGE.chargeSeconds + 0.9);
  expect(later.fronts[0]).toBeLessThan(early.fronts[0]);
  expect(early.fronts[0]).toBeLessThan(PSY_TUNNEL_SURGE.waveStart);
  for (const edge of [0, PSY_TUNNEL_SURGE.durationSeconds]) {
    const rest = psyTunnelSurgePhases(edge);
    expect([rest.charge, rest.glow, rest.boost, ...rest.frontGains]).toEqual([0, 0, 0, 0, 0, 0]);
  }
});
