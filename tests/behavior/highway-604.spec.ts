import { test, expect } from "../support/test";
import {
  createHighwayState, highwayBank, highwayEquationOpacity, highwayLift, highwayOffset, insideHighwayPortal,
  ROUTE, SECTIONS, updateHighway, type HighwayState,
} from "../../src/themes/highway-604/highwayRuntime";

const playing = { isPlaying: true, motionEnabled: true, reducedMotion: false };
const quiet = { isActive: true, smoothedEnergy: 0 };
const loud = { isActive: true, smoothedEnergy: 1, bass: 1, mids: .65, highs: .38, kickPulseAcceptedEventSequence: 8 };

function advance(state: HighwayState, seconds: number, audio: typeof quiet | typeof loud = loud, controls = playing) {
  for (let i = 0; i < Math.round(seconds * 40); i++) updateHighway(state, .025, controls, audio);
}

test("HIGHWAY 604 keeps the same road under the camera across summits, section boundaries and pattern wraps", () => {
  const state = createHighwayState();
  const p = { x: 0, y: 0, z: 0 };
  let maxGrade = 0, maxTurn = 0, maxError = 0;
  for (const section of ["bridge", "descent"] as const) {
    state.section = section;
    state.start = ROUTE.period * 27 - 500;
    for (let t = -40; t < SECTIONS[section].length + 80; t += 2.3) {
      state.travel = state.start + t;
      highwayOffset(state, 0, p);
      maxError = Math.max(maxError, Math.abs(p.x), Math.abs(p.y));
      highwayOffset(state, 1, p);
      maxGrade = Math.max(maxGrade, Math.abs(p.y));
      maxTurn = Math.max(maxTurn, Math.abs(highwayBank(state)));
      const x = p.x, y = p.y;
      highwayOffset(state, 37, p);
      const aheadX = p.x, aheadY = p.y;
      state.travel++;
      highwayOffset(state, 36, p);
      maxError = Math.max(maxError, Math.abs(x + p.x - aheadX), Math.abs(y + p.y - aheadY));
    }
    expect(highwayLift(state, 0)).toBe(0);
  }
  expect(maxGrade).toBeLessThan(.36);
  expect(maxTurn).toBeLessThanOrEqual(ROUTE.bank);
  expect(maxError).toBeLessThan(1e-8);
});

test("HIGHWAY 604 eases camera roll through the descent joins", () => {
  const state = createHighwayState(() => .2);
  state.section = "descent";
  state.start = 4000;
  state.travel = state.start - 40;
  let previous = highwayBank(state), peak = 0;
  while (state.travel < state.start + SECTIONS.descent.length + 40) {
    state.travel++;
    const bank = highwayBank(state);
    peak = Math.max(peak, Math.abs(bank - previous));
    previous = bank;
  }
  expect(peak).toBeLessThan(.003);
});

test("HIGHWAY 604 spaces encounters beyond the recycling span and visits both portal worlds each shuffle", () => {
  const state = createHighwayState(() => .3);
  const encounters = ["bridge", "descent", "gridPortals", "portals", "saucer", "spirals"];
  for (let round = 0; round < 2; round++) {
    const seen: HighwayState["section"][] = [];
    for (let i = 0; i < encounters.length; i++) {
      seen.push(state.section);
      state.travel = state.start + SECTIONS[state.section].length;
      advance(state, 4);
      expect(state.start - state.travel).toBeGreaterThan(ROUTE.span);
      expect(state.section).not.toBe(seen[i]);
    }
    expect(seen.sort()).toEqual(encounters);
  }
});

for (const section of ["portals", "gridPortals"] as const) {
  test(`HIGHWAY 604 reserves ${section} thresholds and restores the original reality without a delayed surge`, () => {
    const state = createHighwayState();
    state.section = section;
    state.travel = state.start - 10;
    advance(state, .6, quiet);
    expect(insideHighwayPortal(state)).toBe(false);
    advance(state, .35);
    expect(insideHighwayPortal(state)).toBe(true);
    advance(state, 3);
    expect(state.wire).toBe(0);
    const pausedAt = state.travel;
    advance(state, 2, loud, { ...playing, motionEnabled: false });
    expect(state.travel).toBe(pausedAt);
    advance(state, 2, loud, { ...playing, isPlaying: false });
    expect(state.travel).toBe(pausedAt);
    expect(state.color).toBe(0);
    expect(insideHighwayPortal(state)).toBe(true);
    state.travel = state.start + SECTIONS[section].length - 1;
    updateHighway(state, .05, playing, loud);
    expect(insideHighwayPortal(state)).toBe(false);
    advance(state, 5);
    expect(state.surgeCount).toBe(0);
    expect(state.wire).toBe(0);
  });
}

test("HIGHWAY 604 fades the equation only inside each portal trip, never in the normal sky", () => {
  const state = createHighwayState(() => .5);
  for (const section of Object.keys(SECTIONS) as HighwayState["section"][]) {
    state.section = section;
    const samples = Array.from({ length: 121 }, (_, i) => {
      state.travel = state.start + (i - 10) * SECTIONS[section].length / 100;
      return highwayEquationOpacity(state);
    });
    if (section !== "portals" && section !== "gridPortals") {
      expect(Math.max(...samples)).toBe(0);
      continue;
    }
    expect(Math.max(...samples.slice(0, 11), ...samples.slice(110))).toBe(0);
    expect(samples.filter(value => value > 0).length).toBeLessThan(33);
    expect(Math.max(...samples)).toBe(1);
    expect(Math.max(...samples.slice(1).map((value, i) => Math.abs(value - samples[i])))).toBeLessThan(.2);
  }
});

test("HIGHWAY 604 shows the equation on some surges and holds its fade with MOTION off", () => {
  const state = createHighwayState();
  let appearances = 0;
  for (let count = 1; count <= 3; count++) {
    state.surgeCount = count;
    state.lastSurge = state.elapsedMs;
    advance(state, 1.5, quiet);
    const opacity = highwayEquationOpacity(state);
    if (opacity > 0) {
      appearances++;
      expect(opacity).toBeLessThan(1);
      advance(state, 3, quiet, { ...playing, motionEnabled: false });
      expect(highwayEquationOpacity(state)).toBe(opacity);
    }
    advance(state, 4.5, quiet);
    expect(highwayEquationOpacity(state)).toBe(0);
  }
  expect(appearances).toBeGreaterThan(0);
  expect(appearances).toBeLessThan(3);
});

test("HIGHWAY 604 uses shared arming, holds wireframe with MOTION off, and fully recovers at six seconds", () => {
  const state = createHighwayState();
  advance(state, 1);
  expect(state.surgeCount).toBe(0);
  advance(state, .7, quiet);
  advance(state, 1.1);
  expect(state.surgeCount).toBe(1);
  expect(state.qualification.lastTriggeredSequence).toBe(8);
  expect(state.wire).toBe(1);
  const frozen = [state.travel, state.spin, state.drift, state.day, state.elapsedMs];
  advance(state, 8, loud, { ...playing, motionEnabled: false });
  expect([state.travel, state.spin, state.drift, state.day, state.elapsedMs]).toEqual(frozen);
  expect(state.wire).toBe(1);
  advance(state, 2, quiet);
  advance(state, 2.2);
  expect(state.wire).toBeLessThan(1);
  expect(state.wire).toBeGreaterThan(0);
  advance(state, 1);
  expect(state.wire).toBe(0);
  expect(state.surgeCount).toBe(1);
  expect(state.velocity).toBeLessThan(60);
});

// The Windows headless shell can use SwiftShader instead of Chrome's ANGLE/D3D compiler.
if (process.platform === "win32") test.use({ channel: "chromium" });

test("HIGHWAY 604 keeps rendering stopped, playing and after switching through Storm Chaser", async ({ page, pageErrors }) => {
  page.on("console", (message) => {
    if (/Shader Error|shader link failed|INVALID_OPERATION|X4000|WebGLRenderer: Context Lost/i.test(message.text())) {
      pageErrors.push(message.text());
    }
  });
  await page.addInitScript(() => {
    document.addEventListener("webglcontextlost", (event) => {
      if (event.target instanceof HTMLCanvasElement && event.target.isConnected) {
        console.error("WebGLRenderer: Context Lost on mounted canvas", event.target.getAttribute("aria-label"));
      }
    }, true);
  });
  await page.goto("/player/");
  const select = page.getByLabel("Visual environment");
  await select.selectOption("highway-604");
  const canvas = page.getByLabel("HIGHWAY 604 canvas");
  const pixels = () => canvas.evaluate((element) => new Promise<string>((resolve) => {
    requestAnimationFrame(() => {
      const sample = document.createElement("canvas");
      const context = sample.getContext("2d")!;
      context.drawImage(element as HTMLCanvasElement, 0, 0, 80, 60);
      const data = context.getImageData(0, 0, 80, 60).data;
      let bright = 0, colored = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 110) bright++;
        if (Math.abs(data[i] - data[i + 1]) > 30) colored++;
      }
      resolve(bright < 100 ? "blank" : colored > 100 ? "color" : "grayscale");
    });
  }));
  const runtime = () => page.evaluate(() => window.__DSFM_TEST__!.environment);
  const expectFps = async (id: string) => {
    await expect.poll(async () => {
      const current = await runtime();
      return current.id === id ? current.renderFps : null;
    }, { timeout: 10000 }).toBeGreaterThan(0);
  };
  await expect.poll(pixels).toBe("grayscale");
  await expectFps("highway-604");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(pixels).toBe("color");
  await expect.poll(async () => (await runtime()).travelPosition).toBeGreaterThan(0);
  await select.selectOption("storm-chaser");
  await expect(canvas).toHaveCount(0);
  await expectFps("storm-chaser");
  await select.selectOption("highway-604");
  await expectFps("highway-604");
  await expect.poll(pixels).toBe("color");
  const motion = page.locator("label").filter({ hasText: /^Motion$/ });
  const chroma = page.locator("label").filter({ hasText: /^Chroma$/ });
  await motion.click();
  await expect.poll(async () => (await runtime()).motionSpeed).toBe(0);
  const frozen = (await runtime()).travelPosition!;
  await chroma.click();
  await expect.poll(() => page.evaluate(() => window.__DSFM_TEST__!.controls.chroma)).toBe(false);
  await chroma.click();
  expect((await runtime()).travelPosition).toBe(frozen);
  await motion.click();
  await expect.poll(async () => (await runtime()).travelPosition).toBeGreaterThan(frozen);
  await select.selectOption("minimal");
  await expect(canvas).toHaveCount(0);
});

test("a failed HIGHWAY 604 program stops before useProgram and leaves environment selection usable", async ({ page, pageErrors }) => {
  const diagnostics: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("shader link failed")) diagnostics.push(message.text());
    if (message.text().includes("INVALID_OPERATION")) pageErrors.push(message.text());
  });
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
      original.call(this, shader, source.includes("SHADER_NAME Highway604_PostsAndSupports")
        ? `${source}\n#error simulated failure` : source);
    };
  });
  await page.goto("/player/");
  const select = page.getByLabel("Visual environment");
  await select.selectOption("highway-604");
  await expect(page.getByText("HIGHWAY 604 unavailable.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("HIGHWAY 604 canvas")).toHaveCount(0);
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]).toContain("Highway604_PostsAndSupports");
  await select.selectOption("storm-chaser");
  await expect(page.getByLabel("Storm Chaser canvas")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__DSFM_TEST__!.environment.renderFps)).toBeGreaterThan(0);
});
