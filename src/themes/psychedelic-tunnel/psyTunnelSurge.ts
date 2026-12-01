import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import { createSharedSurgeQualificationState, updateSharedSurgeQualification } from "../../app/sharedSurgeQualification";
import { PSY_TUNNEL_SURGE } from "./psyTunnelConfig";

export type PsyTunnelSurgeAudio = Partial<Pick<AudioReactiveSnapshot, "isActive" | "smoothedEnergy" | "kickPulseAcceptedEventSequence">>;

function smooth(edge0: number, edge1: number, value: number) {
  const ramp = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return ramp * ramp * (3 - 2 * ramp);
}

export function createPsyTunnelSurgePhases() {
  return {
    // Far core: accelerating build, then a decaying flare from the release.
    charge: 0,
    // How awake the whole tunnel is: helix overlays, palette travel, colour fringe.
    glow: 0,
    // Share of the extra travel speed.
    boost: 0,
    // Distance ahead of the camera and strength of each wavefront.
    fronts: [0, 0, 0],
    frontGains: [0, 0, 0],
  };
}

export type PsyTunnelSurgePhases = ReturnType<typeof createPsyTunnelSurgePhases>;

// Every layer is a pure function of event age, so holding the age holds the whole event, and each one
// starts from and returns to exactly zero.
export function psyTunnelSurgePhases(ageSeconds: number, phases = createPsyTunnelSurgePhases()) {
  const surge = PSY_TUNNEL_SURGE;
  const end = surge.durationSeconds;
  const active = ageSeconds > 0 && ageSeconds < end;
  const age = active ? ageSeconds : 0;
  const since = age - surge.chargeSeconds;
  const settle = active ? 1 - smooth(end - surge.recoverySeconds, end, age) : 0;
  const build = Math.pow(Math.min(1, age / surge.chargeSeconds), 2);
  phases.charge = settle * (since < 0 ? build : Math.exp(-since / surge.coreDecaySeconds));
  phases.glow = settle * smooth(0, surge.chargeSeconds + 0.3, age);
  phases.boost = settle * smooth(surge.chargeSeconds * 0.5, surge.chargeSeconds + 0.6, age);
  for (let wave = 0; wave < 3; wave++) {
    const travel = since - surge.waveDelays[wave];
    const front = surge.waveStart - Math.max(0, travel) * surge.waveSpeed;
    const moving = active && travel > 0 && front > surge.waveExit;
    phases.fronts[wave] = moving ? front : surge.waveStart;
    // Each front fades in as it leaves the far end and out as it passes behind the camera.
    phases.frontGains[wave] = moving
      ? settle * surge.waveGains[wave] * smooth(0, 0.12, travel) * smooth(surge.waveExit, surge.waveExit + 24, front) : 0;
  }
  return phases;
}

export function createPsyTunnelSurge() {
  return {
    elapsedMs: 0, startedAt: -Infinity, count: 0,
    active: false, ageSeconds: 0, phases: createPsyTunnelSurgePhases(),
    lastQualificationAt: -Infinity,
    qualification: createSharedSurgeQualificationState(),
    qualificationInput: { nowMs: 0, smoothedEnergy: 0, acceptedSequence: 0, isPlaying: false, motionEnabled: false },
  };
}

export type PsyTunnelSurge = ReturnType<typeof createPsyTunnelSurge>;

// `eligible` is playing with MOTION on. Otherwise the event and its clock hold exactly where they are.
export function updatePsyTunnelSurge(
  state: PsyTunnelSurge,
  dt: number,
  eligible: boolean,
  snapshot?: PsyTunnelSurgeAudio | null,
) {
  const usable = Boolean(snapshot?.isActive) && Number.isFinite(snapshot?.smoothedEnergy);
  if ((!eligible || !usable) && (state.qualification.armed || state.qualification.lowSinceMs !== null)) {
    state.qualification = updateSharedSurgeQualification(state.qualification, {
      ...state.qualificationInput, isPlaying: false, motionEnabled: eligible,
    }).state;
  }
  if (!eligible || dt <= 0) return;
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
    }
  }
  if (!state.active) return;
  state.ageSeconds += dt;
  if (state.ageSeconds >= PSY_TUNNEL_SURGE.durationSeconds) {
    state.active = false;
    state.ageSeconds = PSY_TUNNEL_SURGE.durationSeconds;
  }
  psyTunnelSurgePhases(state.ageSeconds, state.phases);
}
