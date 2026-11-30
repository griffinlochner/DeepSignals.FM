// Tunable parameters for Spiral Galaxy. Lengths are fractions of `radius` unless noted.

export const GALAXY = {
  seed: 0x5ca1ab1e,
  radius: 100,
  // Central bar; the two main arms emerge from its ends.
  barLength: 0.13,
  barWidth: 0.045,
  bulgeRadius: 0.085,
  bulgeFlattening: 0.62,
  // Vertical scale height of the disk: thick near the core, thin at the rim.
  thicknessCore: 0.05,
  thicknessRim: 0.011,
  thicknessFalloff: 0.3,
  // Gentle outer warp and lopsidedness so the disk is not a perfect plane or circle.
  warp: 0.035,
  lopsidedness: 0.035,
  // Radial scale length of arm star density; larger keeps the outer arms populated.
  armScaleLength: 0.46,
  // World-space size of an average star before perspective.
  starSize: 0.36,
} as const;

export type GalaxyArm = {
  // Angle (radians) where the arm begins, at `start`.
  phase: number;
  // 1 / tan(pitch angle): larger winds tighter.
  winding: number;
  strength: number;
  width: number;
  start: number;
  end: number;
  // Slow meander of the arm centerline, so no arm is a perfect logarithmic spiral.
  wobble: number;
  wobbleFrequency: number;
  wobblePhase: number;
};

// Two dominant arms from the bar ends plus two weaker, later-starting arms.
export const GALAXY_ARMS: readonly GalaxyArm[] = [
  { phase: 0, winding: 3.35, strength: 1, width: 0.06, start: 0.13, end: 1, wobble: 0.16, wobbleFrequency: 2.3, wobblePhase: 0.6 },
  { phase: Math.PI + 0.18, winding: 3.6, strength: 0.86, width: 0.052, start: 0.13, end: 0.93, wobble: 0.2, wobbleFrequency: 1.8, wobblePhase: 2.9 },
  { phase: 1.75, winding: 2.9, strength: 0.46, width: 0.042, start: 0.3, end: 0.86, wobble: 0.24, wobbleFrequency: 2.9, wobblePhase: 4.4 },
  { phase: 4.55, winding: 3.9, strength: 0.38, width: 0.038, start: 0.36, end: 0.97, wobble: 0.22, wobbleFrequency: 2.1, wobblePhase: 1.2 },
];

export const GALAXY_MOTION = {
  // Radians per second of the spiral pattern. Idle is the floor while playing quietly.
  idleSpeed: 0.014,
  maxSpeed: 0.062,
  // smoothedEnergy below the floor is silence; at the ceiling the galaxy reaches maxSpeed.
  energyFloor: 0.02,
  energyCeiling: 0.55,
  energyCurve: 0.85,
  // Two cascaded followers (per second): energy -> drive -> speed. Smaller is slower and smoother.
  driveAttack: 0.9,
  driveRelease: 0.4,
  speedResponse: 1.3,
  // Spin-up and spin-down of the whole scene when playback starts or stops.
  flowAttack: 1.1,
  flowRelease: 0.9,
  // Extra orbital rate of the smooth inner disk and bulge, which carry no spiral pattern.
  differentialDrift: 0.55,
  // Arms trail: the pattern turns against the direction the arms open.
  direction: -1,
} as const;

export const GALAXY_COLOR = {
  exposure: 1.15,
  starIntensity: 0.9,
  mistIntensity: 1.25,
  coreIntensity: 1,
  backgroundIntensity: 1.3,
  // Brightness lift at full music energy with CHROMA on.
  energyBrightness: 0.3,
  // Bounded palette travel (fractions of the palette loop), never a full rainbow cycle.
  hueDriftAmount: 0.1,
  hueDriftSeconds: 150,
  hueWaveAmount: 0.085,
  hueWaveSeconds: 46,
  // CHROMA off keeps this much of the authored saturation and brightness.
  restrainedSaturation: 0.42,
  restrainedBrightness: 0.82,
} as const;

export const GALAXY_CAMERA = {
  fov: 32,
  // Elevation above the disk plane and roll of the frame (degrees), for wide and tall viewports.
  wideElevation: 33,
  tallElevation: 45,
  wideRoll: -15,
  tallRoll: -63,
  wideAspect: 1.5,
  tallAspect: 0.72,
  // How far the nominal disk radius may extend past the tightest viewport edge. Tall screens crop the
  // sides of the disk harder so the galaxy still fills most of the height.
  wideOverflow: 1.18,
  tallOverflow: 1.62,
  // Aims slightly at the near side so perspective does not push it out of frame.
  lookAhead: 0.07,
  // Barely perceptible slow sway that reveals disk thickness (degrees).
  swayElevation: 1.4,
  swayRoll: 1.1,
  swaySeconds: 97,
} as const;

// SURGE: the core charges, erupts with beams and plasma, and sends rings out through the disk.
export const GALAXY_SURGE = {
  // Timing (seconds). One event cannot overlap the next, and every layer is a function of its age.
  durationSeconds: 6.4,
  chargeSeconds: 0.8,
  // How quickly the overloaded core settles after the release, and the final ease of every layer to zero.
  coreDecaySeconds: 1.3,
  recoverySeconds: 2.2,

  // Nucleus gain added at full charge and by the short burst at the release.
  coreBrightness: 1.1,
  flashBrightness: 0.9,
  coreSwell: 0.22,

  // Radial beams: two polar jets plus rays near the disk plane. Lengths and widths are fractions of the radius.
  beamCount: 16,
  compactBeamCount: 10,
  beamIntensity: 1.6,
  beamLength: 0.9,
  beamWidth: 0.05,
  jetLength: 0.62,
  beamExtendSeconds: 0.8,
  beamHoldSeconds: 2,
  beamFadeSeconds: 1.7,
  // Radians per second that neighboring rays drift apart.
  beamSweep: 0.16,

  // Plasma filaments around the core.
  filamentIntensity: 4.5,
  filamentReach: 0.42,
  filamentFlow: 0.55,
  filamentFadeSeconds: 1.9,

  // Expanding rings: launch delay after the release, strength and palette position of each.
  ringDelays: [0, 0.55, 1.15],
  ringGains: [1, 0.7, 0.45],
  ringHues: [0.02, 0.52, 0.76],
  ringTravelSeconds: 2.8,
  ringReach: 1.2,
  ringWidth: 0.05,
  // Vertical ripple of the disk as a ring passes.
  ringLift: 0.012,

  // Response of the galaxy itself.
  starBrightness: 1.5,
  mistBrightness: 1.6,
  innerGlow: 0.9,
  // Overall gain and rotation (radians per second) added while the galaxy is awake.
  brightness: 0.14,
  spinBoost: 0.02,
  // CHROMA off keeps this much of the surge's light.
  restrainedIntensity: 0.6,
} as const;