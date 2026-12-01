// Tunable parameters for Psychedelic Tunnel. Distances are world units. The camera rides the tunnel's
// centerline at the origin, looking down -Z, and the vertex shaders place everything relative to it.

export const PSY_TUNNEL = {
  seed: 0x51a7c3e9,
  // Vertical field of view (degrees) on wide and tall viewports.
  fov: 76,
  tallFov: 96,
  tallAspect: 0.6,
  wideAspect: 1.2,
  near: 0.1,
  far: 420,
  radius: 9,
  // Length of tunnel drawn ahead of the camera and kept behind it. Their sum must be a multiple of ribSpacing.
  depth: 256,
  behind: 16,
  ribSpacing: 8,
  // Every pattern on the walls, ribs and ribbons repeats over this distance, so travel is wrapped here before
  // it reaches a shader. Pattern lengths in the shaders must divide it.
  period: 1920,
  // Four section styles take turns: lattice, chevron hexagon, fluted spiral, circuit octagon.
  sectionLength: 480,
  // Fraction of a section spent morphing out of and back into the plain round bore at each joint.
  morph: 0.12,
  // Fractions of depth at which wall detail and ribs start dissolving into the far glow.
  fogStart: 0.3,
  ribFogStart: 0.5,
  coreDepth: 250,
} as const;

// Centerline: x = a0 sin(k0 d + p0) + a1 sin(k1 d + p1), y = a2 sin(k2 d + p2) + a3 sin(k3 d + p3).
// Gentler than Signal Tunnel's route, so the vanishing point stays in view through most turns.
export const PSY_TUNNEL_PATH = {
  amplitude: [28, 8, 16, 5],
  frequency: [0.0045, 0.0095, 0.0052, 0.0115],
  phase: [0, 1.1, 0.7, 2.3],
  // The camera aims at the centerline this far ahead, which keeps the far end near the middle of the frame.
  lookAhead: 34,
  // Roll into the tightest turn (radians).
  bank: 0.07,
} as const;

export const PSY_TUNNEL_SHAPE = {
  // How far each polygonal section departs from the round bore (0 round, 1 sharp corners).
  hexagon: 0.8,
  octagon: 0.9,
  // Depth of the five flutes in the spiral section, as a fraction of the radius.
  flute: 0.05,
  // Twist of each section's cross-section in turns per unit: lattice, hexagon, fluted spiral, octagon.
  twist: [0, 1 / 1440, 1 / 480, -1 / 1920],
  // Breathing: swell of the whole bore at full bass, and a travelling swell at full drive.
  bassSwell: 0.035,
  waveSwell: 0.022,
  waveLength: 96,
  // Every fourth rib is a deeper double ring carrying the node lights.
  majorRibEvery: 4,
  majorRibInner: 0.85,
  minorRibInner: 0.915,
  nodeSize: 0.27,
  // Half-width (units) of the glowing gate band at each section joint.
  gateWidth: 5,
} as const;

export const PSY_TUNNEL_MOTION = {
  // Energy below the floor is silence; at the ceiling the scene reaches maxSpeed. Signal Tunnel's window.
  energyFloor: 0.04,
  energyCeiling: 0.72,
  // Share of raw energy mixed into smoothedEnergy before the followers: a little liveliness, no beat snapping.
  rawEnergyMix: 0.25,
  // Two cascaded followers (per second): energy -> drive -> speed. Release is slower, so the ride coasts down.
  driveAttack: 3.4,
  driveRelease: 1.3,
  speedResponse: 3,
  // World units per second. Cruise is the floor while playing quietly.
  cruiseSpeed: 7,
  maxSpeed: 74,
  // Exponent of speed -> velocity: above 1 saves the top speed for sustained energy.
  speedCurve: 1.5,
} as const;

// The decorative clocks count cycles and wrap at `wrap`. Shaders may only multiply them by multiples of
// 1 / wrap, which keeps every pattern seamless across the wrap.
export const PSY_TUNNEL_FLOW = {
  wrap: 16,
  // Tempo of the light sequences when the source does not report one.
  defaultBpm: 144,
  minBpm: 70,
  maxBpm: 200,
  // Energy bands sweep toward the camera: units per second at rest and the extra at full drive.
  bandSpeed: 12,
  bandSpeedEnergy: 44,
  bandLength: 160,
  // Turns per second of the helices and the spiral section at rest, and the extra at full drive.
  spin: 0.035,
  spinEnergy: 0.16,
  // Cycles per second of the slow colour wash.
  drift: 0.02,
  // Units per second of the slowest signal tracers that outrun the camera; the fastest are twice this.
  runnerSpeed: 90,
} as const;

export type PsyTunnelRibbon = {
  // 0: triple helix near the ribs, 1: double helix around the axis.
  family: 0 | 1;
  // Fraction of the tunnel radius.
  radius: number;
  // Whole turns per pattern period; the sign is the winding direction.
  turns: number;
  // Fraction of a turn.
  phase: number;
  // Half width in units.
  width: number;
  // Palette offset from the wall beside it.
  hue: number;
  // Multiple of the shared spin clock.
  spin: number;
  // Dropped on compact devices.
  detail?: boolean;
};

export const PSY_TUNNEL_RIBBONS: readonly PsyTunnelRibbon[] = [
  { family: 0, radius: 0.8, turns: 16, phase: 0, width: 0.24, hue: 0.25, spin: 1 },
  { family: 0, radius: 0.8, turns: 16, phase: 1 / 3, width: 0.24, hue: 0.375, spin: 1 },
  { family: 0, radius: 0.8, turns: 16, phase: 2 / 3, width: 0.24, hue: 0.5, spin: 1 },
  { family: 1, radius: 0.46, turns: -24, phase: 0, width: 0.38, hue: 0.56, spin: -1.5 },
  { family: 1, radius: 0.46, turns: -24, phase: 0.5, width: 0.38, hue: 0.69, spin: -1.5 },
  { family: 0, radius: 0.72, turns: -16, phase: 1 / 6, width: 0.13, hue: 0.06, spin: -0.5, detail: true },
  { family: 0, radius: 0.72, turns: -16, phase: 4 / 6, width: 0.13, hue: 0.06, spin: -0.5, detail: true },
];

export const PSY_TUNNEL_RIBBON_ROUTE = {
  // The two helix families take turns along this distance (it must divide the pattern period).
  length: 960,
  // Center and half-width of each family's stretch, as fractions of the route.
  outerCenter: 0.3,
  outerHalf: 0.2,
  innerCenter: 0.78,
  innerHalf: 0.14,
  // Ribbons fade in over this range ahead of the camera, so nothing sweeps across the lens.
  nearStart: 3,
  nearFull: 22,
} as const;

export const PSY_TUNNEL_TRACERS = {
  // Fraction of the tunnel radius.
  innerRadius: 0.5,
  outerRadius: 0.95,
  // Share of tracers that are signals outrunning the camera; the rest are sparks hanging in the bore.
  runnerShare: 0.3,
  // Seconds of travel smeared into each spark.
  exposure: 0.035,
} as const;

export const PSY_TUNNEL_COLOR = {
  exposure: 1,
  // Palette position of the wall beside the camera at the start, and the distance for one trip around the
  // palette along the wall (it must divide the pattern period).
  hueStart: 0.16,
  hueLength: 640,
  // Seconds of travel for the palette to drift once around its loop at rest, and the speed-up at full energy.
  hueDriftSeconds: 90,
  hueEnergyRate: 1.4,
  wallBase: 0.009,
  wallFill: 0.3,
  wallLines: 0.6,
  wallSparks: 1.1,
  wallBands: 1.3,
  gateIntensity: 1.1,
  ribIntensity: 1.5,
  nodeIntensity: 3.2,
  ribbonIntensity: 0.9,
  tracerIntensity: 1.3,
  coreIntensity: 2.6,
  hazeIntensity: 0.3,
  // CHROMA on: brightness and saturation at silence, rising to full with music energy.
  quietBrightness: 0.68,
  energyBrightness: 0.5,
  quietSaturation: 0.92,
  // CHROMA off keeps this much of the authored saturation and brightness, with no palette travel.
  restrainedSaturation: 0.3,
  restrainedBrightness: 0.7,
  restrainedActivity: 0.3,
  bloom: 0.42,
  bloomEnergy: 0.3,
  bloomThreshold: 0.75,
  // Radial colour fringe toward the frame edges, in screen fractions: at rest, at full energy, in a SURGE.
  fringe: 0.002,
  fringeEnergy: 0.003,
  fringeSurge: 0.012,
  // Per-second fade between the grayscale stopped look and full colour.
  playAttack: 3.2,
  playRelease: 4.5,
  stoppedBrightness: 0.9,
} as const;

export const PSY_TUNNEL_SURGE = {
  durationSeconds: 3.6,
  // The far core builds for this long, then releases the wavefronts.
  chargeSeconds: 0.45,
  coreDecaySeconds: 0.5,
  // Everything eases back to the ambient frame over the last part of the event.
  recoverySeconds: 1.3,
  // Three wavefronts leave the far end this long after the release and race toward the camera.
  waveDelays: [0, 0.3, 0.6],
  waveGains: [1, 0.8, 0.62],
  // Units per second relative to the camera, and where each front starts and ends (units ahead).
  waveSpeed: 190,
  waveStart: 270,
  waveExit: -30,
  waveWidth: 16,
  // How strongly a passing front lights the walls and the ribs.
  wallFlare: 2.2,
  ribFlare: 3,
  // Extra travel speed, turns per second of helix spin and palette drift (multiplier) at the peak.
  speedBoost: 30,
  spinBoost: 0.3,
  hueRate: 14,
  // CHROMA off keeps this fraction of the flare.
  restrained: 0.5,
} as const;
