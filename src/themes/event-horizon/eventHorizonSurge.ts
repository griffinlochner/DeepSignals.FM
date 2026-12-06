import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import { createSharedSurgeQualificationState, updateSharedSurgeQualification } from "../../app/sharedSurgeQualification";
import { HORIZON_SURGE } from "./eventHorizonConfig";

export type HorizonSurgeAudio = Partial<Pick<AudioReactiveSnapshot, "isActive" | "smoothedEnergy" | "kickPulseAcceptedEventSequence">>;

function smooth(edge0: number, edge1: number, value: number) {
  const ramp = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return ramp * ramp * (3 - 2 * ramp);
}

export function createHorizonSurgePhases() {
  return {
    // Inner disk and photon ring: accelerating build, then a decaying flare from the release.
    charge: 0,
    // Brilliance and turbulence of the whole disk.
    flare: 0,
    // Eruption of the jets.
    jets: 0,
    // Discharges and interior light in the clouds.
    storm: 0,
    // Extra bending of the light around the hole. The shadow itself never changes.
    lens: 0,
    // Gold, white and cyan light of the renewal.
    renewal: 0,
    // Share of the extra orbit speed.
    boost: 0,
    // Radius and strength of each wave of renewal.
    fronts: [0, 0, 0],
    frontGains: [0, 0, 0],
  };
}

export type HorizonSurgePhases = ReturnType<typeof createHorizonSurgePhases>;

// Every layer is a pure function of event age, so holding the age holds the whole event, and each one
// starts from and returns to exactly zero.
export function horizonSurgePhases(ageSeconds: number, phases = createHorizonSurgePhases()) {
  const surge = HORIZON_SURGE;
  const end = surge.durationSeconds;
  const active = ageSeconds > 0 && ageSeconds < end;
  const age = active ? ageSeconds : 0;
  const since = age - surge.chargeSeconds;
  const settle = active ? 1 - smooth(end - surge.recoverySeconds, end, age) : 0;
  const build = Math.pow(Math.min(1, age / surge.chargeSeconds), 2);
  phases.charge = settle * (since < 0 ? build : Math.exp(-since / surge.coreDecaySeconds));
  phases.flare = settle * smooth(surge.chargeSeconds * 0.35, surge.chargeSeconds + 0.5, age);
  phases.jets = settle * smooth(surge.chargeSeconds - 0.15, surge.chargeSeconds + 0.9, age);
  phases.storm = settle * smooth(0.2, surge.chargeSeconds + 0.6, age);
  phases.lens = settle * smooth(surge.chargeSeconds - 0.3, surge.chargeSeconds + 0.4, age);
  phases.renewal = settle * smooth(surge.chargeSeconds, surge.chargeSeconds + 1.6, age);
  phases.boost = settle * smooth(surge.chargeSeconds * 0.5, surge.chargeSeconds + 1, age);
  for (let wave = 0; wave < 3; wave++) {
    const travel = since - surge.waveDelays[wave];
    const front = surge.waveStart + Math.max(0, travel) * (surge.waveSpeed + surge.waveAcceleration * Math.max(0, travel));
    const moving = active && travel > 0 && front < surge.waveEnd;
    phases.fronts[wave] = moving ? front : surge.waveStart;
    // Each wave fades in as it leaves the inner disk and out as it passes beyond the clouds.
    phases.frontGains[wave] = moving
      ? settle * surge.waveGains[wave] * smooth(0, 0.2, travel) * (1 - smooth(surge.waveEnd - 30, surge.waveEnd, front)) : 0;
  }
  return phases;
}

export function createHorizonSurge() {
  return {
    elapsedMs: 0, startedAt: -Infinity, count: 0,
    active: false, ageSeconds: 0, phases: createHorizonSurgePhases(),
    lastQualificationAt: -Infinity,
    qualification: createSharedSurgeQualificationState(),
    qualificationInput: { nowMs: 0, smoothedEnergy: 0, acceptedSequence: 0, isPlaying: false, motionEnabled: false },
  };
}

export type HorizonSurge = ReturnType<typeof createHorizonSurge>;

// `eligible` is playing with MOTION on. Otherwise the event and its clock hold exactly where they are.
// Returns true on the frame an event starts.
export function updateHorizonSurge(state: HorizonSurge, dt: number, eligible: boolean, snapshot?: HorizonSurgeAudio | null) {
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
  if (state.ageSeconds >= HORIZON_SURGE.durationSeconds) {
    state.active = false;
    state.ageSeconds = HORIZON_SURGE.durationSeconds;
  }
  horizonSurgePhases(state.ageSeconds, state.phases);
  return started;
}
