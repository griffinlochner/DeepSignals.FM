import type { Page } from "@playwright/test";
import { test, expect } from "../support/test";
import { ENVIRONMENT_GROUPS, getShufflePool } from "../../src/app/environmentSelection";
import type { RuntimeTestSnapshot } from "../../src/app/runtimeTestBridge";
import { GALAXY, GALAXY_CAMERA, GALAXY_MOTION, GALAXY_SURGE } from "../../src/themes/spiral-galaxy/galaxyConfig";
import { createGalaxyState, galaxyFraming, updateGalaxyState } from "../../src/themes/spiral-galaxy/galaxyRuntime";
import { galaxySurgePhases } from "../../src/themes/spiral-galaxy/galaxySurge";

const playing = { isPlaying: true, motionEnabled: true, reducedMotion: false };
const paused = { ...playing, isPlaying: false };
const loud = { isActive: true, smoothedEnergy: 1 };
const quiet = { isActive: true, smoothedEnergy: 0 };
const { idleSpeed, maxSpeed } = GALAXY_MOTION;
type GalaxyState = ReturnType<typeof createGalaxyState>;

function advance(state: GalaxyState, seconds: number, snapshot = loud, controls = playing, fps = 60) {
  for (let frame = 0; frame < Math.round(seconds * fps); frame++) updateGalaxyState(state, 1 / fps, controls, snapshot);
}

test("Spiral Galaxy joins the visible 3D experiences and their shuffle pools", () => {
  expect(ENVIRONMENT_GROUPS.find((group) => group.groupName === "3D EXPERIENCES")!.environmentIds).toContain("spiral-galaxy");
  expect(ENVIRONMENT_GROUPS.flatMap((group) => group.environmentIds).filter((id) => id === "spiral-galaxy")).toHaveLength(1);
  expect(getShufflePool("shuffle-3d")).toContain("spiral-galaxy");
  expect(getShufflePool("shuffle-all")).toContain("spiral-galaxy");
  expect(getShufflePool("shuffle-depth")).not.toContain("spiral-galaxy");
});

test("Spiral Galaxy rotation eases between an idle floor and a bounded ceiling without snapping", () => {
  const state = createGalaxyState();
  advance(state, 30, quiet);
  expect(state.speed).toBeCloseTo(idleSpeed, 4);
  // A sudden wall of sound accelerates gradually: no frame takes more than a sliver of the speed range.
  let largestStep = 0;
  for (let frame = 0; frame < 600; frame++) {
    const before = state.speed;
    updateGalaxyState(state, 1 / 60, playing, loud);
    largestStep = Math.max(largestStep, state.speed - before);
  }
  expect(largestStep).toBeLessThan((maxSpeed - idleSpeed) * 0.012);
  advance(state, 30, loud);
  expect(state.speed).toBeCloseTo(maxSpeed, 3);
  expect(state.speed).toBeLessThanOrEqual(maxSpeed);
  // Silence is felt slowly, and the galaxy keeps turning at its idle pace.
  advance(state, 1, quiet);
  expect(state.speed).toBeGreaterThan(idleSpeed + (maxSpeed - idleSpeed) * 0.6);
  advance(state, 40, quiet);
  expect(state.speed).toBeCloseTo(idleSpeed, 3);
  expect(state.speed).toBeGreaterThan(0);
});

test("Spiral Galaxy freezes at once with MOTION off, glides to rest on pause and spins up smoothly", () => {
  const state = createGalaxyState();
  advance(state, 12, loud);
  const moving = state.speed;
  for (const frozen of [{ ...playing, motionEnabled: false }, { ...playing, reducedMotion: true }]) {
    const copy = { ...state };
    advance(copy, 2, loud, frozen);
    expect(copy.speed).toBe(0);
    expect([copy.rotation, copy.drift, copy.time, copy.hueTime]).toEqual([state.rotation, state.drift, state.time, state.hueTime]);
  }
  advance(state, 0.5, loud, paused);
  expect(state.speed).toBeGreaterThan(moving * 0.3);
  expect(state.speed).toBeLessThan(moving);
  advance(state, 10, loud, paused);
  expect(state.speed).toBe(0);
  const held = [state.rotation, state.drift, state.time, state.hueTime];
  advance(state, 5, loud, paused);
  expect([state.rotation, state.drift, state.time, state.hueTime]).toEqual(held);
  updateGalaxyState(state, 1 / 60, playing, loud);
  expect(state.speed).toBeGreaterThan(0);
  expect(state.speed).toBeLessThan(idleSpeed * 0.05);
});

test("Spiral Galaxy rotation is frame-rate independent and survives invalid input", () => {
  const slow = createGalaxyState();
  const fast = createGalaxyState();
  advance(slow, 12, loud, playing, 30);
  advance(fast, 12, loud, playing, 120);
  expect(slow.rotation).toBeGreaterThan(0.2);
  expect(slow.rotation).toBeCloseTo(fast.rotation, 1);
  const state = createGalaxyState();
  updateGalaxyState(state, Number.NaN, playing, { isActive: true, smoothedEnergy: Number.NaN });
  updateGalaxyState(state, 30, playing, { isActive: true, smoothedEnergy: Number.POSITIVE_INFINITY });
  updateGalaxyState(state, 1 / 60, playing, null);
  expect(Object.values(state).filter((value) => typeof value === "number").every(Number.isFinite)).toBe(true);
  expect(state.rotation).toBeLessThan(maxSpeed * 0.07);
});

// Arms the shared qualifier with quiet music, then triggers it with a rise.
function startSurge() {
  const state = createGalaxyState();
  advance(state, 3, { ...loud, smoothedEnergy: 0.2 });
  expect(state.surge.qualification.armed).toBe(true);
  advance(state, 0.1, loud);
  expect(state.surge.count).toBe(1);
  return state;
}

function surgeLevels(phases: ReturnType<typeof galaxySurgePhases>) {
  return [phases.charge, phases.flash, phases.beams, phases.filaments, phases.glow, ...phases.ringGains];
}

test("Spiral Galaxy SURGE charges before it releases, moves rings outward and recovers exactly, without steps", () => {
  expect(surgeLevels(galaxySurgePhases(0))).toEqual(new Array(8).fill(0));
  expect(surgeLevels(galaxySurgePhases(GALAXY_SURGE.durationSeconds))).toEqual(new Array(8).fill(0));
  expect(surgeLevels(galaxySurgePhases(Number.NaN))).toEqual(new Array(8).fill(0));
  // Anticipation: the core is well charged before any beam or ring exists.
  const charging = galaxySurgePhases(GALAXY_SURGE.chargeSeconds * 0.9);
  expect(charging.charge).toBeGreaterThan(0.6);
  expect([charging.beams, charging.flash, ...charging.ringGains]).toEqual([0, 0, 0, 0, 0]);
  const released = galaxySurgePhases(GALAXY_SURGE.chargeSeconds + 1);
  expect(released.beams).toBeGreaterThan(0.95);
  expect(released.filaments).toBeGreaterThan(0.95);
  let previous = surgeLevels(galaxySurgePhases(0));
  let largestStep = 0;
  const radii = [0, 0, 0];
  for (let age = 0; age <= GALAXY_SURGE.durationSeconds; age += 1 / 120) {
    const phases = galaxySurgePhases(age);
    const levels = surgeLevels(phases);
    levels.forEach((level, index) => { largestStep = Math.max(largestStep, Math.abs(level - previous[index])); });
    previous = levels;
    phases.rings.forEach((radius, ring) => {
      // Each front only ever travels outward while it is visible.
      if (phases.ringGains[ring] > 0) expect(radius).toBeGreaterThanOrEqual(radii[ring]);
      radii[ring] = phases.ringGains[ring] > 0 ? radius : 0;
    });
  }
  // The fastest change is the burst at the release; nothing appears or vanishes within a frame.
  expect(largestStep).toBeLessThan(0.13);
});

test("Spiral Galaxy SURGE uses shared qualification, never overlaps and leaves the rotation smooth", () => {
  const unarmed = createGalaxyState();
  advance(unarmed, 8, loud);
  expect(unarmed.surge.count).toBe(0);
  const state = startSurge();
  let largestStep = 0;
  let fastest = 0;
  for (let frame = 0; frame < GALAXY_SURGE.durationSeconds * 60 - 12; frame++) {
    // Dropping and rising again mid-event re-arms the qualifier but cannot restart the event.
    const before = state.speed;
    updateGalaxyState(state, 1 / 60, playing, frame > 60 && frame < 150 ? { ...loud, smoothedEnergy: 0.2 } : loud);
    largestStep = Math.max(largestStep, Math.abs(state.speed - before));
    fastest = Math.max(fastest, state.speed);
  }
  expect(state.surge.count).toBe(1);
  expect(state.surge.active).toBe(true);
  expect(largestStep).toBeLessThan((maxSpeed - idleSpeed) * 0.012);
  expect(fastest).toBeLessThanOrEqual(maxSpeed + GALAXY_SURGE.spinBoost);
  advance(state, 1, loud);
  expect(state.surge.active).toBe(false);
  expect(surgeLevels(state.surge.phases)).toEqual(new Array(8).fill(0));
  advance(state, 3, { ...loud, smoothedEnergy: 0.2 });
  advance(state, 0.1, loud);
  expect(state.surge.count).toBe(2);
});

test("Spiral Galaxy SURGE holds with MOTION off, glides to a hold on pause and resumes where it stopped", () => {
  const state = startSurge();
  advance(state, 1.2, loud);
  const age = state.surge.ageSeconds;
  const levels = surgeLevels(state.surge.phases);
  advance(state, 2, loud, { ...playing, motionEnabled: false });
  expect(state.surge.ageSeconds).toBe(age);
  expect(surgeLevels(state.surge.phases)).toEqual(levels);
  expect(state.surge.qualification.armed).toBe(false);
  advance(state, 12, loud, paused);
  const held = state.surge.ageSeconds;
  expect(held).toBeLessThan(GALAXY_SURGE.durationSeconds);
  advance(state, 5, loud, paused);
  expect(state.surge.ageSeconds).toBe(held);
  expect(state.surge.active).toBe(true);
  advance(state, GALAXY_SURGE.durationSeconds + 4, loud);
  expect(state.surge.active).toBe(false);
  expect(state.surge.count).toBe(1);
});

test("Spiral Galaxy framing keeps the disk dominant on wide and tall viewports", () => {
  for (const aspect of [21 / 9, 16 / 9, 4 / 3, 1, 390 / 844]) {
    const { distance, elevation, roll } = galaxyFraming(aspect);
    const halfHeight = distance * Math.tan(GALAXY_CAMERA.fov * Math.PI / 360);
    const minor = GALAXY.radius * Math.sin(elevation);
    const width = Math.hypot(GALAXY.radius * Math.cos(roll), minor * Math.sin(roll)) / (halfHeight * aspect);
    const height = Math.hypot(GALAXY.radius * Math.sin(roll), minor * Math.cos(roll)) / halfHeight;
    // The nominal disk spans at least four fifths of both axes and never dwarfs the viewport.
    expect(Math.min(width, height), `aspect ${aspect}`).toBeGreaterThan(0.8);
    expect(Math.max(width, height), `aspect ${aspect}`).toBeLessThan(1.75);
    // Oblique: neither face-on nor edge-on.
    expect(elevation).toBeGreaterThan(0.45);
    expect(elevation).toBeLessThan(0.9);
  }
});

async function runtime(page: Page): Promise<RuntimeTestSnapshot> {
  return page.evaluate(() => window.__DSFM_TEST__!);
}

// Luminance of a small copy of the canvas, read in rAF because the drawing buffer is not preserved.
async function luminance(page: Page) {
  return page.getByLabel("Spiral Galaxy canvas").evaluate((element) => new Promise<{ peak: number; lit: number; corner: number }>((resolve) => {
    requestAnimationFrame(() => {
      const sample = document.createElement("canvas");
      sample.width = 160;
      sample.height = 90;
      const context = sample.getContext("2d")!;
      context.drawImage(element as HTMLCanvasElement, 0, 0, sample.width, sample.height);
      const { data } = context.getImageData(0, 0, sample.width, sample.height);
      let peak = 0;
      let lit = 0;
      let corner = 0;
      for (let pixel = 0; pixel < data.length / 4; pixel++) {
        const value = 0.2126 * data[pixel * 4] + 0.7152 * data[pixel * 4 + 1] + 0.0722 * data[pixel * 4 + 2];
        peak = Math.max(peak, value);
        if (value > 24) lit += 1;
        if (pixel % sample.width >= 150 && pixel < sample.width * 8) corner += value / 80;
      }
      resolve({ peak, lit: lit / (data.length / 4), corner });
    });
  }));
}

test("Spiral Galaxy mounts one canvas, fills the scene, turns with the music and cleans up", async ({ page, pageErrors }, testInfo) => {
  test.setTimeout(90_000);
  await page.goto("/player/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  const selector = page.getByLabel("Visual environment");
  await expect(selector.locator('optgroup[label="3D EXPERIENCES"] option[value="spiral-galaxy"]')).toHaveText("Spiral Galaxy");
  await selector.selectOption("spiral-galaxy");
  await page.reload();
  await expect(selector).toHaveValue("spiral-galaxy");
  await expect(page.getByLabel("Spiral Galaxy canvas")).toHaveCount(1);
  await expect(page.locator(".player-shell__scene canvas")).toHaveCount(1);
  await expect(page.getByLabel("Motion", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("Toggle environment chroma effects")).toBeEnabled();
  await expect.poll(async () => (await runtime(page)).environment.renderFps, { timeout: 15_000 }).toBeGreaterThan(0);
  expect((await runtime(page)).environment.motionSpeed).toBe(0);

  // A bright nucleus, light across much of the frame and dark space in the far corner.
  const still = await luminance(page);
  expect(still.peak).toBeGreaterThan(190);
  expect(still.lit).toBeGreaterThan(0.3);
  expect(still.corner).toBeLessThan(40);
  await page.screenshot({
    path: testInfo.outputPath("spiral-galaxy-desktop.png"),
    style: '[aria-label="Spiral Galaxy controls"], .visual-feed-window { opacity: 0 !important; }',
  });

  await page.getByLabel("Signal source").selectOption("demo-psychedelic-experience");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(async () => (await runtime(page)).environment.motionSpeed ?? 0, { timeout: 20_000 })
    .toBeGreaterThan(idleSpeed);
  expect((await runtime(page)).environment.motionSpeed).toBeLessThanOrEqual(maxSpeed);
  await page.locator("label").filter({ hasText: /^Motion$/ }).click();
  await expect.poll(async () => (await runtime(page)).environment.motionSpeed).toBe(0);

  await selector.selectOption("minimal");
  await expect(page.getByLabel("Spiral Galaxy environment")).toHaveCount(0);
  await expect(page.locator(".player-shell__scene canvas")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
