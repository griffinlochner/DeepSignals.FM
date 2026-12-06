// Tunable parameters for Event Horizon. Distances are in Schwarzschild radii: the black hole sits at the
// origin with radius 1, and the accretion disk lies in the plane y = 0. Nothing here changes the size of
// the hole with the music; only the matter and light around it respond.

export const HORIZON = {
  seed: 0xe7e27a01,
  // Vertical field of view (degrees) on wide and tall viewports, and the roll that turns the disk toward
  // the long axis of a tall screen so the jets run up the frame.
  fov: 50,
  tallFov: 76,
  tallAspect: 0.6,
  wideAspect: 1.4,
  tallRoll: -0.5,
  near: 0.1,
  far: 900,
  // Impact parameter below which light is captured (the edge of the shadow), and the photon sphere.
  shadow: 2.598,
  photonSphere: 1.5,
  // Size of the baked noise texture, and the slope its gradient channels can hold.
  noiseSize: 256,
  noiseGradientRange: 16,
} as const;

export const HORIZON_DISK = {
  // Inner edge, the end of the bright body, the end of the disk and the reach of the faint outer wisps.
  inner: 2.35,
  bright: 9,
  outer: 15,
  wisps: 30,
  // Radius that turns once per cycle of the swirl clock. Inside it matter orbits faster (radius^-1.5).
  refRadius: 6,
  opacity: 0.85,
  // Brightening of the side that turns toward the viewer.
  doppler: 0.42,
  // Height of the fine filament layer above the plane, for parallax.
  filamentHeight: 0.22,
} as const;

export const HORIZON_CAMERA = {
  // Orbit around the hole (radians per second): the floor while playing quietly and the ceiling.
  cruiseSpeed: 0.02,
  maxSpeed: 0.052,
  speedCurve: 1.3,
  // Elevation above the disk plane (radians): the middle and two slow swings.
  elevation: 0.34,
  elevationSwing: [0.17, 0.06],
  // Distance from the hole: the middle, two slow swings and how far an occasional close pass comes in.
  distance: 19.5,
  distanceSwing: [1.8, 0.8],
  approach: 6,
  // Small wander of the aim around the hole (world units at the hole) and of the roll (radians).
  pan: [0.9, 0.55],
  roll: 0.05,
  // Each slow motion advances this many radians per radian of orbit. They share no common period.
  rates: [1.9, 3.1, 1.3, 2.3, 0.9, 1.7, 2.9, 1.1],
  // Phases at the start, chosen for a good first frame.
  start: [0.4, 1.2, 2.0, 0.3, 3.6, 0.8, 2.2, 1.0],
} as const;

export const HORIZON_MOTION = {
  energyFloor: 0.04,
  energyCeiling: 0.72,
  // Share of raw energy mixed into smoothedEnergy before the followers.
  rawEnergyMix: 0.2,
  // Two cascaded followers (per second): energy -> drive -> speed. Slow on purpose: this is a drift.
  driveAttack: 1.6,
  driveRelease: 0.6,
  speedResponse: 1.2,
} as const;

// Decorative clocks count cycles and wrap at `wrap`. Shaders may only multiply them by multiples of
// 1 / wrap, which keeps every pattern seamless across the wrap.
export const HORIZON_FLOW = {
  wrap: 16,
  // Accretion flow: cycles per second at rest, the extra at full drive, with bass and in a SURGE.
  swirl: 0.02,
  swirlDrive: 0.04,
  swirlBass: 0.012,
  swirlSurge: 0.09,
  // Nebula evolution, with the extra from midrange energy and in a SURGE.
  drift: 0.004,
  driftMids: 0.009,
  driftSurge: 0.02,
  // Flow along the jets.
  jet: 0.1,
  jetActivity: 0.3,
  jetSurge: 0.9,
  twinkle: 0.1,
  // Seconds for the slowest orbit to come around while quiet, and the speed-up at full drive.
  orbitSeconds: 3840,
  orbitDrive: 0.8,
} as const;

export const HORIZON_NEBULA = {
  // Radii of the near and far cloud shells (cylinders around the disk axis).
  radius: 70,
  farRadius: 160,
  // The near clouds form a belt around the sky. center = c0 + c1 sin(a + p1) + c2 sin(2a + p2);
  // half thickness = h0 + h1 sin(3a + p3) + h2 sin(5a + p4). Where it is thin the sky is open.
  center: [-24, 18, 8],
  centerPhase: [0.6, 2.1],
  half: [22, 26, 10],
  halfPhase: [0.4, 1.3],
  // Softness of the belt's edge in world units.
  edge: 14,
} as const;

export const HORIZON_LIGHTNING = {
  // Pooled discharges. Each owns one glow inside the clouds and, unless it is an in-cloud flash, one bolt.
  slots: 6,
  segments: 96,
  // Discharges per second while quiet, the extra with sustained activity and high frequencies, and the
  // extra at the peak of a SURGE.
  quietRate: 0.07,
  activityRate: 0.45,
  sparkleRate: 0.5,
  surgeRate: 2.2,
  thresholdMin: 0.65,
  thresholdRange: 0.7,
  // Soft rise, decay and one softer return stroke, eased to exactly zero by the end.
  flashSeconds: 1.05,
  riseSeconds: 0.08,
  decaySeconds: 0.26,
  restrike: 0.4,
  restrikeAt: 0.3,
  restrikeWidth: 0.08,
  revealSeconds: 0.12,
  // Discharges favour the clouds behind the hole, within this azimuth of the far side.
  spread: 1.35,
  // Linear RGB: electric cyan, magenta, orange, violet, pink; and how often each is chosen.
  colors: [
    [0.05, 0.85, 1.0],
    [1.0, 0.08, 0.6],
    [1.0, 0.42, 0.04],
    [0.55, 0.12, 1.0],
    [1.0, 0.3, 0.75],
  ],
  weights: [0.28, 0.24, 0.16, 0.2, 0.12],
  restrainedColor: [0.62, 0.6, 0.9],
} as const;

export const HORIZON_JET = {
  // Height above the plane where the jets become visible, and their length at rest, at full activity
  // and in a SURGE.
  base: 2.1,
  reach: 16,
  reachActivity: 12,
  reachSurge: 34,
  // Width at the base and how fast it opens.
  width: 0.34,
  spread: 0.2,
  // Brightness at rest, with sustained activity and in a SURGE.
  gain: 0.16,
  gainActivity: 0.5,
  gainSurge: 3.2,
} as const;

export type HorizonPlanet = {
  // Orbit radius, body radius, inclination and node (radians), starting angle.
  orbit: number;
  radius: number;
  incline: number;
  node: number;
  phase: number;
  // Whole orbits per period of the orbit clock.
  turns: number;
  hue: number;
};

// A giant far out, a mid world and a small companion just outside the disk. The moon circles the second.
export const HORIZON_PLANETS: readonly HorizonPlanet[] = [
  { orbit: 44, radius: 2.7, incline: 0.16, node: 0.5, phase: 4.2, turns: 4, hue: 0.62 },
  { orbit: 27, radius: 1.25, incline: -0.1, node: 2.4, phase: 2.6, turns: 8, hue: 0.1 },
  { orbit: 16.5, radius: 0.5, incline: 0.05, node: 4.1, phase: 0.9, turns: 17, hue: 0.4 },
];
export const HORIZON_MOON = { parent: 1, orbit: 3.3, radius: 0.32, turns: 96, hue: 0.8 } as const;

export const HORIZON_MATTER = {
  // Kepler law for loose matter: whole orbits per period of the orbit clock at radius 10.
  turnsAtTen: 37,
  // Asteroid belt.
  beltInner: 19,
  beltOuter: 23.5,
  // Luminous streams spiral in from here to the outer disk along this many arms.
  streamOuter: 27,
  streamInner: 10,
  streamArms: 3,
  streamWinding: 2.3,
} as const;

// Scripted gravitational captures: one at a time, well apart. 0 planet, 1 asteroid cluster, 2 gas cloud.
export const HORIZON_CAPTURE = {
  // Seconds of motion before the first one, then the shortest gap and its random extra.
  firstDelay: 36,
  gap: 55,
  gapRange: 50,
  // The fall from `startRadius` to `endRadius` takes this long; stragglers get `tail` more seconds.
  seconds: [50, 44, 46],
  tail: 6,
  startRadius: 28,
  endRadius: 3,
  turns: 2.1,
  // Inclination of the incoming orbit, which flattens into the disk plane as it falls.
  incline: 0.24,
  // Body radius of the planet and the radius of the other clumps.
  clump: [0.95, 1.7, 2.6],
  // The object heats between these radii and comes apart between the next two.
  heat: [20, 8],
  dissolve: [13, 6.5],
  // Seconds along the path between the head and the tail of the debris, before and after it comes apart.
  spread: [0.2, 4.5],
} as const;

export const HORIZON_KICK = {
  slots: 4,
  seconds: 1.6,
  minGap: 0.16,
  // The wave runs from the inner edge out over this distance.
  travel: 9,
  width: 0.9,
} as const;

export const HORIZON_COLOR = {
  exposure: 1,
  hueStart: 0.08,
  // Seconds for the palette to drift once around its loop at rest, the speed-up with midrange energy,
  // and how far sustained energy pushes the palette directly.
  hueDriftSeconds: 100,
  hueMidsRate: 1.4,
  hueEnergyShift: 0.14,
  // CHROMA on: brightness at silence, rising to full with music energy.
  quietBrightness: 0.6,
  energyBrightness: 0.62,
  // CHROMA off keeps this much saturation and brightness, with no palette travel.
  restrainedSaturation: 0.3,
  restrainedBrightness: 0.7,
  bloom: 0.55,
  bloomEnergy: 0.3,
  bloomThreshold: 0.85,
  fringe: 0.001,
  fringeEnergy: 0.0015,
  fringeSurge: 0.004,
  // Per-second fade between the grayscale stopped look and full colour.
  playAttack: 3.2,
  playRelease: 4.5,
  stoppedBrightness: 0.9,
} as const;

// SURGE, a cosmic transformation: charge, release, waves of renewal, recovery.
export const HORIZON_SURGE = {
  durationSeconds: 8,
  chargeSeconds: 1.1,
  coreDecaySeconds: 1.3,
  recoverySeconds: 2.8,
  // Three waves leave the inner disk after the release and run out through the disk, the orbiting
  // matter and finally the clouds. radius = start + speed t + acceleration t^2.
  waveDelays: [0, 0.7, 1.4],
  waveGains: [1, 0.75, 0.55],
  waveStart: 2.4,
  waveSpeed: 9,
  waveAcceleration: 9,
  waveEnd: 130,
  // Extra orbit speed (radians per second) and palette drift (multiplier) at the peak.
  speedBoost: 0.012,
  hueRate: 8,
  // CHROMA off keeps this fraction of the flare.
  restrained: 0.5,
} as const;
