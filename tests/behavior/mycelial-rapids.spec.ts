import { test, expect } from "../support/test";
import { ENVIRONMENT_GROUPS, getShufflePool } from "../../src/app/environmentSelection";
import {
  RAPIDS, RAPIDS_CAMERA, RAPIDS_FLORA, RAPIDS_MOTION, RAPIDS_PATH, RAPIDS_RIVER, RAPIDS_SURGE,
} from "../../src/themes/mycelial-rapids/mycelialRapidsConfig";
import {
  createRapidsColonies, createRapidsLayout, createRapidsTrunks, rapidsLayoutAt, rapidsLayoutPlace, rapidsMushroomShape,
  rapidsSeparation, rapidsTrunkAt, RAPIDS_LAPS,
} from "../../src/themes/mycelial-rapids/mycelialRapidsLayout";
import {
  createRapidsRandom, createRapidsState, rapidsArchUnderside, rapidsBank, rapidsCameraAim, rapidsCameraOffset, rapidsDescent,
  rapidsHalfWidth, rapidsPathOffset, rapidsQuality, rapidsRapid, updateRapidsState, type RapidsAudio, type RapidsState,
} from "../../src/themes/mycelial-rapids/mycelialRapidsRuntime";
import { rapidsSurgePhases } from "../../src/themes/mycelial-rapids/mycelialRapidsSurge";

const playing = { isPlaying: true, motionEnabled: true, reducedMotion: false };
const paused = { ...playing, isPlaying: false };
const loud = { isActive: true, smoothedEnergy: 1 };
const quiet = { isActive: true, smoothedEnergy: 0 };
const { driftSpeed, maxSpeed, calmCurrent, rapidCurrent } = RAPIDS_MOTION;

function advance(state: RapidsState, seconds: number, snapshot: RapidsAudio = loud, controls = playing, fps = 60) {
  for (let frame = 0; frame < Math.round(seconds * fps); frame++) updateRapidsState(state, 1 / fps, controls, snapshot);
}

// Every clock and envelope that moves or lights something on screen.
function journey(state: RapidsState) {
  return [state.travel, state.water, state.beat, state.flow, state.wave, state.sway, state.net, state.drift, state.hue,
    state.drive, state.speed, state.current, state.bass, state.mids, state.pulse, state.sparkle, state.awake,
    state.surge.ageSeconds, ...state.surge.phases.fronts];
}

test("Mycelial Rapids follows Fractal Frost in the 3D experiences and their shuffle pools", () => {
  const experiences = ENVIRONMENT_GROUPS.find((group) => group.groupName === "3D EXPERIENCES")!.environmentIds;
  expect(experiences.indexOf("mycelial-rapids")).toBe(experiences.indexOf("fractal-frost") + 1);
  expect(ENVIRONMENT_GROUPS.flatMap((group) => group.environmentIds).filter((id) => id === "mycelial-rapids")).toHaveLength(1);
  expect(getShufflePool("shuffle-3d")).toContain("mycelial-rapids");
  expect(getShufflePool("shuffle-all")).toContain("mycelial-rapids");
  expect(getShufflePool("shuffle-depth")).not.toContain("mycelial-rapids");
});

test("Mycelial Rapids floats the camera down a river that only runs downhill, clear of banks, arches and vines", () => {
  const point = { x: 0, y: 0, z: 0 };
  for (let travel = 0; travel < 40_000; travel += 37.3) {
    // The water and the camera come from the same centerline, so the surface under the camera is always
    // exactly one eye height below it.
    rapidsPathOffset(travel, 0, point);
    expect(Math.hypot(point.x, point.y)).toBeLessThan(1e-9);
    expect(rapidsDescent(travel)).toBeGreaterThanOrEqual(0);
    // Downstream the river never climbs back toward the eye, and it falls in dips and shallow cascades only.
    let above = 0;
    for (const ahead of [2, 6, 12, 24, 48]) {
      const drop = rapidsPathOffset(travel, ahead, point).y;
      expect(drop).toBeLessThanOrEqual(above + 1e-9);
      expect(drop).toBeGreaterThan(-0.08 * ahead - 2 * RAPIDS_PATH.cascadeDrop);
      expect(Math.abs(point.x)).toBeLessThan(0.45 * ahead);
      above = drop;
    }
    rapidsCameraAim(travel, point);
    expect(Math.abs(Math.atan2(point.x, -point.z))).toBeLessThan(0.42);
    expect(Math.abs(Math.atan2(point.y, -point.z))).toBeLessThan(0.1);
    expect(Math.abs(rapidsBank(travel))).toBeLessThanOrEqual(RAPIDS_PATH.bank + 1e-9);
  }

  // The float's drift and bob keep it inside its lane and above the tallest swell.
  const adrift = { x: 0, y: 0, roll: 0 };
  let widestDrift = 0;
  for (let clock = 0; clock < 16; clock += 0.05) {
    rapidsCameraOffset({ sway: clock, wave: (clock * 7) % 16, current: 1 }, adrift);
    widestDrift = Math.max(widestDrift, Math.abs(adrift.x));
    expect(RAPIDS.eyeHeight - Math.abs(adrift.y)).toBeGreaterThan(1);
    expect(Math.abs(adrift.roll)).toBeLessThanOrEqual(RAPIDS_CAMERA.roll);
  }
  expect(widestDrift).toBeLessThanOrEqual(RAPIDS_CAMERA.drift + 1e-9);
  expect(RAPIDS_CAMERA.drift + 1).toBeLessThan(RAPIDS_RIVER.lane);

  // Over one whole pattern period: the narrowest passage leaves the lane clear on both sides, the lowest
  // and thickest arch stays far overhead, and there are both calm stretches and full rapids.
  const lowest = RAPIDS_FLORA.archApex;
  const thickest = RAPIDS_FLORA.archThickness + RAPIDS_FLORA.archThicknessRange;
  let calmest = 1;
  let wildest = 0;
  for (let distance = 0; distance < RAPIDS.period; distance += 4) {
    const left = rapidsHalfWidth(distance, -1);
    const right = rapidsHalfWidth(distance, 1);
    expect(Math.min(left, right)).toBeGreaterThan(RAPIDS_RIVER.lane + 2);
    for (const across of [-RAPIDS_RIVER.lane, 0, RAPIDS_RIVER.lane]) {
      expect(rapidsArchUnderside(across, lowest, thickest, left, right)).toBeGreaterThan(RAPIDS.eyeHeight + 2);
    }
    calmest = Math.min(calmest, rapidsRapid(distance));
    wildest = Math.max(wildest, rapidsRapid(distance));
  }
  expect(calmest).toBe(0);
  expect(wildest).toBeGreaterThan(0.95);
  expect(RAPIDS_FLORA.vineClearance).toBeGreaterThan(RAPIDS.eyeHeight + 1.5);
});

test("Mycelial Rapids keeps mushrooms and trunks from overlapping in every lap without thinning the jungle", () => {
  const quality = rapidsQuality(1920, 1080, 1, false);
  const random = createRapidsRandom(RAPIDS.seed);
  const colonies = createRapidsColonies(quality.colonies, quality.giants, random);
  const trunks = createRapidsTrunks(quality.trunks, random);
  const layout = createRapidsLayout(colonies, trunks, random);
  const alongBetween = (a: number, b: number) => Math.min(Math.abs(a - b), RAPIDS.period - Math.abs(a - b));

  // Inside a colony a mushroom either stands under a taller neighbour's cap, clear of its foot, or their
  // caps stand apart.
  for (const { mushrooms } of colonies) {
    for (let a = 0; a < mushrooms.length; a++) {
      for (let b = a + 1; b < mushrooms.length; b++) {
        const gap = rapidsSeparation(mushrooms[a].along - mushrooms[b].along, mushrooms[a].across - mushrooms[b].across);
        const shapes = [rapidsMushroomShape(mushrooms[a]), rapidsMushroomShape(mushrooms[b])].sort((x, y) => y.height - x.height);
        const room = shapes[1].height < shapes[0].rim ? shapes[0].foot + shapes[1].capRadius : shapes[0].capRadius + shapes[1].capRadius;
        expect(gap).toBeGreaterThanOrEqual(room);
      }
    }
  }

  // The cap of every giant and of every colony's tallest mushroom, in every lap.
  const caps: { d: number; l: number; giant: boolean; shape: ReturnType<typeof rapidsMushroomShape> }[] = [];
  let standingTrunks = 0;
  for (let lap = 0; lap < RAPIDS_LAPS; lap++) {
    colonies.forEach((colony, slot) => {
      const at = rapidsLayoutAt(layout, slot, lap);
      if (at.scale === 0) return;
      const d = rapidsLayoutPlace(colony.base, lap);
      caps.push({ d, l: at.side * (rapidsHalfWidth(d, at.side) + at.shoreOffset), giant: colony.giant, shape: rapidsMushroomShape(colony.mushrooms[0], at.scale) });
    });
  }
  const giants = caps.filter((cap) => cap.giant);
  for (let a = 0; a < giants.length; a++) {
    for (let b = a + 1; b < giants.length; b++) {
      const gap = rapidsSeparation(alongBetween(giants[a].d, giants[b].d), giants[a].l - giants[b].l);
      expect(gap).toBeGreaterThanOrEqual(RAPIDS_FLORA.giantSpacing);
    }
  }

  // No trunk passes through a cap: wherever a trunk is level with a cap, it stands outside it. Trunks also
  // keep their buttress roots back from the shoreline.
  for (let lap = 0; lap < RAPIDS_LAPS; lap++) {
    trunks.forEach((trunk, index) => {
      const at = rapidsLayoutAt(layout, layout.trunkSlot + index, lap);
      if (at.scale === 0) return;
      standingTrunks++;
      expect(at.shoreOffset - 2.62 * trunk.radius).toBeGreaterThan(RAPIDS_FLORA.trunkNear - 0.1);
      const d = rapidsLayoutPlace(trunk.base, lap);
      const shore = rapidsHalfWidth(d, at.side);
      const near = caps.filter((cap) => alongBetween(cap.d, d) < 40);
      for (let step = 0; step <= 16; step++) {
        const { offset, radius } = rapidsTrunkAt(trunk, at.shoreOffset, at.height, step / 16);
        const height = at.height * step / 16;
        for (const cap of near) {
          if (height < cap.shape.rim - 0.5 || height > cap.shape.height + 0.5) continue;
          const gap = rapidsSeparation(alongBetween(cap.d, d), cap.l - at.side * (shore + offset));
          expect(gap).toBeGreaterThan(cap.shape.capRadius + radius);
        }
      }
    });
  }

  // Leaving things out is the exception: the jungle stays full.
  expect(giants.length).toBe(quality.giants * RAPIDS_LAPS);
  expect(caps.length - giants.length).toBeGreaterThan(0.8 * quality.colonies * RAPIDS_LAPS);
  expect(standingTrunks).toBeGreaterThan(0.7 * quality.trunks * RAPIDS_LAPS);
});

test("Mycelial Rapids eases between drifting and its fastest current without snapping, and kicks never move it", () => {
  const state = createRapidsState();
  advance(state, 10, quiet);
  expect(state.velocity).toBeGreaterThanOrEqual(driftSpeed * calmCurrent - 1e-6);
  expect(state.velocity).toBeLessThanOrEqual(driftSpeed * (calmCurrent + rapidCurrent) + 1e-6);
  // A sudden wall of sound (which also launches a SURGE), cascades underfoot and a sudden silence all
  // change speed by a sliver of the range per frame.
  let largestStep = 0;
  for (const snapshot of [{ ...loud, kickPulse: 1 }, quiet]) {
    for (let frame = 0; frame < 900; frame++) {
      const before = state.velocity;
      updateRapidsState(state, 1 / 60, playing, snapshot);
      largestStep = Math.max(largestStep, Math.abs(state.velocity - before));
    }
    expect(state.velocity).toBeLessThanOrEqual(maxSpeed * (calmCurrent + rapidCurrent) + RAPIDS_SURGE.speedBoost);
  }
  expect(state.velocity).toBeLessThanOrEqual(driftSpeed * (calmCurrent + rapidCurrent) + 0.1);
  expect(largestStep).toBeLessThan((maxSpeed - driftSpeed) * 0.04);

  // The water's surface runs downstream past the banks, but more slowly than the float it carries.
  const carried = createRapidsState();
  advance(carried, 6, loud);
  expect(carried.water).toBeGreaterThan(0);
  expect(carried.water).toBeLessThan(carried.travel);

  const steady = createRapidsState();
  const kicked = createRapidsState();
  for (let frame = 0; frame < 600; frame++) {
    updateRapidsState(steady, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: 0 });
    updateRapidsState(kicked, 1 / 60, playing, { isActive: true, smoothedEnergy: 0.4, kickPulse: frame % 26 < 3 ? 1 : 0 });
  }
  expect(kicked.travel).toBe(steady.travel);
  expect(kicked.pulse).toBeGreaterThan(steady.pulse);

  const invalid = createRapidsState();
  updateRapidsState(invalid, Number.NaN, playing, { isActive: true, smoothedEnergy: Number.NaN });
  updateRapidsState(invalid, 30, playing, { isActive: true, smoothedEnergy: Number.POSITIVE_INFINITY, energy: Number.NaN });
  updateRapidsState(invalid, 1 / 60, playing, null);
  expect(journey(invalid).every(Number.isFinite)).toBe(true);
  expect(invalid.travel).toBeLessThan(maxSpeed * 0.07);
});

test("Mycelial Rapids holds a still frame on pause and MOTION off, in grayscale only while stopped", () => {
  const state = createRapidsState();
  expect(state.color).toBe(0);
  advance(state, 8, { ...loud, bass: 0.8, mids: 0.5, highs: 0.6, kickPulse: 0.6 });
  expect(state.color).toBe(1);
  expect(state.awake).toBeGreaterThan(0.9);
  const moving = state.velocity;
  const held = journey(state);
  const adrift = rapidsCameraOffset(state, { x: 0, y: 0, roll: 0 });
  for (const frozen of [{ ...playing, motionEnabled: false }, { ...playing, reducedMotion: true }]) {
    advance(state, 3, { ...quiet, bass: 0.1, kickPulse: 1 }, frozen);
    expect(state.velocity).toBe(0);
    expect(journey(state)).toEqual(held);
    // MOTION off is not stopped playback: the scene keeps its color and its glow still follows the music.
    expect(state.color).toBe(1);
    expect(state.glow).toBeLessThan(0.2);
  }
  const glow = state.glow;
  advance(state, 3, loud, paused);
  expect(state.velocity).toBe(0);
  expect(journey(state)).toEqual(held);
  // The float's drift, bob and roll are functions of the held clocks, so the camera holds too.
  expect(rapidsCameraOffset(state, { x: 0, y: 0, roll: 0 })).toEqual(adrift);
  expect(state.glow).toBe(glow);
  expect(state.color).toBe(0);
  // Playing again continues the same journey and brings the color back.
  updateRapidsState(state, 1 / 60, playing, loud);
  expect(state.velocity).toBeCloseTo(moving, 0);
  expect(state.travel).toBeGreaterThan(held[0]);
  advance(state, 3, loud);
  expect(state.color).toBe(1);
});

test("Mycelial Rapids SURGE uses shared qualification, awakens the network downstream, never overlaps and fully recovers", () => {
  const state = createRapidsState();
  advance(state, 2, loud);
  // Sustained energy alone never arms the shared qualifier.
  expect(state.surge.count).toBe(0);
  advance(state, 1, quiet);
  expect(state.surge.qualification.armed).toBe(true);
  advance(state, 0.1, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(true);

  advance(state, 1.4, loud);
  expect(state.surge.phases.awaken).toBeGreaterThan(0.9);
  expect(state.velocity).toBeGreaterThan(driftSpeed * calmCurrent + RAPIDS_SURGE.speedBoost * 0.8);
  expect(Math.max(...state.surge.phases.frontGains)).toBeGreaterThan(0.3);
  const age = state.surge.ageSeconds;
  const fronts = [...state.surge.phases.fronts];
  for (const frozen of [paused, { ...playing, motionEnabled: false }]) {
    advance(state, 2, loud, frozen);
    expect(state.surge.ageSeconds).toBe(age);
    expect(state.surge.phases.fronts).toEqual(fronts);
  }

  // A drop and a second rise during the event do not start another one.
  advance(state, 0.6, quiet);
  advance(state, 1.2, loud);
  advance(state, RAPIDS_SURGE.durationSeconds, loud);
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(false);
  const { charge, awaken, boost, frontGains } = state.surge.phases;
  expect([charge, awaken, boost, ...frontGains]).toEqual([0, 0, 0, 0, 0, 0]);

  // Each layer is a pure function of event age: the waves leave from behind the camera one after another
  // and run downstream.
  const early = rapidsSurgePhases(RAPIDS_SURGE.chargeSeconds + 0.3);
  const later = rapidsSurgePhases(RAPIDS_SURGE.chargeSeconds + 1.2);
  expect(early.fronts[0]).toBeGreaterThan(RAPIDS_SURGE.waveStart);
  expect(later.fronts[0]).toBeGreaterThan(early.fronts[0]);
  expect(later.fronts[0]).toBeGreaterThan(later.fronts[1]);
  expect(later.fronts[1]).toBeGreaterThan(later.fronts[2]);
  for (const edge of [0, RAPIDS_SURGE.durationSeconds]) {
    const rest = rapidsSurgePhases(edge);
    expect([rest.charge, rest.awaken, rest.boost, ...rest.frontGains]).toEqual([0, 0, 0, 0, 0, 0]);
  }
});
