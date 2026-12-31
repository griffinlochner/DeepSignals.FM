import { test, expect } from "../support/test";

test("Fractal Frost renders, reacts to audio and releases its WebGL context", async ({ page, pageErrors }) => {
  test.setTimeout(90000);
  page.on("console", message => {
    if (message.type() === "error" || /Shader Error|INVALID_OPERATION/.test(message.text())) {
      pageErrors.push(message.text());
    }
  });
  page.on("response", response => {
    if (response.status() >= 400) pageErrors.push(response.status() + " " + response.url());
  });
  await page.setViewportSize({ width: 1440, height: 810 });
  await page.goto("/player/");
  const select = page.getByLabel("Visual environment");
  await expect(select.locator('optgroup[label="3D EXPERIENCES"] option[value="fractal-frost"]')).toHaveText("Fractal Frost");
  await select.selectOption("fractal-frost");
  const canvas = page.getByLabel("Fractal Frost canvas");
  const runtime = () => page.evaluate(() => window.__DSFM_TEST__!.environment);
  const sample = () => canvas.evaluate(element => new Promise<number>(resolve => {
    requestAnimationFrame(() => {
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.drawImage(element as HTMLCanvasElement, 0, 0, 80, 60);
      const pixels = ctx.getImageData(0, 0, 80, 60).data;
      resolve(pixels.reduce((sum, value, i) => sum + (i % 4 === 3 ? 0 : value), 0));
    });
  }));
  for (const viewport of [{ width: 1440, height: 810 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect(canvas).toBeVisible();
    await expect.poll(async () => (await canvas.boundingBox())?.width).toBe(viewport.width);
    await expect.poll(sample).toBeGreaterThan(10000);
  }
  await page.setViewportSize({ width: 960, height: 720 });
  await page.getByLabel("Signal source").selectOption("demo-psychedelic-experience");
  const volume = page.getByRole("slider", { name: "Volume" });
  await volume.fill("0.1");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByLabel("Seek playback").fill("43");
  await expect.poll(async () => (await runtime()).travelPosition).toBeGreaterThan(5);
  const before = await runtime();
  await volume.fill("1");
  await expect.poll(async () => (await runtime()).surgeCount, { timeout: 45000 }).toBeGreaterThan(before.surgeCount);
  await expect.poll(async () => (await runtime()).motionTargetSpeed).toBeGreaterThan(6);
  const motion = page.locator("label").filter({ hasText: /^Motion$/ });
  const chroma = page.locator("label").filter({ hasText: /^Chroma$/ });
  await motion.click();
  await expect.poll(async () => (await runtime()).motionSpeed).toBe(0);
  const frozen = (await runtime()).travelPosition;
  await chroma.click();
  await page.waitForTimeout(800);
  const dim = await sample();
  await chroma.click();
  await expect.poll(sample).toBeGreaterThan(dim);
  expect((await runtime()).travelPosition).toBe(frozen);
  await motion.click();
  await expect.poll(async () => (await runtime()).travelPosition).toBeGreaterThan(frozen);
  const gl = await canvas.evaluateHandle(element => (element as HTMLCanvasElement).getContext("webgl2")!);
  await select.selectOption("minimal");
  await expect(canvas).toHaveCount(0);
  await expect.poll(() => gl.evaluate(context => context.isContextLost())).toBe(true);
  await gl.dispose();
  await select.selectOption("fractal-frost");
  await expect(canvas).toHaveCount(1);
  await expect.poll(sample).toBeGreaterThan(10000);
  expect(pageErrors).toEqual([]);
});
