// Tunable parameters for Deep Signal Runner. Distances are world units; the camera sits at the origin
// looking down -Z and the world streams past it.

export const DEEP_RUNNER = {
  seed: 0xd5f3a9c1,
  // Vertical field of view (degrees) on wide and tall viewports.
  fov: 68,
  tallFov: 86,
  tallAspect: 0.6,
  wideAspect: 1.2,
  near: 0.1,
  far: 1700,
} as const;

export const DEEP_RUNNER_MOTION = {
  // smoothedEnergy below the floor is silence; at the ceiling the scene reaches maxSpeed. Signal Runner's window.
  energyFloor: 0.04,
  energyCeiling: 0.72,
  // Two cascaded followers (per second): energy -> drive -> speed. Smaller is slower and smoother.
  // A much slower release than attack lets the scene coast down when the music drops.
  driveAttack: 3.2,
  driveRelease: 1.2,
  speedResponse: 2.8,
  // World units per second. Cruise is the floor while playing quietly.
  cruiseSpeed: 3,
  maxSpeed: 112,
  // Exponent of speed -> velocity: above 1 keeps quiet music slow and saves light speed for sustained energy.
  speedCurve: 2,
  // Stars are points below streakStart and full streaks above streakFull (normalized speed).
  streakStart: 0.26,
  streakFull: 0.82,
  // Seconds of travel smeared into each streak at full stretch.
  streakExposure: 0.13,
} as const;

export const DEEP_RUNNER_STEERING = {
  // Lateral offset of the route per squared unit of depth; the vanishing point leans into each turn.
  bend: 0.00015,
  verticalBend: 0.55,
  // Periods (seconds of steering clock) of the two sways on each axis.
  yawSeconds: [41, 17],
  pitchSeconds: [29, 11],
  // Roll into a full-strength turn (radians).
  bank: 0.1,
  // The steering clock runs at this fraction of real time at cruise and at full rate at maxSpeed.
  idleRate: 0.4,
} as const;

// Near, mid and far star populations. Radii are distances from the travel axis, so the center stays clear.
// `stretch` scales streak length, `share` is the fraction of the star budget, `parallax` the fraction of travel.
export const DEEP_RUNNER_STREAKS = [
  { depth: 140, innerRadius: 1.8, outerRadius: 16, sizeMin: 0.035, sizeMax: 0.09, stretch: 1.25, gain: 1, share: 0.14, parallax: 1 },
  { depth: 380, innerRadius: 6, outerRadius: 58, sizeMin: 0.07, sizeMax: 0.22, stretch: 1, gain: 1, share: 0.46, parallax: 1 },
  { depth: 820, innerRadius: 40, outerRadius: 230, sizeMin: 0.28, sizeMax: 0.85, stretch: 0.8, gain: 0.75, share: 0.4, parallax: 0.72 },
] as const;

export type DeepRunnerRibbon = {
  // 0: outer vortex, 1: inner signal helix.
  family: 0 | 1;
  radius: number;
  // Whole turns per route period; the sign is the winding direction.
  turns: number;
  // Fraction of a turn.
  phase: number;
  width: number;
  // Palette position and how far it travels along the ribbon.
  hue: number;
  hueTravel: number;
  // Multiple of the shared spin angle; keep to quarter steps so the wrapped spin stays seamless.
  spin: number;
  // Dropped on compact devices.
  detail?: boolean;
};

// A three-start corkscrew inside a wider counter-rotating pair, then a tight double helix around the axis.
export const DEEP_RUNNER_RIBBONS: readonly DeepRunnerRibbon[] = [
  { family: 0, radius: 13, turns: 12, phase: 0, width: 1.25, hue: 0.02, hueTravel: 0.35, spin: 1 },
  { family: 0, radius: 13, turns: 12, phase: 1 / 3, width: 1.25, hue: 0.3, hueTravel: 0.35, spin: 1 },
  { family: 0, radius: 13, turns: 12, phase: 2 / 3, width: 1.25, hue: 0.55, hueTravel: 0.35, spin: 1 },
  { family: 0, radius: 24, turns: -7, phase: 0.1, width: 2.3, hue: 0.42, hueTravel: 0.5, spin: -0.5 },
  { family: 0, radius: 24, turns: -7, phase: 0.6, width: 2.3, hue: 0.12, hueTravel: 0.5, spin: -0.5, detail: true },
  { family: 1, radius: 4.4, turns: 30, phase: 0, width: 0.36, hue: 0.62, hueTravel: 0.6, spin: 1.5 },
  { family: 1, radius: 4.4, turns: 30, phase: 0.5, width: 0.36, hue: 0.5, hueTravel: 0.6, spin: 1.5 },
  { family: 1, radius: 6.2, turns: -18, phase: 0.25, width: 0.24, hue: 0.9, hueTravel: 0.4, spin: -1, detail: true },
];

export const DEEP_RUNNER_VORTEX = {
  // Distance over which the ribbon route repeats; the two families take turns along it with open space between.
  period: 1800,
  depth: 540,
  // Ribbons start this far behind the camera so they leave the frame instead of ending in view.
  behind: 3,
  // Fraction of the route occupied by each family.
  outerPresence: 0.34,
  innerPresence: 0.24,
  // Radians per second of the shared spin at rest, and the extra at full drive.
  spin: 0.1,
  spinEnergy: 0.32,
  // World units per second that signal packets run ahead along the ribbons, and packets per route period.
  packetSpeed: 34,
  packets: 60,
  gain: 0.62,
} as const;

export const DEEP_RUNNER_NEBULA = {
  // Clouds appear in clusters with long stretches of open space between them.
  spawnDepth: 700,
  clusterMin: 3,
  clusterMax: 5,
  clusterSpacing: 70,
  // Spread of a cluster around the travel axis (radians).
  clusterArc: 1.5,
  // Open space between one cluster passing and the next appearing in the distance.
  gapMin: 500,
  gapMax: 1400,
  sizeMin: 45,
  sizeMax: 110,
  // Distance from the axis as a multiple of cloud size: below 1 the outer wisps cross the route.
  lateralMin: 0.85,
  lateralMax: 1.6,
  // Fraction of clusters that are tall plasma curtains instead of rounded clouds.
  curtainChance: 0.3,
  gain: 0.2,
  // Tunnel haze around the vanishing point comes and goes over these travel distances.
  hazePeriods: [2300, 870],
} as const;

export const DEEP_RUNNER_FLYBY = {
  // One large feature at a time, in this order, with a long quiet gap after each.
  sequence: ["planet", "gate", "debris", "planet", "gate", "planet", "debris"],
  spawnDepth: 1200,
  gapMin: 520,
  gapMax: 1150,
  // Planets pass well to the side: clearance is the closest any part comes to the travel axis.
  planetRadiusMin: 38,
  planetRadiusMax: 68,
  planetClearance: 42,
  ringedRadiusMin: 26,
  ringedRadiusMax: 42,
  ringChance: 0.55,
  ringInner: 1.35,
  ringOuter: 2.2,
  moonChance: 0.28,
  moonRadiusMin: 14,
  moonRadiusMax: 26,
  // Gates are centered on the route and flown through, two to gateMax in a row.
  gateRadiusMin: 30,
  gateRadiusMax: 44,
  gateSpacingMin: 70,
  gateSpacingMax: 110,
  gateMax: 4,
  // Debris drifts in a hollow tube around the route.
  debrisLength: 320,
  debrisInnerRadius: 14,
  debrisOuterRadius: 82,
  debrisClearance: 8,
} as const;

export const DEEP_RUNNER_COLOR = {
  exposure: 1.1,
  streakIntensity: 1.5,
  farStarIntensity: 1,
  coreIntensity: 0.55,
  rayIntensity: 0.45,
  hazeIntensity: 0.26,
  // Brightness lift at full music energy with CHROMA on.
  energyBrightness: 0.35,
  // Seconds of travel for the palette to drift once around its loop.
  hueDriftSeconds: 140,
  // Per-second response of the energy-mapped hue (Signal Runner's 0.08 per frame at 60 Hz).
  hueResponse: 4.8,
  // CHROMA off keeps this much of the authored saturation and brightness, with no palette travel.
  restrainedSaturation: 0.36,
  restrainedBrightness: 0.8,
  // Per-second fade between the grayscale stopped look and full color.
  playAttack: 3.2,
  playRelease: 4.5,
  stoppedBrightness: 0.86,
} as const;
