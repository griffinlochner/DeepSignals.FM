import type { AudioReactiveSnapshot } from "../../app/playerTypes";
import { createSharedSurgeQualificationState, updateSharedSurgeQualification } from "../../app/sharedSurgeQualification";
import { GALAXY_SURGE } from "./galaxyConfig";

export type GalaxySurgeAudio = Partial<Pick<AudioReactiveSnapshot, "isActive" | "smoothedEnergy" | "kickPulseAcceptedEventSequence">>;

function smooth(edge0: number, edge1: number, value: number) {
  const ramp = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return ramp * ramp * (3 - 2 * ramp);
}

export function createGalaxySurgePhases() {
  return {
    // Core: accelerating build, then the burst at the release.
    charge: 0, flash: 0,
    beams: 0, beamReach: 0,
    filaments: 0, filamentReach: 0,
    // How awake the surrounding galaxy is: inner glow, overall gain and spin.
    glow: 0,
    // Radius (in galaxy radii) and strength of each expanding ring.
    rings: [0, 0, 0], ringGains: [0, 0, 0],
  };
}

export type GalaxySurgePhases = ReturnType<typeof createGalaxySurgePhases>;

// Every layer is a pure function of event age, so holding the age holds the whole event,
// and each one starts from and returns to exactly zero.
export function galaxySurgePhases(ageSeconds: number, phases = createGalaxySurgePhases()) {
  const surge = GALAXY_SURGE;
  const end = surge.durationSeconds;
  const active = ageSeconds > 0 && ageSeconds < end;
  const age = active ? ageSeconds : 0;
  const release = surge.chargeSeconds;
  const since = age - release;
  const settle = active ? 1 - smooth(end - surge.recoverySeconds, end, age) : 0;
  const build = Math.pow(Math.min(1, age / release), 2.2);
  phases.charge = settle * (since < 0 ? build : 0.3 + 0.7 * Math.exp(-since / surge.coreDecaySeconds));
  phases.flash = since > 0 ? settle * Math.min(1, since / 0.07) * Math.exp(-since / 0.45) : 0;
  phases.beams = settle * smooth(0, 0.25, since)
    * (1 - smooth(surge.beamHoldSeconds, surge.beamHoldSeconds + surge.beamFadeSeconds, since));
  phases.beamReach = 1 - Math.pow(1 - Math.max(0, Math.min(1, since / surge.beamExtendSeconds)), 3);
  phases.filaments = settle * smooth(release * 0.35, release, age)
    * (1 - smooth(surge.beamHoldSeconds + 0.4, surge.beamHoldSeconds + 0.4 + surge.filamentFadeSeconds, since));
  phases.filamentReach = surge.filamentReach
    * (since < 0 ? 0.3 * build : 0.3 + 0.7 * (1 - Math.pow(1 - Math.min(1, since / 1.4), 2)));
  phases.glow = settle * smooth(release * 0.4, release + 0.5, age);
  for (let ring = 0; ring < 3; ring++) {
    const travel = (since - surge.ringDelays[ring]) / surge.ringTravelSeconds;
    const moving = active && travel > 0 && travel < 1;
    // Fast out of the core, slowing and fading as it crosses the outer arms.
    phases.rings[ring] = moving ? surge.ringReach * (1 - Math.pow(1 - travel, 1.5)) : 0;
    phases.ringGains[ring] = moving
      ? settle * surge.ringGains[ring] * smooth(0, 0.07, travel) * Math.pow(1 - travel, 0.7) : 0;
  }
  return phases;
}

export function createGalaxySurge() {
  return {
    elapsedMs: 0, startedAt: -Infinity, count: 0,
    active: false, ageSeconds: 0, phases: createGalaxySurgePhases(),
    lastQualificationAt: -Infinity,
    qualification: createSharedSurgeQualificationState(),
    qualificationInput: { nowMs: 0, smoothedEnergy: 0, acceptedSequence: 0, isPlaying: false, motionEnabled: false },
  };
}

export type GalaxySurge = ReturnType<typeof createGalaxySurge>;

// `eligible` is playing with MOTION on. `flow` is the scene's spin-up factor, so a paused event
// glides to a hold with the rotation; with MOTION off nothing advances.
export function updateGalaxySurge(
  state: GalaxySurge,
  dt: number,
  eligible: boolean,
  flow: number,
  snapshot?: GalaxySurgeAudio | null,
) {
  const usable = Boolean(snapshot?.isActive) && Number.isFinite(snapshot?.smoothedEnergy);
  if (!eligible || !usable) {
    if (state.qualification.armed || state.qualification.lowSinceMs !== null) {
      state.qualification = updateSharedSurgeQualification(state.qualification, {
        ...state.qualificationInput, isPlaying: false, motionEnabled: eligible,
      }).state;
    }
  }
  if (dt <= 0) return;
  if (eligible) {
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
  }
  if (!state.active || !(flow > 0)) return;
  state.ageSeconds += dt * Math.min(1, flow);
  if (state.ageSeconds >= GALAXY_SURGE.durationSeconds) {
    state.active = false;
    state.ageSeconds = GALAXY_SURGE.durationSeconds;
  }
  galaxySurgePhases(state.ageSeconds, state.phases);
}
