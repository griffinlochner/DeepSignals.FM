import { RAPIDS, RAPIDS_FLORA, RAPIDS_PATH } from "./mycelialRapidsConfig";
import { rapidsCanopy, rapidsHalfWidth } from "./mycelialRapidsRuntime";

// Where the large scenery stands. The route's patterns repeat every period, which holds a whole number of
// spans ("laps"), so the world is a ring of laps and every recycled object has one fixed place along the
// river in each of them. Its side and distance from the shore used to be hashed in the shaders, where
// nothing knows about its neighbours. Here they are chosen on the CPU instead: each mushroom colony, giant
// mushroom and trunk is tested against everything already standing nearby and moved or left out if it
// would overlap. The result is a small table (slot x lap) that the vertex shaders read.

type Random = () => number;

const TAU = Math.PI * 2;
const SPAN = RAPIDS.depth + RAPIDS.behind;
export const RAPIDS_LAPS = RAPIDS.period / SPAN;
// Steepest sideways slope of the centerline. Scenery is sheared sideways by the bends, and the bends under
// a given lap differ every period, so two things `along` apart may be up to SHEAR * along closer across.
const SHEAR = RAPIDS_PATH.amplitude[0] * RAPIDS_PATH.frequency[0] + RAPIDS_PATH.amplitude[1] * RAPIDS_PATH.frequency[1];
const TRUNK_SEGMENTS = 6;

function lerp(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

function wrap(distance: number) {
  return ((distance % RAPIDS.period) + RAPIDS.period) % RAPIDS.period;
}

export type RapidsMushroom = {
  // Offsets from the colony's centre along the river and away from it, before the colony's scale.
  along: number;
  across: number;
  height: number;
  // Cap radius / height, and how domed the cap is (0 flat, 1 bell).
  ratio: number;
  dome: number;
  lean: number;
  hue: number;
  seed: number;
};

export type RapidsColony = {
  // Place in the span.
  base: number;
  giant: boolean;
  mushrooms: RapidsMushroom[];
  // Radius that holds every cap, the tallest member, and how far the centre must stand from the shoreline
  // so no low cap hangs over the water; all before the colony's scale.
  reach: number;
  tallest: number;
  setback: number;
};

export type RapidsTrunk = { base: number; radius: number; bend: number; seed: number };

// Dimensions of a mushroom at a scale. The mushroom vertex shader builds it from the same numbers.
export function rapidsMushroomShape(mushroom: Pick<RapidsMushroom, "height" | "ratio" | "dome" | "lean">, grow = 1) {
  const height = mushroom.height * grow;
  const capRadius = height * mushroom.ratio;
  const capHeight = Math.min(capRadius * (0.3 + 0.9 * mushroom.dome), 0.6 * height);
  const stemRadius = 0.05 * height + 0.07 * capRadius;
  return {
    height, capRadius, capHeight, stemRadius,
    // Height of the cap's rim, radius of the flared foot, how far the cap spreads with its rippling rim,
    // and how far the lean carries the top sideways.
    rim: height - capHeight,
    foot: 1.9 * stemRadius,
    spread: 1.1 * capRadius,
    sway: Math.abs(mushroom.lean) * height,
  };
}

// The least distance between two places that are `along` apart along the river and `across` apart across
// it, whatever the bends between them do.
export function rapidsSeparation(along: number, across: number) {
  return Math.hypot(along, Math.max(Math.abs(across) - SHEAR * Math.abs(along), 0));
}

// True when two mushrooms of one colony would touch: either the shorter one fits under the taller one's
// cap (clear of its foot), or their caps must stand apart.
function mushroomsTouch(a: RapidsMushroom, b: RapidsMushroom) {
  const gap = rapidsSeparation(a.along - b.along, a.across - b.across);
  const first = rapidsMushroomShape(a);
  const second = rapidsMushroomShape(b);
  const [tall, short] = first.height >= second.height ? [first, second] : [second, first];
  // The ground rises away from the water, so a neighbour further off needs more headroom.
  const tucked = short.height + 0.3 + 0.4 * gap < tall.rim;
  const room = tucked
    ? tall.foot + 0.3 * tall.sway + short.spread + short.sway + 0.1
    : first.spread + second.spread + first.sway + second.sway + 0.15;
  return gap < room;
}

function finishColony(base: number, giant: boolean, mushrooms: RapidsMushroom[]): RapidsColony {
  let reach = 0;
  let tallest = 0;
  let setback = 0;
  for (const mushroom of mushrooms) {
    const shape = rapidsMushroomShape(mushroom);
    reach = Math.max(reach, Math.hypot(mushroom.along, mushroom.across) + shape.spread + shape.sway);
    tallest = Math.max(tallest, shape.height);
    setback = Math.max(setback, 0.5 * shape.capRadius - mushroom.across);
  }
  return { base, giant, mushrooms, reach, tallest, setback };
}

// Colonies of one tall mushroom with smaller ones gathered around and under it, in order along the span,
// followed by the lone giants. Within a colony no two mushrooms intersect.
export function createRapidsColonies(count: number, giants: number, random: Random) {
  const palette = [0, 0.33, 0.5, 0.67, 0.83];
  const colonies: RapidsColony[] = [];
  for (let index = 0; index < count; index++) {
    const hue = palette[Math.floor(random() * palette.length)];
    const mushroom = (along: number, across: number, height: number): RapidsMushroom => ({
      along, across, height, ratio: lerp(0.32, 0.68, random()), dome: random(), lean: lerp(-0.2, 0.2, random()),
      hue: hue + lerp(-0.07, 0.07, random()), seed: random(),
    });
    const mushrooms = [mushroom(0, 0, lerp(2.4, 6.5, random()))];
    const around = rapidsMushroomShape(mushrooms[0]).spread + 2.4;
    const wanted = 2 + Math.floor(random() * 5);
    for (let member = 0; member < wanted; member++) {
      const candidate = mushroom(0, 0, lerp(0.35, 2.2, random() ** 1.5));
      for (let attempt = 0; attempt < 24; attempt++) {
        const angle = random() * TAU;
        const reach = lerp(0.4, around, random());
        candidate.along = Math.cos(angle) * reach;
        candidate.across = Math.sin(angle) * reach;
        if (mushrooms.some((other) => mushroomsTouch(candidate, other))) continue;
        mushrooms.push(candidate);
        break;
      }
    }
    colonies.push(finishColony((index + 0.2 + 0.6 * random()) * SPAN / count, false, mushrooms));
  }
  for (let giant = 0; giant < giants; giant++) {
    colonies.push(finishColony((giant + 0.15 + 0.7 * random()) * SPAN / giants, true, [{
      along: 0, across: 0, height: lerp(13, 30, random()), ratio: lerp(0.4, 0.58, random()), dome: lerp(0.1, 0.6, random()),
      lean: lerp(-0.1, 0.1, random()), hue: palette[Math.floor(random() * palette.length)], seed: random(),
    }]));
  }
  return colonies;
}

export function createRapidsTrunks(count: number, random: Random): RapidsTrunk[] {
  return Array.from({ length: count }, (_, index) => ({
    base: (index + random()) * SPAN / count,
    radius: lerp(0.9, 2.2, random()),
    // Share of its height that the top leans out toward the river.
    bend: lerp(-0.04, 0.2, random()),
    seed: random(),
  }));
}

// A trunk's centre offset from the shoreline and its radius at t (0 foot, 1 top), without the buttress.
export function rapidsTrunkAt(trunk: RapidsTrunk, shoreOffset: number, height: number, t: number) {
  return { offset: shoreOffset - trunk.bend * height * t * t, radius: trunk.radius * (1 - 0.72 * t) };
}

// An upright cylinder that something occupies. d: place along the route, l: signed distance from the
// centerline, low/high: heights above the ground it stands on.
// kind: arch, colony, a giant's stem or cap, a trunk's foot or the limb above it.
type Volume = { d: number; l: number; r: number; low: number; high: number; side: number; kind: "arch" | "colony" | "stem" | "cap" | "trunk" | "limb" };

function alongBetween(a: number, b: number) {
  const along = Math.abs(a - b);
  return Math.min(along, RAPIDS.period - along);
}

function volumesTouch(a: Volume, b: Volume, margin: number) {
  const along = alongBetween(a.d, b.d);
  const room = a.r + b.r + margin;
  if (along >= room) return false;
  // The river falls and the ground rolls between them, so heights only compare loosely.
  const rise = 1.5 + 0.08 * along;
  if (a.low > b.high + rise || b.low > a.high + rise) return false;
  return rapidsSeparation(along, a.l - b.l) < room;
}

// Where along the route an object with a place in the span stands in a lap. The shaders' lapOf is the inverse.
export function rapidsLayoutPlace(base: number, lap: number) {
  return wrap(base - RAPIDS.behind + lap * SPAN);
}

export type RapidsLayout = ReturnType<typeof createRapidsLayout>;

// One row of four floats per slot and lap: side, offset from the shoreline, scale (0 when the object is left
// out of that lap), and a trunk's height. Colonies take the first slots, in their order; trunks follow.
export function createRapidsLayout(colonies: readonly RapidsColony[], trunks: readonly RapidsTrunk[], random: Random) {
  const flora = RAPIDS_FLORA;
  const slots = colonies.length + trunks.length;
  const data = new Float32Array(slots * RAPIDS_LAPS * 4);
  const laps: Volume[][] = Array.from({ length: RAPIDS_LAPS }, () => []);
  const nearby = (lap: number) => [-1, 0, 1].flatMap((step) => laps[(lap + step + RAPIDS_LAPS) % RAPIDS_LAPS]);
  const write = (slot: number, lap: number, side: number, shoreOffset: number, scale: number, height: number) =>
    data.set([side, shoreOffset, scale, height], (lap * slots + slot) * 4);

  // The root arches keep their own ground: nothing large may stand at their feet or reach into their span.
  const archTop = flora.archApex + flora.archApexRange + flora.archThickness + flora.archThicknessRange;
  for (let lap = 0; lap < RAPIDS_LAPS; lap++) {
    for (let arch = 0; arch < SPAN / flora.archSpacing; arch++) {
      for (const along of [-8, 0, 8]) {
        const d = rapidsLayoutPlace((arch + 0.5) * flora.archSpacing + along, lap);
        const left = rapidsHalfWidth(d, -1) + flora.archReach;
        const right = rapidsHalfWidth(d, 1) + flora.archReach;
        for (const l of [-left, right]) laps[lap].push({ d, l, r: 6, low: -1, high: archTop, side: Math.sign(l), kind: "arch" });
        for (let l = -left + 6; l < right - 3; l += 6) laps[lap].push({ d, l, r: 6, low: 4, high: archTop, side: 0, kind: "arch" });
      }
    }
  }

  const colonyVolumes = (colony: RapidsColony, d: number, side: number, shoreOffset: number, grow: number): Volume[] => {
    const l = side * (rapidsHalfWidth(d, side) + shoreOffset);
    if (!colony.giant) return [{ d, l, r: colony.reach * grow, low: -1, high: colony.tallest * grow + 0.5, side, kind: "colony" }];
    const shape = rapidsMushroomShape(colony.mushrooms[0], grow);
    return [
      { d, l, r: shape.foot + shape.sway * (shape.rim / shape.height) ** 2, low: -1, high: shape.rim, side, kind: "stem" },
      { d, l, r: shape.spread + shape.sway, low: shape.rim - 0.5, high: shape.height + 0.5, side, kind: "cap" },
    ];
  };

  // Giants first, then colonies, then trunks, so the hero mushrooms get the best ground and the trunks fit
  // around them or stay away.
  for (const giants of [true, false]) {
    for (let lap = 0; lap < RAPIDS_LAPS; lap++) {
      colonies.forEach((colony, slot) => {
        if (colony.giant !== giants) return;
        const d = rapidsLayoutPlace(colony.base, lap);
        const grow = lerp(0.75, 1.25, random());
        const near = giants ? flora.giantNear : flora.colonyNear;
        const range = giants ? flora.giantRange : flora.colonyRange;
        const others = nearby(lap);
        for (let attempt = 0; attempt < flora.placementTries; attempt++) {
          const side = random() < 0.5 ? -1 : 1;
          const shoreOffset = Math.max(near + random() ** 2 * range, 0.6 + grow * colony.setback);
          const volumes = colonyVolumes(colony, d, side, shoreOffset, grow);
          // Giants also keep their stems well apart, however high their caps are.
          const crowded = giants && others.some((other) => other.kind === "stem"
            && rapidsSeparation(alongBetween(other.d, d), other.l - volumes[0].l) < flora.giantSpacing);
          if (crowded || volumes.some((volume) => others.some((other) => volumesTouch(volume, other, giants ? flora.heroGap : flora.colonyGap)))) continue;
          laps[lap].push(...volumes);
          write(slot, lap, side, shoreOffset, grow, 0);
          break;
        }
      });
    }
  }

  for (let lap = 0; lap < RAPIDS_LAPS; lap++) {
    trunks.forEach((trunk, index) => {
      const slot = colonies.length + index;
      const d = rapidsLayoutPlace(trunk.base, lap);
      // Tall where the canopy is dense, shorter in the clearings.
      const height = lerp(16, 46, rapidsCanopy(d)) * lerp(0.8, 1.2, random());
      const others = nearby(lap);
      // A trunk that is left out keeps a height, so its unused geometry stays well defined.
      write(slot, lap, 1, flora.trunkNear, 0, height);
      for (let attempt = 0; attempt < flora.placementTries; attempt++) {
        const side = random() < 0.5 ? -1 : 1;
        // The buttress roots stay off the shoreline, so the river's edge is left to the low growth.
        const shoreOffset = flora.trunkNear + 2.6 * trunk.radius + random() ** 1.2 * flora.trunkRange;
        const shore = rapidsHalfWidth(d, side);
        // No more than a few tall things side by side on one bank.
        let standing = 0;
        for (const other of others) {
          if ((other.kind === "stem" || other.kind === "trunk") && other.side === side && alongBetween(other.d, d) < flora.crowdWindow) standing++;
        }
        if (standing >= flora.crowdLimit) continue;
        const volumes: Volume[] = [];
        for (let segment = 0; segment < TRUNK_SEGMENTS; segment++) {
          const from = rapidsTrunkAt(trunk, shoreOffset, height, segment / TRUNK_SEGMENTS);
          const to = rapidsTrunkAt(trunk, shoreOffset, height, (segment + 1) / TRUNK_SEGMENTS);
          volumes.push({
            d,
            l: side * (shore + 0.5 * (from.offset + to.offset)),
            // Its fluted bark, the lean within the segment, the wander of the trunk, and the buttress at the foot.
            r: 1.12 * from.radius + 0.5 * Math.abs(from.offset - to.offset) + 0.03 * height * (segment + 1) / TRUNK_SEGMENTS
              + (segment === 0 ? 1.5 * trunk.radius : 0),
            low: height * segment / TRUNK_SEGMENTS - (segment === 0 ? 1 : 0.5),
            high: height * (segment + 1) / TRUNK_SEGMENTS,
            side, kind: segment === 0 ? "trunk" : "limb",
          });
        }
        if (volumes.some((volume) => others.some((other) => volumesTouch(volume, other, flora.heroGap)))) continue;
        laps[lap].push(...volumes);
        write(slot, lap, side, shoreOffset, 1, height);
        break;
      }
    });
  }
  return { data, slots, laps: RAPIDS_LAPS, trunkSlot: colonies.length };
}

// What the shaders read for a slot in a lap.
export function rapidsLayoutAt(layout: Pick<RapidsLayout, "data" | "slots">, slot: number, lap: number) {
  const offset = (lap * layout.slots + slot) * 4;
  return { side: layout.data[offset], shoreOffset: layout.data[offset + 1], scale: layout.data[offset + 2], height: layout.data[offset + 3] };
}
