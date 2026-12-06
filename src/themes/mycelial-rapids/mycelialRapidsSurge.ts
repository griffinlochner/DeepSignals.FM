import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import { createSharedSurgeQualificationState, updateSharedSurgeQualification } from "../../app/sharedSurgeQualification";
import { RAPIDS_SURGE } from "./mycelialRapidsConfig";

export type RapidsSurgeAudio = Partial<Pick<AudioReactiveSnapshot, "isActive" | "smoothedEnergy" | "kickPulseAcceptedEventSequence">>;

function smooth(edge0: number, edge1: number, value: number) {
  const ramp = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return ramp * ramp * (3 - 2 * ramp);
}

export function createRapidsSurgePhases() {
  return {
    // Light gathering in the river: accelerating build, then a decaying flare from the release.
    charge: 0,
    // How awake the whole ecosystem is: network, mushrooms, spores, mist, turbulence.
    awaken: 0,
    // Share of the extra travel speed.
    boost: 0,
    // Distance ahead of the camera and strength of each wave running downstream.
    fronts: [0, 0, 0],
    frontGains: [0, 0, 0],
  };
}

export type RapidsSurgePhases = ReturnType<typeof createRapidsSurgePhases>;

// Every layer is a pure function of event age, so holding the age holds the whole event, and each one
// starts from and returns to exactly zero.
export function rapidsSurgePhases(ageSeconds: number, phases = createRapidsSurgePhases()) {
  const surge = RAPIDS_SURGE;
  const end = surge.durationSeconds;
  const active = ageSeconds > 0 && ageSeconds < end;
  const age = active ? ageSeconds : 0;
  const since = age - surge.chargeSeconds;
  const settle = active ? 1 - smooth(end - surge.recoverySeconds, end, age) : 0;
  const build = Math.pow(Math.min(1, age / surge.chargeSeconds), 2);
  phases.charge = settle * (since < 0 ? build : Math.exp(-since / surge.coreDecaySeconds));
  phases.awaken = settle * smooth(0.1, surge.chargeSeconds + 0.5, age);
  phases.boost = settle * smooth(surge.chargeSeconds * 0.5, surge.chargeSeconds + 0.8, age);
  for (let wave = 0; wave < 3; wave++) {
    const travel = since - surge.waveDelays[wave];
    const front = surge.waveStart + Math.max(0, travel) * surge.waveSpeed;
    const moving = active && travel > 0 && front < surge.waveExit;
    phases.fronts[wave] = moving ? front : surge.waveStart;
    // Each wave fades in as it leaves and out as it dissolves into the mist downstream.
    phases.frontGains[wave] = moving
      ? settle * surge.waveGains[wave] * smooth(0, 0.15, travel) * (1 - smooth(surge.waveExit - 70, surge.waveExit, front)) : 0;
  }
  return phases;
}

export function createRapidsSurge() {
  return {
    elapsedMs: 0, startedAt: -Infinity, count: 0,
    active: false, ageSeconds: 0, phases: createRapidsSurgePhases(),
    lastQualificationAt: -Infinity,
    qualification: createSharedSurgeQualificationState(),
    qualificationInput: { nowMs: 0, smoothedEnergy: 0, acceptedSequence: 0, isPlaying: false, motionEnabled: false },
  };
}

export type RapidsSurge = ReturnType<typeof createRapidsSurge>;

// `eligible` is playing with MOTION on. Otherwise the event and its clock hold exactly where they are.
// Returns true on the frame an event starts.
export function updateRapidsSurge(state: RapidsSurge, dt: number, eligible: boolean, snapshot?: RapidsSurgeAudio | null) {
  const usable = Boolean(snapshot?.isActive) && Number.isFinite(snapshot?.smoothedEnergy);
  if ((!eligible || !usable) && (state.qualification.armed || state.qualification.lowSinceMs !== null)) {
    state.qualification = updateSharedSurgeQualification(state.qualification, {
      ...state.qualificationInput, isPlaying: false, motionEnabled: eligible,
    }).state;
  }
  if (!eligible || dt <= 0) return false;
  let started = false;
  // Unscaled eligible-playback clock: quiet music must not stretch the shared arming hold.
  state.elapsedMs += dt * 1000;
  if (state.elapsedMs - state.lastQualificationAt >= 50) {
    const input = state.qualificationInput;
    input.nowMs = state.elapsedMs;
    input.isPlaying = usable;
    input.motionEnabled = true;
    input.smoothedEnergy = usable ? Math.max(0, Math.min(1, snapshot!.smoothedEnergy!)) : 0;
    const sequence = snapshot?.kickPulseAcceptedEventSequence;
    input.acceptedSequence = typeof sequence === "number" && Number.isFinite(sequence) ? Math.max(0, sequence) : 0;
    const result = updateSharedSurgeQualification(state.qualification, input);
    state.qualification = result.state;
    state.lastQualificationAt = state.elapsedMs;
    if (result.triggered && !state.active) {
      state.active = true;
      state.ageSeconds = 0;
      state.startedAt = state.elapsedMs;
      state.count++;
      started = true;
    }
  }
  if (!state.active) return started;
  state.ageSeconds += dt;
  if (state.ageSeconds >= RAPIDS_SURGE.durationSeconds) {
    state.active = false;
    state.ageSeconds = RAPIDS_SURGE.durationSeconds;
  }
  rapidsSurgePhases(state.ageSeconds, state.phases);
  return started;
}
