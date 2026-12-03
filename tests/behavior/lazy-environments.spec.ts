import { test, expect } from "../support/test";
import { instrumentAudio, readAudio } from "../support/audioProbe";

const API = "https://a6.asurahosting.com/api/nowplaying/764";
const STREAM = "https://a6.asurahosting.com:7530/radio.mp3";
const TUNNEL_CHUNK = "**/assets/SignalTunnelTheme-*.js";

test.beforeEach(async ({ page }) => {
  await instrumentAudio(page);
  await page.addInitScript(() => {
    localStorage.setItem("deepsignals.player.preferences.v3", JSON.stringify({
      selectedThemeId: "signal-gradient",
      selectedAudioSourceId: "deepsignals-psytrance",
    }));
  });
  await page.route(API, (route) => route.fulfill({
    json: { is_online: true, now_playing: { song: { title: "Test", artist: "Artist" } } },
  }));
  await page.route(`${STREAM}*`, (route) => route.fulfill({
    path: "public\\audio\\demo\\illustrator-psychedelic-experience.mp3",
    headers: { "Access-Control-Allow-Origin": "*" },
  }));
});

test("late scene loading cannot replace a newer selection or interrupt audio", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const requestStarted = new Promise<void>((resolve) => { started = resolve; });
  await page.route(TUNNEL_CHUNK, async (route) => {
    started();
    await gate;
    await route.continue();
  });

  try {
    await page.goto("/player/");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    const before = await readAudio(page);
    await page.getByLabel("Visual environment").selectOption("signal-tunnel");
    await requestStarted;
    await expect(page.getByText("Loading environment...")).toBeVisible();
    await page.getByLabel("Visual environment").selectOption("signal-rain");
    await expect(page.locator(".signal-rain-canvas")).toBeVisible();
    const finished = page.waitForResponse((response) =>
      response.url().includes("SignalTunnelTheme-") && response.status() === 200,
    );
    release();
    await finished;
    await expect(page.locator(".player-shell")).toHaveAttribute("data-theme", "signal-rain");
    await expect(page.locator(".signal-rain-canvas")).toBeVisible();
    const after = await readAudio(page);
    expect(after.elementCount).toBe(1);
    expect(after.sourceCount).toBe(before.sourceCount);
    expect(after.analyserCount).toBe(before.analyserCount);
    expect(after.assignments).toEqual(before.assignments);
    expect(after.paused).toBe(false);
    expect(after.error).toBeNull();
  } finally {
    release();
  }
});

test("a failed scene download offers retry without replacing the player", async ({ page }) => {
  let attempts = 0;
  await page.route(TUNNEL_CHUNK, (route) => {
    attempts += 1;
    return attempts === 1 ? route.fulfill({ status: 503 }) : route.continue();
  });
  await page.goto("/player/");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  const before = await readAudio(page);
  await page.getByLabel("Visual environment").selectOption("signal-tunnel");
  await expect(page.getByRole("alert")).toContainText("Playback is unaffected");
  await expect(page.getByRole("button", { name: "Reload page (stops playback)" })).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator(".player-shell__scene canvas")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(attempts).toBeGreaterThanOrEqual(2);
  const after = await readAudio(page);
  expect(after.elementCount).toBe(1);
  expect(after.assignments).toEqual(before.assignments);
  expect(after.sourceCount).toBe(before.sourceCount);
  expect(after.paused).toBe(false);
});

test("an abandoned depth selection does not start delayed texture downloads", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const requestStarted = new Promise<void>((resolve) => { started = resolve; });
  const textures: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/environments/crystal-cavern/")) textures.push(request.url());
  });
  await page.route("**/assets/imageDepthTextureCache-*.js", async (route) => {
    started();
    await gate;
    await route.continue();
  });
  try {
    await page.goto("/player/");
    await page.getByLabel("Visual environment").selectOption("crystal-cavern");
    await requestStarted;
    await page.getByLabel("Visual environment").selectOption("signal-rain");
    await expect(page.locator(".signal-rain-canvas")).toBeVisible();
    const finished = page.waitForResponse((response) =>
      response.url().includes("imageDepthTextureCache-") && response.status() === 200,
    );
    release();
    await finished;
    await page.waitForTimeout(300);
    expect(textures).toEqual([]);
    await expect(page.locator(".player-shell")).toHaveAttribute("data-theme", "signal-rain");
  } finally {
    release();
  }
});
