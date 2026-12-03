import { test, expect } from "../support/test";
import { expectSaneGeometry } from "../support/geometry";
import { SHUFFLE_MODES, getShufflePool } from "../../src/app/environmentSelection";
import { SHUFFLE_FALLBACK_MS } from "../../src/app/environmentShuffle";
import { instrumentAudio, readAudio } from "../support/audioProbe";

const PSYSTREAM_TELEMETRY_URL =
  "https://radio.psymusic.co.uk/api/nowplaying_static/psystream.json";
const PSYSTREAM_STREAM_URL =
  "https://radio.psymusic.co.uk/listen/psystream/hifi.mp3";
const PSYNDORA_PSYTRANCE_TELEMETRY_URL =
  "https://cast.magicstreams.gr:2199/rpc/psyndora/streaminfo.get";
const PSYNDORA_CHILLOUT_TELEMETRY_URL =
  "https://cast.magicstreams.gr:2199/rpc/psychill/streaminfo.get";
const DEEPSIGNALS_NOW_PLAYING_URL =
  "https://a6.asurahosting.com/api/nowplaying/764";
const DEEPSIGNALS_ARTWORK_URL =
  "https://a6.asurahosting.com/api/station/deepsignals.fm_psytrance/art/default.jpg";
const PLAYER_PREFERENCES_KEY = "deepsignals.player.preferences.v3";

function normalizePsyndoraBitrate(value: unknown) {
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)\s*(?:kbps)?$/i);
  return match?.[1] ?? null;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/player/");
});

test("desktop player exposes critical controls", async ({ page }) => {
  await expect(page.locator(".player-shell")).toBeVisible();
  await expect(page.getByLabel("Signal source")).toBeVisible();
  await expect(page.getByText("Transmission", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^(Play|Pause)$/ }),
  ).toBeVisible();
  await expect(page.getByRole("slider", { name: "Volume" })).toBeVisible();
  await expect(page.getByLabel("Visual environment")).toBeVisible();
  await expect(
    page.getByLabel("Visual environment").locator('optgroup[label="DEPTH WORLDS"] option[value="psybrazil"]'),
  ).toHaveText("PsyBrazil");
  await expect(
    page.getByLabel("Visual environment").locator('optgroup[label="STATION ENVIRONMENTS"]'),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Toggle environment chroma effects"),
  ).toBeVisible();
  await expect(page.getByLabel("Motion")).toBeVisible();
  await expect(page.getByLabel("Toggle signal info")).toBeVisible();
  await expectSaneGeometry(page, page.locator(".player-shell"), "player shell");
  await expectSaneGeometry(
    page,
    page.locator(".floating-player-panel"),
    "player panel",
  );
});

test("public Hirschmilch external signals are available in the selector", async ({
  page,
}) => {
  const signalSource = page.getByLabel("Signal source");

  await expect(signalSource).toContainText("Hirschmilch Psytrance");
  await expect(signalSource).toContainText("Hirschmilch Progressive");
  await expect(signalSource).toContainText("Hirschmilch Chillout");

  await signalSource.selectOption("hirschmilch-psytrance");
  await expect(page.getByRole("button", { name: /^(Play|Pause)$/ })).toBeVisible();
});

test("Hirschmilch metadata uses the Worker and leaves audio controls independent", async ({
  page,
}) => {
  const requestedUrls: string[] = [];
  page.on("request", (request) => requestedUrls.push(request.url()));
  await page.route(
    (url) =>
      url.pathname.endsWith("/metadata") &&
      url.searchParams.get("channel") === "psytrance",
    (route) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          channelId: "psytrance",
          trackId: "123",
          artist: "Worker Artist",
          title: "Worker Track",
        }),
      }),
  );

  await page.getByLabel("Signal source").selectOption("hirschmilch-psytrance");
  await expect.poll(() =>
    requestedUrls.some((url) => {
      const requestUrl = new URL(url);
      return requestUrl.pathname.endsWith("/metadata") &&
        requestUrl.searchParams.get("channel") === "psytrance";
    }),
  ).toBe(true);
  await expect(page.locator(".track-marquee__live")).toHaveText(
    "Worker Artist — Worker Track",
  );
  await expect(
    page.locator(".visual-feed-window__artwork"),
  ).toHaveAttribute("src", /hirschmilch-psytrance/);
  await expect(
    page.getByRole("button", { name: /^(Play|Pause)$/ }),
  ).toBeVisible();
  await expect(page.getByRole("slider", { name: "Volume" })).toBeVisible();
  await expect(page.getByLabel("Motion")).toBeVisible();
  await expect(
    page.getByLabel("Toggle environment chroma effects"),
  ).toBeVisible();
  expect(
    requestedUrls.some(
      (url) =>
        url.includes("/channel/ajax/refresh") ||
        url.includes("/socket.chat"),
    ),
  ).toBe(false);
});

test("Hirschmilch Worker failure retains station artwork and player controls", async ({
  page,
}) => {
  await page.route("**/metadata?channel=psytrance", (route) =>
    route.abort("failed"),
  );
  const streamUrl = "https://hirschmilch.de:7000/psytrance.mp3";
  const requestedUrls: string[] = [];
  page.on("request", (request) => requestedUrls.push(request.url()));
  await page.route(streamUrl, (route) =>
    route.fulfill({
      path: "public/audio/demo/illustrator-psychedelic-experience.mp3",
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  );

  await page.getByLabel("Signal source").selectOption("hirschmilch-psytrance");
  await expect(page.locator(".track-marquee__live")).toHaveText(
    "Hirschmilch Psytrance",
  );
  await expect(
    page.locator(".visual-feed-window__artwork"),
  ).toHaveAttribute("src", /hirschmilch-psytrance/);
  await expect(
    page.getByRole("button", { name: /^(Play|Pause)$/ }),
  ).toBeVisible();
  await expect(page.getByRole("slider", { name: "Volume" })).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  expect(requestedUrls).toContain(streamUrl);
});

test("Space Unicorn Radio shows live listener and bitrate telemetry", async ({
  page,
}) => {
  const signalSource = page.getByLabel("Signal source");
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );
  const bitrateUnit = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-unit",
  );

  await signalSource.selectOption("space-unicorn-radio");
  await page.waitForRequest("https://spaceunicorn.radio/status-json.xsl");

  await expect(listenersValue).not.toHaveText("---");
  await expect(bitrateValue).not.toHaveText("---");
  await expect(bitrateUnit).toHaveText("kbps");

  await expect(listenersValue).toHaveText(/\d+/);
  await expect(bitrateValue).toHaveText(/\d+/);

  await signalSource.selectOption("dmt-fm");
  await expect(listenersValue).toHaveText("---");
  await expect(bitrateValue).toHaveText("---");

  await signalSource.selectOption("space-unicorn-radio");
  await expect(listenersValue).not.toHaveText("---");
  await expect(bitrateValue).not.toHaveText("---");
});

test("PsyStream shows telemetry from the configured live mount", async ({
  page,
  request,
}) => {
  const apiResponse = await request.get(PSYSTREAM_TELEMETRY_URL);
  expect(apiResponse.ok()).toBe(true);

  const payload = (await apiResponse.json()) as {
    station?: {
      mounts?: Array<{
        url?: string;
        bitrate?: number | string;
        listeners?: { current?: number | string };
      }>;
    };
  };
  const matchedMount = payload.station?.mounts?.find(
    (mount) => mount.url === PSYSTREAM_STREAM_URL,
  );

  expect(matchedMount, "configured PsyStream mount").toBeDefined();

  const browserResponsePromise = page.waitForResponse(
    (response) =>
      response.url() === PSYSTREAM_TELEMETRY_URL && response.ok(),
  );
  await page.getByLabel("Signal source").selectOption("psystream");
  const browserResponse = await browserResponsePromise;

  expect(browserResponse.url()).toBe(PSYSTREAM_TELEMETRY_URL);
  expect(browserResponse.headers()["access-control-allow-origin"]).toBe("*");
  await expect(
    page.locator(
      ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
    ),
  ).toHaveText(String(matchedMount!.listeners!.current));
  await expect(
    page.locator(
      ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
    ),
  ).toHaveText(String(matchedMount!.bitrate));
  await expect(
    page.locator(".visual-feed-window__metric--bitrate .visual-feed-window__metric-unit"),
  ).toHaveText("kbps");

  const headerGeometry = await page.evaluate(() => {
    const selectors = [
      ".visual-feed-window__fps",
      ".visual-feed-window__metric--listeners",
      ".visual-feed-window__metric--bitrate",
      ".visual-feed-window__source-link",
    ];

    return selectors.map((selector) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, width: rect.width };
    });
  });
  const rowTop = Math.max(...headerGeometry.map((box) => box.top));
  const rowBottom = Math.min(...headerGeometry.map((box) => box.bottom));
  expect(rowBottom).toBeGreaterThan(rowTop);
  expect(headerGeometry.every((box) => box.width > 0)).toBe(true);
  const sourceLink = page.locator(".visual-feed-window__source-link");
  await expect(sourceLink).toBeVisible();
  await expect(sourceLink).toHaveAttribute(
    "href",
    "https://radio.psymusic.co.uk/public/psystream",
  );

  const signalSource = page.getByLabel("Signal source");
  await signalSource.selectOption("space-unicorn-radio");
  await expect(
    page.locator(
      ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
    ),
  ).toHaveText(/^\d+$/);
  await signalSource.selectOption("dmt-fm");
  await expect(
    page.locator(
      ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
    ),
  ).toHaveText("---");
  await expect(
    page.locator(
      ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
    ),
  ).toHaveText("---");
  await signalSource.selectOption("psystream");
  await expect(
    page.locator(
      ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
    ),
  ).toHaveText(/^\d+$/);
  await expect(
    page.locator(
      ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
    ),
  ).toHaveText(/^\d+(?:\.\d+)?$/);
});

test("PsyStream telemetry failure clears and recovers without affecting controls", async ({
  page,
  pageErrors,
}) => {
  await page.route(PSYSTREAM_TELEMETRY_URL, (route) =>
    route.fulfill({ status: 503, body: "unavailable" }),
  );

  const signalSource = page.getByLabel("Signal source");
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );

  await signalSource.selectOption("psystream");
  await expect(listenersValue).toHaveText("---");
  await expect(bitrateValue).toHaveText("---");
  await expect(page.getByRole("button", { name: /^(Play|Pause)$/ })).toBeEnabled();
  expect(pageErrors).toEqual([]);

  await page.unroute(PSYSTREAM_TELEMETRY_URL);
  await signalSource.selectOption("dmt-fm");
  await expect(listenersValue).toHaveText("---");
  await signalSource.selectOption("psystream");
  await expect(listenersValue).toHaveText(/^\d+$/);
  await expect(bitrateValue).toHaveText(/^\d+(?:\.\d+)?$/);
});

test("PsyStream ignores stale failed requests after reselection", async ({
  page,
}) => {
  let delayedRequestCount = 0;
  let releaseDelayedFailures = () => {};
  let markInitialRequestsStarted = () => {};
  const delayedFailures = new Promise<void>((resolve) => {
    releaseDelayedFailures = resolve;
  });
  const initialRequestsStarted = new Promise<void>((resolve) => {
    markInitialRequestsStarted = resolve;
  });

  await page.route(PSYSTREAM_TELEMETRY_URL, async (route) => {
    if (delayedRequestCount < 2) {
      delayedRequestCount += 1;
      if (delayedRequestCount === 2) {
        markInitialRequestsStarted();
      }
      await delayedFailures;
      await route.fulfill({ status: 503, body: "stale failure" }).catch(() => {});
      return;
    }

    await route.continue();
  });

  const signalSource = page.getByLabel("Signal source");
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );

  await signalSource.selectOption("psystream");
  await initialRequestsStarted;
  await signalSource.selectOption("dmt-fm");
  await signalSource.selectOption("psystream");
  await expect(listenersValue).toHaveText(/^\d+$/);
  await expect(bitrateValue).toHaveText(/^\d+(?:\.\d+)?$/);

  const currentListeners = await listenersValue.textContent();
  const currentBitrate = await bitrateValue.textContent();
  releaseDelayedFailures();
  await page.waitForTimeout(250);
  await expect(listenersValue).toHaveText(currentListeners!);
  await expect(bitrateValue).toHaveText(currentBitrate!);
});

test("Psyndora channels show their own live RPC telemetry", async ({ page }) => {
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );
  const bitrateUnit = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-unit",
  );
  const cases = [
    {
      sourceId: "psyndora-psytrance",
      telemetryUrl: PSYNDORA_PSYTRANCE_TELEMETRY_URL,
      sourceUrl: "https://www.psyndora.com/trance.html",
    },
    {
      sourceId: "psyndora-chillout",
      telemetryUrl: PSYNDORA_CHILLOUT_TELEMETRY_URL,
      sourceUrl: "https://www.psyndora.com/chill.html",
    },
  ] as const;

  for (const testCase of cases) {
    const responsePromise = page.waitForResponse(
      (response) => response.url() === testCase.telemetryUrl && response.ok(),
    );
    await page.getByLabel("Signal source").selectOption(testCase.sourceId);
    const response = await responsePromise;
    const payload = (await response.json()) as {
      data?: Array<{
        listeners?: number | string;
        bitrate?: number | string;
        mountpoint?: string;
      }>;
    };
    const entry = payload.data?.[0];
    const expectedBitrate = normalizePsyndoraBitrate(entry?.bitrate);

    expect(response.url()).toBe(testCase.telemetryUrl);
    expect(response.request().resourceType()).toBe("fetch");
    expect(entry?.mountpoint).toBe("/stream");
    expect(expectedBitrate).not.toBeNull();
    await expect(listenersValue).toHaveText(String(entry?.listeners));
    await expect(bitrateValue).toHaveText(expectedBitrate!);
    await expect(bitrateUnit).toHaveText("kbps");

    const sourceLink = page.locator(".visual-feed-window__source-link");
    await expect(sourceLink).toBeVisible();
    await expect(sourceLink).toHaveAttribute("href", testCase.sourceUrl);

    const rowGeometry = await page.evaluate(() => {
      const selectors = [
        ".visual-feed-window__fps",
        ".visual-feed-window__metric--listeners",
        ".visual-feed-window__metric--bitrate",
        ".visual-feed-window__source-link",
      ];

      return selectors.map((selector) => {
        const rect = document.querySelector(selector)!.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, width: rect.width };
      });
    });
    const rowTop = Math.max(...rowGeometry.map((box) => box.top));
    const rowBottom = Math.min(...rowGeometry.map((box) => box.bottom));
    expect(rowBottom).toBeGreaterThan(rowTop);
    expect(rowGeometry.every((box) => box.width > 0)).toBe(true);
  }
});

test("Psyndora telemetry follows the selected station sequence", async ({
  page,
}) => {
  const signalSource = page.getByLabel("Signal source");
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );

  for (const sourceId of [
    "psyndora-psytrance",
    "psyndora-chillout",
    "space-unicorn-radio",
    "psystream",
  ]) {
    await signalSource.selectOption(sourceId);
    await expect(listenersValue).toHaveText(/^\d+$/);
    await expect(bitrateValue).toHaveText(/^\d+(?:\.\d+)?$/);
  }

  await signalSource.selectOption("dmt-fm");
  await expect(listenersValue).toHaveText("---");
  await expect(bitrateValue).toHaveText("---");

  await signalSource.selectOption("psyndora-psytrance");
  await expect(listenersValue).toHaveText(/^\d+$/);
  await expect(bitrateValue).toHaveText(/^\d+(?:\.\d+)?$/);
});

test("Psyndora telemetry failure clears and recovers without affecting controls", async ({
  page,
  pageErrors,
}) => {
  await page.route(PSYNDORA_PSYTRANCE_TELEMETRY_URL, (route) =>
    route.fulfill({ status: 503, body: "unavailable" }),
  );

  const signalSource = page.getByLabel("Signal source");
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );

  await signalSource.selectOption("psyndora-psytrance");
  await expect(listenersValue).toHaveText("---");
  await expect(bitrateValue).toHaveText("---");
  await expect(page.getByRole("button", { name: /^(Play|Pause)$/ })).toBeEnabled();
  expect(pageErrors).toEqual([]);

  await page.unroute(PSYNDORA_PSYTRANCE_TELEMETRY_URL);
  await signalSource.selectOption("dmt-fm");
  await signalSource.selectOption("psyndora-psytrance");
  await expect(listenersValue).toHaveText(/^\d+$/);
  await expect(bitrateValue).toHaveText(/^\d+(?:\.\d+)?$/);
});

test("Psyndora telemetry normalizes fields independently", async ({ page }) => {
  const signalSource = page.getByLabel("Signal source");
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );

  await page.route(PSYNDORA_PSYTRANCE_TELEMETRY_URL, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        data: [{ listeners: "12", bitrate: "invalid", mountpoint: "/stream" }],
      }),
    }),
  );
  await signalSource.selectOption("psyndora-psytrance");
  await expect(listenersValue).toHaveText("12");
  await expect(bitrateValue).toHaveText("---");

  await signalSource.selectOption("dmt-fm");
  await page.unroute(PSYNDORA_PSYTRANCE_TELEMETRY_URL);
  await page.route(PSYNDORA_PSYTRANCE_TELEMETRY_URL, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        data: [{ listeners: -1, bitrate: "128 kbps", mountpoint: "/stream" }],
      }),
    }),
  );
  await signalSource.selectOption("psyndora-psytrance");
  await expect(listenersValue).toHaveText("---");
  await expect(bitrateValue).toHaveText("128");
});

test("Psyndora Chillout ignores a delayed Psytrance response", async ({ page }) => {
  let releasePsytranceResponse = () => {};
  let markPsytranceRequestStarted = () => {};
  const responseRelease = new Promise<void>((resolve) => {
    releasePsytranceResponse = resolve;
  });
  const requestStarted = new Promise<void>((resolve) => {
    markPsytranceRequestStarted = resolve;
  });

  await page.route(PSYNDORA_PSYTRANCE_TELEMETRY_URL, async (route) => {
    markPsytranceRequestStarted();
    await responseRelease;
    await route
      .fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [{ listeners: 999, bitrate: "64 Kbps", mountpoint: "/stream" }],
        }),
      })
      .catch(() => {});
  });

  const signalSource = page.getByLabel("Signal source");
  const listenersValue = page.locator(
    ".visual-feed-window__metric--listeners .visual-feed-window__metric-value",
  );
  const bitrateValue = page.locator(
    ".visual-feed-window__metric--bitrate .visual-feed-window__metric-value",
  );

  await signalSource.selectOption("psyndora-psytrance");
  await requestStarted;
  await signalSource.selectOption("psyndora-chillout");
  await expect(listenersValue).toHaveText(/^\d+$/);
  await expect(bitrateValue).toHaveText(/^\d+(?:\.\d+)?$/);

  const chilloutListeners = await listenersValue.textContent();
  const chilloutBitrate = await bitrateValue.textContent();
  releasePsytranceResponse();
  await page.waitForTimeout(250);
  await expect(listenersValue).toHaveText(chilloutListeners!);
  await expect(bitrateValue).toHaveText(chilloutBitrate!);
});

test("Space Unicorn Radio is available in the public selector with its station info", async ({
  page,
}) => {
  const signalSource = page.getByLabel("Signal source");

  await expect(signalSource).toContainText("Space Unicorn Radio");

  await signalSource.selectOption("space-unicorn-radio");
  await expect(page.getByRole("button", { name: /^(Play|Pause)$/ })).toBeVisible();

  const artworkImage = page.locator(".visual-feed-window__artwork");
  await expect(artworkImage).toBeVisible();
  await expect(artworkImage).toHaveAttribute("src", /space-unicorn-radio/);

  const infoLink = page.getByRole("link", { name: /Space Unicorn Radio|Info/i }).first();
  await expect(infoLink).toHaveAttribute("href", "https://spaceunicorn.radio/");
});

test("Hirschmilch channels retain local station artwork as the feed fallback", async ({
  page,
}) => {
  const cases = [
    ["hirschmilch-psytrance", "/images/stations/hirschmilch-psytrance.webp"],
    ["hirschmilch-progressive", "/images/stations/hirschmilch-progressive.webp"],
    ["hirschmilch-chillout", "/images/stations/hirschmilch-chillout.webp"],
  ] as const;

  for (const [signalId, expectedArtworkPath] of cases) {
    await page.getByLabel("Signal source").selectOption(signalId);
    await expect(page.locator(".visual-feed-window__artwork")).toBeVisible();

    const artworkSrc = await page
      .locator(".visual-feed-window__artwork")
      .getAttribute("src");

    expect(artworkSrc).toContain(expectedArtworkPath);
  }
});

test("dynamic artwork links retain their station names", async ({ page }) => {
  await page.route(PSYSTREAM_TELEMETRY_URL, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        station: {
          mounts: [
            {
              url: PSYSTREAM_STREAM_URL,
              listeners: { current: 4 },
              bitrate: 256,
            },
          ],
        },
        now_playing: {
          song: {
            id: "psystream-track",
            artist: "Middle Mode",
            title: "Life Simulation (Original)",
            art: "https://radio.psymusic.co.uk/art/psystream-track.jpg",
          },
        },
      }),
    }),
  );
  await page.route("https://radio.psymusic.co.uk/art/psystream-track.jpg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>',
    }),
  );
  await page.route("https://stream.deeptripradio.net/api/now", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        artist: "Blatancy",
        title: "A Cup Of Tea In The Twilight (Original Mix)",
      }),
    }),
  );
  await page.route("https://stream.deeptripradio.net/api/cover?*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>',
    }),
  );

  const signalSource = page.getByLabel("Signal source");
  const artworkImage = page.locator(".visual-feed-window__artwork");
  const artworkLink = page.locator(".visual-feed-window__artwork-link");

  await signalSource.selectOption("psystream");
  await expect(artworkImage).toHaveAttribute("src", /psystream-track\.jpg$/);
  await expect(artworkLink).toHaveAttribute("title", "Visit PsyStream");
  await expect(artworkLink).toHaveAttribute("aria-label", "Visit PsyStream");
  await expect(artworkLink).toHaveAttribute(
    "href",
    "https://radio.psymusic.co.uk/public/psystream",
  );

  await signalSource.selectOption("deep-trip-radio");
  await expect(artworkImage).toHaveAttribute("src", /\/api\/cover\?v=/);
  await expect(artworkLink).toHaveAttribute("title", "Visit Deep Trip Radio");
  await expect(artworkLink).toHaveAttribute(
    "aria-label",
    "Visit Deep Trip Radio",
  );
  await expect(artworkLink).toHaveAttribute(
    "href",
    "https://deeptripradio.net/",
  );
});

test("PsyBrazil stations use current-track artwork with local fallbacks", async ({
  page,
}) => {
  const stations = [
    ["psybrazil", "psybr", "Eartheogen - Energy Rebounds", "/images/stations/psybr.jpg"],
    ["psybrazil-dumangue", "dumangue", "Chimo Bayo - Asi Me Gusta A Mi", "/images/stations/psybrazil-dumangue.jpg"],
    ["psybrazil-progressive", "progressive", "Karmon - Bluesky & Beyond", "/images/stations/psybrazil-progressive.jpg"],
    ["psybrazil-lofi", "lofi", "Khetzal - Litora Praesidium", "/images/stations/psybrazil-lofi.jpg"],
    ["psybrazil-lowbpm", "lowbpm", "Etnica - Fluorophilia", "/images/stations/psybrazil-lowbpm.jpg"],
    ["psybrazil-electro", "electro", "Lish - Feel Good", "/images/stations/psybrazil-electro.jpg"],
  ] as const;
  let psyBrazilTrack = stations[0][2];

  await page.route("https://psybrazil.com.br/api/track.php?station=*", (route) => {
    const stationId = new URL(route.request().url()).searchParams.get("station");
    const station = stations.find(([, id]) => id === stationId);

    return route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        success: true,
        station: stationId,
        status: "online",
        now_playing: stationId === "psybr" ? psyBrazilTrack : station?.[2] ?? "",
      }),
    });
  });
  await page.route("https://psybrazil.com.br/api/artwork.php?*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><path fill="#000" d="M0 0h2v2H0z"/></svg>',
    }),
  );

  const signalSource = page.getByLabel("Signal source");
  const artworkImage = page.locator(".visual-feed-window__artwork");
  const artworkLink = page.locator(".visual-feed-window__artwork-link");

  for (const [signalId, stationId, nowPlaying] of stations) {
    await signalSource.selectOption(signalId);
    await expect(artworkImage).toHaveAttribute("src", /\/api\/artwork\.php\?/);
    await expect(artworkLink).toHaveAttribute("title", "Visit PsyBrazil");
    await expect(artworkLink).toHaveAttribute("aria-label", "Visit PsyBrazil");
    await expect(artworkLink).toHaveAttribute("href", "https://psybrazil.com.br/");

    const artworkUrl = new URL((await artworkImage.getAttribute("src"))!);
    expect(artworkUrl.searchParams.get("song")).toBe(nowPlaying);
    expect(artworkUrl.searchParams.get("station")).toBe(stationId);
    expect(await artworkImage.getAttribute("crossorigin")).toBeNull();
  }

  await page.unroute("https://psybrazil.com.br/api/artwork.php?*");
  await page.route("https://psybrazil.com.br/api/artwork.php?*", (route) =>
    route.abort("failed"),
  );
  psyBrazilTrack = "Fallback Artist - New Track";
  await signalSource.selectOption("psybrazil");
  await expect(artworkImage).toHaveAttribute("src", /\/images\/stations\/psybr\.jpg$/);

  await page.unroute("https://psybrazil.com.br/api/artwork.php?*");
  await page.route("https://psybrazil.com.br/api/artwork.php?*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><path fill="#000" d="M0 0h2v2H0z"/></svg>',
    }),
  );
  await signalSource.selectOption("psybrazil-electro");
  psyBrazilTrack = "Recovered Artist - Later Track";
  await signalSource.selectOption("psybrazil");
  await expect(artworkImage).toHaveAttribute("src", /\/api\/artwork\.php\?/);
  expect(
    new URL((await artworkImage.getAttribute("src"))!).searchParams.get("song"),
  ).toBe(psyBrazilTrack);

  await signalSource.selectOption("space-unicorn-radio");
  await expect(artworkImage).toHaveAttribute("src", /space-unicorn-radio/);
});

test("fresh player defaults apply without replacing persisted choices", async ({
  page,
}) => {
  await page.evaluate(() => window.localStorage.clear());
  await page.route(DEEPSIGNALS_NOW_PLAYING_URL, (route) =>
    route.fulfill({
      json: {
        is_online: true,
        station: {
          mounts: [
            {
              url: "https://a6.asurahosting.com:7530/radio.mp3",
              bitrate: 192,
              listeners: { current: 1 },
            },
          ],
        },
        now_playing: {
          song: {
            artist: "Biomekanik",
            title: "Symphony of Noises",
            album: "Cinematech",
            art: DEEPSIGNALS_ARTWORK_URL,
          },
        },
      },
    }),
  );
  await page.route(DEEPSIGNALS_ARTWORK_URL, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>',
    }),
  );
  await page.reload();

  await expect(page.getByLabel("Signal source")).toHaveValue(
    "deepsignals-psytrance",
  );
  await expect(page.getByLabel("Visual environment")).toHaveValue(
    "cosmic-roller-coaster",
  );
  await expect(page.locator(".track-marquee__live")).toHaveText(
    "Biomekanik — Symphony of Noises",
  );
  await expect(page.locator(".visual-feed-window__artwork")).toHaveAttribute(
    "src",
    DEEPSIGNALS_ARTWORK_URL,
  );
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".player-shell")).toHaveAttribute(
    "data-signal-state",
    "armed",
  );
  await expect(
    page.getByLabel("Toggle environment chroma effects"),
  ).toBeChecked();
  await expect(page.getByLabel("Motion")).toBeChecked();
  await expect(page.locator(".visual-feed-window")).toBeVisible();
  await expect(page.locator(".floating-player-panel")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const preferences = JSON.parse(
          window.localStorage.getItem(key) ?? "{}",
        );
        return [
          preferences.selectedAudioSourceId,
          preferences.selectedThemeId,
        ];
      }, PLAYER_PREFERENCES_KEY),
    )
    .toEqual(["deepsignals-psytrance", "cosmic-roller-coaster"]);

  await page
    .getByLabel("Signal source")
    .selectOption("globular-for-the-time-being");
  await page.getByLabel("Visual environment").selectOption("neon-hyper-racer");
  await page
    .locator("label")
    .filter({ hasText: /^Chroma$/ })
    .click();
  await page
    .locator("label")
    .filter({ hasText: /^Info$/ })
    .click();
  await expect(page.locator(".visual-feed-window")).toBeHidden();

  await page.reload();
  await expect(page.getByLabel("Signal source")).toHaveValue(
    "globular-for-the-time-being",
  );
  await expect(page.getByLabel("Visual environment")).toHaveValue(
    "neon-hyper-racer",
  );
  await expect(
    page.getByLabel("Toggle environment chroma effects"),
  ).not.toBeChecked();
  await expect(page.locator(".visual-feed-window")).toBeHidden();
});

test("saved station and environment hydrate independently without being overwritten", async ({
  page,
}) => {
  const signalSource = page.getByLabel("Signal source");
  const environment = page.getByLabel("Visual environment");

  await page.evaluate((key) => {
    window.localStorage.setItem(
      key,
      JSON.stringify({ selectedAudioSourceId: "demo-psychedelic-experience" }),
    );
  }, PLAYER_PREFERENCES_KEY);
  await page.reload();
  await expect(signalSource).toHaveValue("demo-psychedelic-experience");
  await expect(environment).toHaveValue("cosmic-roller-coaster");
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const preferences = JSON.parse(
          window.localStorage.getItem(key) ?? "{}",
        );
        return [
          preferences.selectedAudioSourceId,
          preferences.selectedThemeId,
        ];
      }, PLAYER_PREFERENCES_KEY),
    )
    .toEqual(["demo-psychedelic-experience", "cosmic-roller-coaster"]);

  await page.evaluate((key) => {
    window.localStorage.setItem(
      key,
      JSON.stringify({ selectedThemeId: "neon-hyper-racer" }),
    );
  }, PLAYER_PREFERENCES_KEY);
  await page.reload();
  await expect(signalSource).toHaveValue("deepsignals-psytrance");
  await expect(environment).toHaveValue("neon-hyper-racer");
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const preferences = JSON.parse(
          window.localStorage.getItem(key) ?? "{}",
        );
        return [
          preferences.selectedAudioSourceId,
          preferences.selectedThemeId,
        ];
      }, PLAYER_PREFERENCES_KEY),
    )
    .toEqual(["deepsignals-psytrance", "neon-hyper-racer"]);
});

for (const mode of SHUFFLE_MODES) {
  test(`${mode.id} preference survives reload and automatic environment switching`, async ({
    page,
    pageErrors,
  }) => {
    await instrumentAudio(page);
    await page.clock.install();
    const environment = page.getByLabel("Visual environment");
    const shell = page.locator(".player-shell");
    await page.getByLabel("Signal source").selectOption("demo-psychedelic-experience");
    await environment.selectOption(mode.id);
    await expect(environment).toHaveValue(mode.id);
    await expect.poll(() => page.evaluate((key) =>
      JSON.parse(localStorage.getItem(key) ?? "{}").selectedShuffleMode,
    PLAYER_PREFERENCES_KEY)).toBe(mode.id);

    await page.reload();
    await expect(environment).toHaveValue(mode.id);
    await expect(page.getByLabel("Signal source")).toHaveValue("demo-psychedelic-experience");
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    expect((await readAudio(page)).paused).toBe(true);
    await expect.poll(() => page.evaluate((key) =>
      JSON.parse(localStorage.getItem(key) ?? "{}").selectedShuffleMode,
    PLAYER_PREFERENCES_KEY)).toBe(mode.id);

    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    const previousEnvironment = await shell.getAttribute("data-theme");
    expect(getShufflePool(mode.id)).toContain(previousEnvironment);
    await page.clock.fastForward(SHUFFLE_FALLBACK_MS);
    await expect(shell).not.toHaveAttribute("data-theme", previousEnvironment!);
    const nextEnvironment = await shell.getAttribute("data-theme");
    expect(getShufflePool(mode.id)).toContain(nextEnvironment);
    await expect(environment).toHaveValue(mode.id);
    await expect.poll(() => page.evaluate((key) => {
      const preferences = JSON.parse(localStorage.getItem(key) ?? "{}");
      return [preferences.selectedThemeId, preferences.selectedShuffleMode];
    }, PLAYER_PREFERENCES_KEY)).toEqual([nextEnvironment, mode.id]);

    await page.reload();
    await expect(environment).toHaveValue(mode.id);
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    expect((await readAudio(page)).paused).toBe(true);
    expect(pageErrors).toEqual([]);
  });
}

test("manual environment choice clears the shuffle preference across reload", async ({
  page,
  pageErrors,
}) => {
  const environment = page.getByLabel("Visual environment");
  await environment.selectOption("shuffle-depth");
  await environment.selectOption("neon-hyper-racer");
  await expect(environment).toHaveValue("neon-hyper-racer");
  await expect.poll(() => page.evaluate((key) => {
    const preferences = JSON.parse(localStorage.getItem(key) ?? "{}");
    return [preferences.selectedThemeId, preferences.selectedShuffleMode];
  }, PLAYER_PREFERENCES_KEY)).toEqual(["neon-hyper-racer", null]);

  await page.reload();
  await expect(environment).toHaveValue("neon-hyper-racer");
  await expect(page.locator(".player-shell")).toHaveAttribute("data-theme", "neon-hyper-racer");
  await expect.poll(() => page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key) ?? "{}").selectedShuffleMode,
  PLAYER_PREFERENCES_KEY)).toBeNull();
  expect(pageErrors).toEqual([]);
});

for (const [label, selectedShuffleMode] of [
  ["legacy missing", undefined],
  ["null", null],
  ["obsolete", "shuffle"],
  ["unknown", "shuffle-future"],
  ["number", 3],
  ["boolean", true],
  ["object", { mode: "shuffle-all" }],
] as const) {
  test(`${label} shuffle preference restores a manual environment safely`, async ({
    page,
    pageErrors,
  }) => {
    await page.evaluate(({ key, mode }) => {
      localStorage.setItem(key, JSON.stringify({
        selectedThemeId: "neon-hyper-racer",
        selectedShuffleMode: mode,
        selectedAudioSourceId: "demo-psychedelic-experience",
        volume: 0.4,
        motionEnabled: false,
        colorEnabled: false,
        visualFeedOpen: false,
      }));
    }, { key: PLAYER_PREFERENCES_KEY, mode: selectedShuffleMode });
    await page.reload();
    await expect(page.getByLabel("Visual environment")).toHaveValue("neon-hyper-racer");
    await expect(page.locator(".player-shell")).toHaveAttribute("data-theme", "neon-hyper-racer");
    await expect(page.getByLabel("Signal source")).toHaveValue("demo-psychedelic-experience");
    await expect(page.getByLabel("Motion")).not.toBeChecked();
    await expect(page.getByLabel("Toggle environment chroma effects")).not.toBeChecked();
    await expect(page.locator(".visual-feed-window")).toBeHidden();
    // Reload keeps the existing full-volume default, not the previously saved volume.
    await expect(page.getByRole("slider", { name: "Volume" })).toHaveValue("1");
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate((key) =>
      JSON.parse(localStorage.getItem(key) ?? "{}"),
    PLAYER_PREFERENCES_KEY)).toMatchObject({
      selectedThemeId: "neon-hyper-racer",
      selectedShuffleMode: null,
      selectedAudioSourceId: "demo-psychedelic-experience",
      volume: 1,
      motionEnabled: false,
      colorEnabled: false,
      infoOpen: false,
    });
    expect(pageErrors).toEqual([]);
  });
}

test("demo transmissions retain two playable tracks and switch across sources", async ({
  page,
}) => {
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  const signalSource = page.getByLabel("Signal source");
  const demoOptions = signalSource.locator(
    'optgroup[label="DEMO TRANSMISSIONS"] option',
  );
  await expect(demoOptions).toHaveCount(2);
  await expect(demoOptions).toHaveText([
    "Globular — For The Time Being",
    "Illustrator — Psychedelic Experience",
  ]);
  await signalSource.selectOption("demo-psychedelic-experience");
  await expect(signalSource).toHaveValue("demo-psychedelic-experience");

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window as Window & {
            __DSFM_TEST__?: { audio: { smoothedEnergy: number } };
          }).__DSFM_TEST__?.audio.smoothedEnergy ?? 0,
      ),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0.01);

  await signalSource.selectOption("globular-for-the-time-being");
  await expect(signalSource).toHaveValue("globular-for-the-time-being");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (window as Window & {
            __DSFM_TEST__?: { audio: { smoothedEnergy: number } };
          }).__DSFM_TEST__?.audio.smoothedEnergy ?? 0,
      ),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0.01);

  await signalSource.selectOption("hirschmilch-psytrance");
  await expect(signalSource).toHaveValue("hirschmilch-psytrance");
  await signalSource.selectOption("demo-psychedelic-experience");
  await expect(signalSource).toHaveValue("demo-psychedelic-experience");
  await signalSource.focus();
  await signalSource.press("ArrowUp");
  await expect(signalSource).toHaveValue("globular-for-the-time-being");
});

test("INFO can close, reopen, and exposes stable signal content", async ({
  page,
}) => {
  const infoPanel = page.locator(".visual-feed-window");
  await expect(infoPanel).toBeVisible();
  await expect(page.getByLabel("Signal artwork")).toBeVisible();
  await expect(page.getByLabel("Energy signal level")).toBeVisible();
  await expect(page.getByLabel("Kick signal level")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /About DeepSignals/ }),
  ).toBeVisible();

  await page
    .locator("label")
    .filter({ hasText: /^Info$/ })
    .click();
  await expect(infoPanel).toBeHidden();
  await page
    .locator("label")
    .filter({ hasText: /^Info$/ })
    .click();
  await expect(infoPanel).toBeVisible();
});

test("representative environments switch without losing the player", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const environment = page.getByLabel("Visual environment");
  const cases = [
    ["Psy Jungle", "uv-reactive-jungle"],
    ["Signal Runner", "signal-runner"],
    ["Race to the Signal Nexus", "neon-hyper-racer"],
    ["The Signal Nexus", "cosmic-nexus"],
    ["Deep Space Drift", "alien-megastructure-transit"],
    ["Signal Tunnel", "signal-tunnel"],
  ] as const;

  for (const [label, id] of cases) {
    await environment.selectOption({ label });
    await expect(
      page.locator(`.player-shell[data-theme="${id}"]`),
    ).toBeVisible();
    await expectSaneGeometry(
      page,
      page.locator(".player-shell"),
      `${label} player shell`,
    );
    await expect(page.locator(".floating-player-panel")).toBeVisible();
  }

  await environment.selectOption({ label: "Deep Space Drift" });
  await expect.poll(() =>
    page.evaluate(() => {
      const preferences = window.localStorage.getItem(
        "deepsignals.player.preferences.v3",
      );
      return preferences ? JSON.parse(preferences).selectedThemeId : null;
    }),
  ).toBe("alien-megastructure-transit");
  await page.reload();
  await expect(page.getByLabel("Visual environment")).toHaveValue(
    "alien-megastructure-transit",
  );
});

test("CHROMA and MOTION toggle independently", async ({ page }) => {
  const chroma = page.getByLabel("Toggle environment chroma effects");
  const motion = page.getByLabel("Motion");
  const initialMotion = await motion.isChecked();
  const initialChroma = await chroma.isChecked();

  await page
    .locator("label")
    .filter({ hasText: /^Chroma$/ })
    .click();
  await expect(chroma).toBeChecked({ checked: !initialChroma });
  await expect(motion).toBeChecked({ checked: initialMotion });
  await expect(page.locator(".player-shell")).toBeVisible();
  await page
    .locator("label")
    .filter({ hasText: /^Chroma$/ })
    .click();

  await page
    .locator("label")
    .filter({ hasText: /^Motion$/ })
    .click();
  await expect(motion).toBeChecked({ checked: !initialMotion });
  await expect(chroma).toBeChecked({ checked: initialChroma });
  await expect(page.locator(".player-shell")).toBeVisible();
  await page
    .locator("label")
    .filter({ hasText: /^Motion$/ })
    .click();
});
