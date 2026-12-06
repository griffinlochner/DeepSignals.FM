// Tunable parameters for Storm Chaser. Distances are world units. The camera stays at the origin, one eye
// height above the road's centerline, and the vertex shaders place the road and scenery relative to it from
// the same route the camera follows. Sky directions are (azimuth, elevation) in radians with the storm at
// azimuth 0 on the horizon; the camera only ever turns, so the sky never gets closer.

export const STORM = {
  seed: 0x57c4a5e1,
  // Vertical field of view (degrees) on wide and tall viewports.
  fov: 68,
  tallFov: 90,
  tallAspect: 0.6,
  wideAspect: 1.3,
  near: 0.25,
  far: 1500,
  // Height of the camera above the road surface.
  eyeHeight: 1.5,
  // Length of road drawn ahead of the camera and kept behind it. Their sum is the span every recycled
  // roadside object wraps over.
  depth: 448,
  behind: 32,
  // Every pattern along the route repeats over this distance, so travel is wrapped here before it reaches
  // a shader. Pattern lengths and spacings must divide it, and the span must divide it too.
  period: 3840,
  // Scenery dissolves into the horizon mist between these distances.
  fogStart: 110,
  fogEnd: 440,
  skyDistance: 1000,
} as const;

// Centerline: x = a0 sin(k0 d + p0) + a1 sin(k1 d + p1), y = a2 sin(k2 d + p2) + a3 sin(k3 d + p3).
// Conservative on purpose: headings stay within about 11 degrees and grades under 8%.
export const STORM_PATH = {
  amplitude: [30, 8, 6.5, 2.2],
  frequency: [0.004, 0.01, 0.0062, 0.0165],
  phase: [0.4, 1.1, 0.7, 2.3],
  // The camera aims at a point one eye height above the centerline this far ahead.
  lookAhead: 42,
  // Extra upward aim (rise per unit of look-ahead) that gives the sky a little more of the frame.
  pitchBias: 0.05,
  // Bank of the road surface, and matching camera roll, in the tightest turn (radians).
  bank: 0.05,
} as const;

export const STORM_ROAD = {
  halfWidth: 8.6,
  // Thickness of the deck's glowing side fascia.
  deck: 0.9,
  // Dashed lane lines either side of the camera's lane.
  laneOffset: 2.7,
  dashPeriod: 16,
  dashLength: 6.5,
  lineHalfWidth: 0.1,
  // Solid edge lines and the wider neon strips outside them.
  edgeOffset: 7.15,
  stripCenter: 8.1,
  stripHalfWidth: 0.34,
  // Guideposts, bridge pylons and gates recycle over the span, so their spacings must divide it.
  postSpacing: 24,
  postOffset: 9.4,
  postHeight: 1.2,
  postWidth: 0.16,
  pylonSpacing: 32,
  pylonOffset: 6.6,
  pylonWidth: 1.3,
  pylonLength: 1.8,
  gateSpacing: 240,
  gateRadius: 13.5,
  gateLift: 4.2,
} as const;

export const STORM_TERRAIN = {
  // Rows are snapped to the route at this spacing so the ridgelines never swim.
  rowSpacing: 8,
  // Lateral distance of the innermost (under the deck) and outermost columns, and how strongly the
  // columns gather toward the road.
  inner: 7.4,
  outer: 360,
  columnCurve: 1.8,
  // Height of the shoulder beside the road, relative to the road surface.
  shoulder: -0.6,
  mountainHeight: 46,
  // Height between neon contour lines.
  contourInterval: 4.5,
  // Once per cycle the ground falls away and the road crosses a misty valley on pylons.
  bridgeCycle: 960,
  bridgeStart: 500,
  bridgeEnd: 820,
  bridgeRamp: 70,
  valleyDepth: 15,
  crystalNear: 13,
  crystalRange: 62,
} as const;

export const STORM_MOTION = {
  // Race to the Signal Nexus's energy window: below the floor is silence, at the ceiling the top speed.
  energyFloor: 0.04,
  energyCeiling: 0.72,
  // Share of raw energy mixed into smoothedEnergy before the followers.
  rawEnergyMix: 0.2,
  // Two cascaded followers (per second): energy -> drive -> speed. Release is slower, so the car coasts.
  driveAttack: 3.2,
  driveRelease: 1.2,
  speedResponse: 2.6,
  // World units per second. Cruise is the floor while playing quietly.
  cruiseSpeed: 14,
  maxSpeed: 96,
  speedCurve: 1.4,
} as const;

// Decorative clocks count cycles and wrap at `wrap`. Shaders may only multiply them by multiples of
// 1 / wrap, which keeps every pattern seamless across the wrap.
export const STORM_FLOW = {
  wrap: 16,
  defaultBpm: 144,
  minBpm: 70,
  maxBpm: 200,
  // Light flowing along the road and the terrain contours: cycles per second at rest, extra at full drive.
  flow: 0.16,
  flowEnergy: 0.5,
  // Cloud evolution, with the extra at full storm intensity and in a SURGE.
  drift: 0.004,
  driftStorm: 0.006,
  driftSurge: 0.02,
  // Turns per second of the supercell vortex.
  spin: 0.005,
  spinStorm: 0.012,
  spinSurge: 0.06,
  // Travel of the waves along the cosmic ribbons.
  ribbon: 0.025,
  ribbonMids: 0.06,
  ribbonSurge: 0.3,
} as const;

export const STORM_SKY = {
  // Half-width (azimuth) and peak height (elevation) of the storm, and the height of its base.
  halfWidth: 0.78,
  top: 0.5,
  base: 0.035,
  // Center and radii of the supercell vortex in the cloud base.
  vortex: [0.04, 0.2],
  vortexRadii: [0.36, 0.15],
  galaxyRadius: 0.13,
  planetRadius: 0.05,
  // Size of the baked cloud texture, and the slope its gradient channels can hold.
  noiseSize: 256,
  noiseGradientRange: 16,
} as const;

export type StormRibbon = {
  // Center direction, azimuth span and climb (elevation per unit of azimuth).
  azimuth: number;
  elevation: number;
  span: number;
  tilt: number;
  // Wave amplitude and half width (radians).
  amplitude: number;
  width: number;
  hue: number;
  phase: number;
  // Dropped on compact devices.
  detail?: boolean;
};

export const STORM_RIBBONS: readonly StormRibbon[] = [
  { azimuth: -0.5, elevation: 0.5, span: 1.0, tilt: 0.28, amplitude: 0.075, width: 0.05, hue: 0.12, phase: 0 },
  { azimuth: 0.42, elevation: 0.62, span: 0.9, tilt: -0.22, amplitude: 0.06, width: 0.04, hue: 0.62, phase: 0.37 },
  { azimuth: -0.82, elevation: 0.14, span: 0.7, tilt: 0.1, amplitude: 0.04, width: 0.032, hue: 0.3, phase: 0.71 },
  { azimuth: 0.86, elevation: 0.12, span: 0.6, tilt: -0.08, amplitude: 0.035, width: 0.028, hue: 0.8, phase: 0.18, detail: true },
  { azimuth: -0.1, elevation: 0.72, span: 1.3, tilt: 0.06, amplitude: 0.05, width: 0.035, hue: 0.45, phase: 0.55, detail: true },
];

export const STORM_LIGHTNING = {
  // Pooled strikes. Each owns one flash inside the clouds and, unless it is an in-cloud flash, one bolt.
  slots: 6,
  // Line segments reserved for each bolt and its forks.
  segments: 96,
  // Strikes per second while quiet, the extra at full storm intensity and from high-frequency energy, and
  // the extra at the peak of a SURGE. The accumulator thresholds keep strikes well apart.
  quietRate: 0.09,
  stormRate: 0.6,
  sparkleRate: 0.45,
  surgeRate: 2.0,
  thresholdMin: 0.65,
  thresholdRange: 0.7,
  // Flash envelope: a soft rise (never a single-frame strobe), an exponential decay and one softer return
  // stroke, eased to exactly zero by the end.
  flashSeconds: 0.95,
  riseSeconds: 0.07,
  decaySeconds: 0.24,
  restrike: 0.4,
  restrikeAt: 0.27,
  restrikeWidth: 0.07,
  // The bolt grows from its origin to its tips over this long.
  revealSeconds: 0.1,
  // Linear RGB: electric purple, cyan, hot pink, neon orange, lime; and how often each is chosen.
  colors: [
    [0.55, 0.12, 1.0],
    [0.05, 0.85, 1.0],
    [1.0, 0.08, 0.55],
    [1.0, 0.42, 0.04],
    [0.4, 1.0, 0.12],
  ],
  weights: [0.3, 0.25, 0.22, 0.15, 0.08],
  // CHROMA off: every strike is this pale violet.
  restrainedColor: [0.62, 0.58, 0.9],
} as const;

export const STORM_COLOR = {
  exposure: 1,
  // Palette position beside the camera at the start, and the distance for one trip around the palette along
  // the road (it must divide the pattern period).
  hueStart: 0.04,
  hueLength: 640,
  // Seconds for the palette to drift once around its loop at rest, the speed-up at full energy, and how far
  // sustained energy pushes the palette directly.
  hueDriftSeconds: 80,
  hueEnergyRate: 1.2,
  hueEnergyShift: 0.18,
  // CHROMA on: brightness at silence, rising to full with music energy.
  quietBrightness: 0.62,
  energyBrightness: 0.6,
  // CHROMA off keeps this much saturation and brightness, with no palette travel.
  restrainedSaturation: 0.3,
  restrainedBrightness: 0.7,
  // Base horizon haze and the storm's steady underglow (linear RGB).
  mist: [0.008, 0.005, 0.022],
  stormGlow: [0.08, 0.012, 0.058],
  // Share of each flash that lights the haze, the road and the terrain.
  flashSpill: 0.07,
  bloom: 0.5,
  bloomEnergy: 0.3,
  bloomThreshold: 0.8,
  // Radial colour fringe toward the frame edges, in screen fractions: at rest, at full energy, in a SURGE.
  fringe: 0.0015,
  fringeEnergy: 0.002,
  fringeSurge: 0.005,
  // Per-second fade between the grayscale stopped look and full colour.
  playAttack: 3.2,
  playRelease: 4.5,
  stoppedBrightness: 0.9,
} as const;

export const STORM_SURGE = {
  durationSeconds: 4.2,
  // The vortex charges for this long, then the storm breaks.
  chargeSeconds: 0.5,
  coreDecaySeconds: 0.7,
  // Everything eases back to the ambient frame over the last part of the event.
  recoverySeconds: 1.4,
  // Two wavefronts of light leave the horizon after the release and race up the road to the camera.
  waveDelays: [0, 0.5],
  waveGains: [1, 0.7],
  waveSpeed: 250,
  waveStart: 460,
  waveExit: -40,
  waveWidth: 24,
  // Extra travel speed and palette drift (multiplier) at the peak.
  speedBoost: 26,
  hueRate: 10,
  // CHROMA off keeps this fraction of the flare.
  restrained: 0.5,
} as const;
