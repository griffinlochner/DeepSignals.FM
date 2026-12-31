import { test, expect } from "../support/test";
import type { Page } from "@playwright/test";

const SOURCE_ID = "demo-psychedelic-experience";
type Snapshot = {
  playback: string;
  controls: { chroma: boolean; motion: boolean; volume: number };
  environment: {
    motionTargetSpeed: number | null;
    motionSpeed: number | null;
    surgeCount: number;
    lastSurgeAt: number | null;
  };
};

async function runtime(page: Page) {
  return page.evaluate(
    () => (window as Window & { __DSFM_TEST__?: Snapshot }).__DSFM_TEST__,
  ) as Promise<Snapshot>;
}

async function startRace(page: Page) {
  await page.goto("/player/");
  await page.getByLabel("Signal source").selectOption(SOURCE_ID);
  await page.getByLabel("Visual environment").selectOption("neon-hyper-racer");
  await expect(page.getByLabel("Seek playback")).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(async () => (await runtime(page)).playback, { timeout: 15_000 })
    .toBe("playing");
  await expect
    .poll(async () => (await runtime(page)).controls.volume, { timeout: 5_000 })
    .toBeGreaterThan(0.9);
  await expect
    .poll(async () => (await runtime(page)).environment.motionSpeed ?? 0, {
      timeout: 15_000,
    })
    .toBeGreaterThan(0);
}

async function peakReferenceTarget(page: Page) {
  const seek = page.getByLabel("Seek playback");
  await seek.fill("43");
  // Replay the same passage at each volume. Allow one second for the seek
  // and audio analysis to settle, then compare peaks across transient dips.
  let peak = 0;
  await expect
    .poll(async () => {
      const time = Number(await seek.inputValue());
      if (time >= 44 && time < 45) {
        peak = Math.max(peak, (await runtime(page)).environment.motionTargetSpeed ?? 0);
      }
      return time;
    }, { intervals: [50], timeout: 5_000 })
    .toBeGreaterThanOrEqual(45);
  expect(peak).toBeGreaterThan(0);
  return peak;
}

test.describe("Race volume contracts", () => {
  test("volume zero stops presented travel without changing CHROMA or MOTION", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await startRace(page);
    const volume = page.getByRole("slider", { name: "Volume" });
    const chroma = page.getByLabel("Toggle environment chroma effects");
    const motion = page.getByLabel("Motion");
    const initialChroma = await chroma.isChecked();
    const initialMotion = await motion.isChecked();

    await volume.fill("0");
    await expect
      .poll(async () => (await runtime(page)).controls.volume, {
        timeout: 5_000,
      })
      .toBe(0);
    await expect
      .poll(async () => (await runtime(page)).environment.motionTargetSpeed, {
        timeout: 5_000,
      })
      .toBe(0);
    // Sample between FPS-only reports, which omit speed. A missing value
    // must never count as stopped travel.
    await expect
      .poll(async () => (await runtime(page)).environment.motionSpeed ?? Infinity, {
        intervals: [50], timeout: 5_000,
      })
      .toBeLessThan(1);
    await expect(chroma).toBeChecked({ checked: initialChroma });
    await expect(motion).toBeChecked({ checked: initialMotion });
  });

  test("a small volume increase from zero stays below normal speed and does not spike", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await startRace(page);
    const volume = page.getByRole("slider", { name: "Volume" });
    const normalTarget = await peakReferenceTarget(page);

    await volume.fill("0");
    await expect
      .poll(async () => (await runtime(page)).environment.motionTargetSpeed, {
        timeout: 5_000,
      })
      .toBe(0);
    await volume.fill("0.15");
    const smallTarget = await peakReferenceTarget(page);
    expect(smallTarget).toBeLessThan(normalTarget);
    expect(smallTarget).toBeLessThan(99);
    await expect(
      page.getByLabel("Toggle environment chroma effects"),
    ).toBeChecked();
    await expect(page.getByLabel("Motion")).toBeChecked();
  });
});

test("qualified SURGE increments the real Race event count during local demo playback", async ({
  page,
}) => {
  test.setTimeout(70_000);
  await startRace(page);
  const before = (await runtime(page)).environment.surgeCount;
  await expect
    .poll(async () => (await runtime(page)).environment.surgeCount, {
      timeout: 45_000,
    })
    .toBeGreaterThan(before);
});
