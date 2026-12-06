// Tunable parameters for Mycelial Rapids. Distances are world units. The camera floats at the origin, one eye
// height above the river's centerline, and the vertex shaders place the water, the banks and the jungle
// relative to it from the same route the camera follows. Offsets from the shoreline are positive on land.

export const RAPIDS = {
  seed: 0x3c7e11a5,
  // Vertical field of view (degrees) on wide and tall viewports.
  fov: 70,
  tallFov: 92,
  tallAspect: 0.6,
  wideAspect: 1.3,
  near: 0.15,
  far: 1400,
  // Height of the camera above the calm water surface.
  eyeHeight: 1.35,
  // Length of river drawn ahead of the camera and kept behind it. Their sum is the span every recycled
  // object wraps over, and it must divide the period.
  depth: 296,
  behind: 24,
  // Every pattern along the route repeats over this distance, so travel is wrapped here before it reaches
  // a shader. Pattern lengths and spacings must divide it.
  period: 3840,
  // The jungle dissolves into luminous mist between these distances.
  fogStart: 45,
  fogEnd: 285,
} as const;

// Centerline: x = a0 sin(k0 d + p0) + a1 sin(k1 d + p1),
// y = a2 sin(k2 d + p2) + a3 sin(k3 d + p3) - grade d - cascades.
// a2 k2 + a3 k3 stays below the grade, so the river only ever runs downhill.
export const RAPIDS_PATH = {
  amplitude: [24, 6, 5.2, 0.2],
  frequency: [0.0105, 0.022, 0.0058, 0.017],
  phase: [0.4, 1.1, 0.7, 2.3],
  grade: 0.034,
  // A shallow cascade: the river drops this far over this length once every spacing.
  cascadeSpacing: 240,
  cascadeDrop: 1.2,
  cascadeLength: 16,
  // Slopes (drop per unit) between which calm water turns into rapids.
  rapidLow: 0.022,
  rapidHigh: 0.07,
  // The camera aims at a point one eye height above the centerline this far downstream.
  lookAhead: 26,
  // Extra upward aim (rise per unit of look-ahead) that keeps the canopy and the sky in the frame.
  pitchBias: 0.06,
  // Camera roll in the tightest bend (radians).
  bank: 0.04,
} as const;

// Half width of the river on each side: base + sum of amp sin(TAU d / length + phase + sidePhase side).
// Lengths must divide the period. The narrowest passage stays well outside the camera's lane.
export const RAPIDS_RIVER = {
  halfWidth: 14,
  widthAmplitude: [4, 1.8, 1.4, 0.8],
  widthLength: [640, 240, 96, 48],
  widthPhase: [1, 2.1, 1.3, 0.4],
  widthSidePhase: [0, 0, 2.4, -1.9],
  // The water mesh reaches this far under the banks.
  margin: 1.5,
  // Nothing solid may stand closer to the centerline than this.
  lane: 3.2,
} as const;

// The float: lateral drift, bobbing and roll, all smooth functions of wrapped clocks.
export const RAPIDS_CAMERA = {
  drift: 1.1,
  bob: 0.05,
  bobRapid: 0.07,
  roll: 0.016,
} as const;

export const RAPIDS_TERRAIN = {
  // Rows are snapped to the route at this spacing so the banks never swim.
  rowSpacing: 4,
  // Columns kept under the water, half a unit apart; the next one is the shoreline itself.
  shoreColumns: 3,
  outer: 300,
  // Height of the distant jungle wall, and the shore offsets between which it rises.
  hill: 30,
  wallNear: 26,
  wallFar: 120,
  // World size of one tile of the mycelium texture (must divide the period).
  veinTile: 48,
  // Heights of the two leaf canopies above the water.
  canopyLow: 15,
  canopyHigh: 27,
} as const;

export const RAPIDS_FLORA = {
  // Mushroom colonies stand between these shore offsets; giants further back.
  colonyNear: 1.2,
  colonyRange: 24,
  giantNear: 8,
  giantRange: 34,
  foliageRange: 26,
  // A trunk's buttress roots stay this far from the shoreline, and trunks stand over this range behind that.
  trunkNear: 6,
  trunkRange: 32,
  // Placement (mycelialRapidsLayout): clear space kept around giants and trunks and between colonies, the
  // least distance between two giants' stems, how many tall things may stand within the window along one
  // bank before a trunk is left out, and how many places are tried before something is left out of a lap.
  heroGap: 1,
  colonyGap: 1,
  giantSpacing: 18,
  crowdWindow: 18,
  crowdLimit: 2,
  placementTries: 24,
  // Root arches over the river: places per span, chance of one standing, how far its feet are from the
  // shoreline, and its apex height and thickness. The lowest underside stays far above the camera.
  archSpacing: 160,
  archChance: 0.72,
  archReach: 5,
  archApex: 7.5,
  archApexRange: 5.5,
  archThickness: 1,
  archThicknessRange: 0.6,
  archSink: 1.5,
  // Hanging vines never reach lower than this above the water.
  vineClearance: 3.6,
} as const;

export const RAPIDS_MOTION = {
  // The shared energy window: below the floor is silence, at the ceiling the fastest current.
  energyFloor: 0.04,
  energyCeiling: 0.72,
  // Share of raw energy mixed into smoothedEnergy before the followers.
  rawEnergyMix: 0.2,
  // Two cascaded followers (per second): energy -> drive -> speed. Release is slower, so the float coasts.
  driveAttack: 2.6,
  driveRelease: 1,
  speedResponse: 2.2,
  // World units per second in calm water. Drift is the floor while playing quietly.
  driftSpeed: 6.5,
  maxSpeed: 29,
  speedCurve: 1.45,
  // The current multiplies travel: calm stretches, plus this much more in full rapids, eased per second.
  calmCurrent: 0.78,
  rapidCurrent: 0.47,
  currentResponse: 1.2,
  // The water's surface patterns move downstream at this share of the camera's speed plus a base flow,
  // so the float overtakes them slowly when calm and skims over them at speed.
  waterShare: 0.6,
  waterBase: 2.5,
} as const;

// Decorative clocks count cycles and wrap at `wrap`. Shaders may only multiply them by multiples of
// 1 / wrap, which keeps every pattern seamless across the wrap.
export const RAPIDS_FLOW = {
  wrap: 16,
  defaultBpm: 144,
  minBpm: 70,
  maxBpm: 200,
  // Light flowing through spores, vines and gills: cycles per second at rest, extra at full drive.
  flow: 0.14,
  flowEnergy: 0.4,
  // Cycles of the water's flow map, with the extra at full drive and in a SURGE.
  wave: 0.3,
  waveEnergy: 0.45,
  waveSurge: 0.5,
  // Vegetation sway and the camera's drift.
  sway: 0.1,
  swayMids: 0.2,
  swaySurge: 0.3,
  // Pulses travelling through the mycelium.
  net: 0.16,
  netMids: 0.4,
  netSurge: 0.9,
  // Nebula and ribbon evolution.
  drift: 0.004,
  driftEnergy: 0.008,
} as const;

export const RAPIDS_SKY = {
  // Sizes of the baked wave and mycelium textures, and the slope the wave gradient channels can hold.
  waveSize: 256,
  veinSize: 512,
  gradientRange: 16,
  // Directions (azimuth, elevation) and angular radii of the galaxy and the planet.
  galaxy: [0.42, 0.5],
  galaxyRadius: 0.15,
  planet: [-0.36, 0.4],
  planetRadius: 0.17,
} as const;

export const RAPIDS_COLOR = {
  exposure: 1,
  // Palette position beside the camera at the start, and the distance for one trip around the palette along
  // the river (it must divide the pattern period).
  hueStart: 0.02,
  hueLength: 640,
  // Seconds for the palette to drift once around its loop at rest, the speed-up at full energy, and how far
  // sustained energy pushes the palette directly.
  hueDriftSeconds: 70,
  hueEnergyRate: 1.2,
  hueEnergyShift: 0.16,
  // CHROMA on: brightness at silence, rising to full with music energy.
  quietBrightness: 0.6,
  energyBrightness: 0.6,
  // CHROMA off keeps this much saturation and brightness, with no palette travel.
  restrainedSaturation: 0.3,
  restrainedBrightness: 0.7,
  // Share of the mycelium that stays awake in silence.
  restingNetwork: 0.12,
  // Mist colour, the glow where the river vanishes into it, and how thick the mist lies on the water.
  mist: [0.006, 0.008, 0.024],
  glow: [0.03, 0.16, 0.22],
  haze: 0.3,
  hazeSurge: 0.3,
  // Night sky reflected in open water.
  skyTint: [0.035, 0.02, 0.09],
  bloom: 0.55,
  bloomEnergy: 0.3,
  bloomThreshold: 0.75,
  // Radial colour fringe toward the frame edges, in screen fractions: at rest, at full energy, in a SURGE.
  fringe: 0.0012,
  fringeEnergy: 0.0018,
  fringeSurge: 0.004,
  // Per-second fade between the grayscale stopped look and full colour.
  playAttack: 3.2,
  playRelease: 4.5,
  stoppedBrightness: 0.9,
} as const;

export const RAPIDS_SURGE = {
  durationSeconds: 5,
  // The river gathers light for this long, then the network awakens.
  chargeSeconds: 0.6,
  coreDecaySeconds: 0.9,
  // Everything eases back to the ambient frame over the last part of the event.
  recoverySeconds: 1.6,
  // Three waves of light leave from behind the camera after the release and run downstream.
  waveDelays: [0, 0.45, 0.9],
  waveGains: [1, 0.75, 0.55],
  waveSpeed: 150,
  waveStart: -50,
  waveExit: 360,
  waveWidth: 22,
  // Units of travel a wave needs to reach one unit further into the jungle, so it spreads out from the river.
  spread: 0.5,
  // Extra travel speed and palette drift (multiplier) at the peak.
  speedBoost: 12,
  hueRate: 9,
  // CHROMA off keeps this fraction of the flare.
  restrained: 0.5,
} as const;
