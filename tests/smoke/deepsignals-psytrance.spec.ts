import type { Page } from "@playwright/test";
import { test, expect } from "../support/test";
import { instrumentAudio, readAudio } from "../support/audioProbe";
import { createAzuraCastNowPlayingConfig, parseAzuraCastNowPlaying } from "../../src/app/azuraCastNowPlaying";
import { DEEPSIGNALS_NOW_PLAYING_CONFIG } from "../../src/app/useDeepSignalsNowPlaying";

const ID = "deepsignals-psytrance";
const NAME = "DeepSignals.FM Psytrance";
const API = "https://a6.asurahosting.com/api/nowplaying/764";
const STREAM = "https://a6.asurahosting.com:7530/radio.mp3";
const PLAYBACK_STREAM = `${STREAM}?_ic2=1`;
const ART = "https://a6.asurahosting.com/api/station/deepsignals.fm_psytrance/art/441768eb61a678fb00180412-1793051699.jpg";
const BRAND = "/branding/deepsignals-logo-player.webp";
const TRACK = "public\\audio\\demo\\illustrator-psychedelic-experience.mp3";
const ALCHEMYTH_URL = "https://open.spotify.com/artist/0a0snzS1l2QyQN9C3Wd35H";
const fixture = {
  is_online: true,
  station: {
    id: 764,
    mounts: [{ url: STREAM, bitrate: 192, listeners: { current: 1 } }],
  },
  listeners: { current: 999 },
  now_playing: {
    sh_id: 45433802,
    played_at: 1793053306,
    song: {
      id: "909035440c9253c28ff5f0b90f6184d6",
      artist: "Biomekanik",
      title: "Symphony of Noises",
      album: "Cinematech",
      art: ART,
    },
  },
};
const transmission = (page: Page) => page.locator(".track-marquee__live");
const image = (page: Page) => page.locator(".visual-feed-window__artwork");
const listeners = (page: Page) => page.locator(".visual-feed-window__metric--listeners .visual-feed-window__metric-value");
const bitrate = (page: Page) => page.locator(".visual-feed-window__metric--bitrate .visual-feed-window__metric-value");

async function selectStation(page: Page) {
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({ selectedAudioSourceId: "demo-psychedelic-experience" }),
    );
  }, "deepsignals.player.preferences.v3");
  await page.goto("/player/");
  await page.getByLabel("Signal source").selectOption(ID);
  await page.getByLabel("Toggle signal info").check();
}

test("DeepSignals AzuraCast response selects the configured mount and preserves API fields", () => {
  const parse = (value: unknown) => parseAzuraCastNowPlaying(value, { nowPlayingUrl: API, streamUrl: STREAM });
  const snapshot = parse(fixture)!;
  expect(snapshot.metadata).toMatchObject({
    sourceUrl: API, artist: "Biomekanik", title: "Symphony of Noises",
    album: "Cinematech", artworkUrl: ART,
  });
  expect(snapshot.telemetry).toEqual({ listeners: 1, bitrateKbps: 192 });
  expect(parse({ ...fixture, station: { mounts: [{ url: "https://example.com/other", bitrate: 320 }] } })?.telemetry).toBeNull();
  expect(parse({ ...fixture, is_online: false })).toMatchObject({ metadata: null, telemetry: null });
  expect(parse({ ...fixture, now_playing: null })?.metadata).toBeNull();
});

test("DeepSignals polls faster without HTTP caching while shared AzuraCast defaults stay unchanged", () => {
  expect(DEEPSIGNALS_NOW_PLAYING_CONFIG).toMatchObject({
    sourceId: ID, nowPlayingUrl: API, pollMs: 10_000, hiddenPollMs: 60_000,
    cache: "no-store", refreshOnVisible: true,
  });
  const shared = createAzuraCastNowPlayingConfig("other", { nowPlayingUrl: "https://example.com/api", streamUrl: STREAM });
  expect(shared).toMatchObject({ pollMs: 20_000, hiddenPollMs: 60_000, cache: "default" });
  expect(shared).not.toHaveProperty("refreshOnVisible");
});

test("DeepSignals playlist attribution uses exact matches without changing song metadata or shared parsing", () => {
  const cases = [
    { playlist: "Mittai Music", sourceLink: { url: "https://mittaimusic.bandcamp.com/", label: "Mittai Music" } },
    { playlist: "Snee-Nee-Iq", sourceLink: { url: "https://snee-nee-iq.bandcamp.com/music", label: "Snee-Nee-Iq" } },
    { playlist: "Ektoplazm — Psytrance Rotation", sourceLink: { url: "https://ektoplazm.com/", label: "ektoplazm.com" } },
    ...["", undefined, null, "Psytrance rotation", "mittai music", "Mittai Music ", "snee-nee-iq", "Snee-Nee-Iq ", "Ektoplazm - Psytrance Rotation"]
      .map((playlist) => ({ playlist, sourceLink: undefined })),
  ];
  const baseline = DEEPSIGNALS_NOW_PLAYING_CONFIG.parse(fixture)!;
  for (const { playlist, sourceLink } of cases) {
    const response = { ...fixture, now_playing: { ...fixture.now_playing, playlist } };
    const snapshot = DEEPSIGNALS_NOW_PLAYING_CONFIG.parse(response)!;
    expect(snapshot.metadata?.sourceLink).toEqual(sourceLink);
    expect(snapshot.metadata).toMatchObject({
      sourceUrl: API, artist: "Biomekanik", title: "Symphony of Noises",
      album: "Cinematech", artworkUrl: ART,
    });
    expect(snapshot.telemetry).toEqual(baseline.telemetry);
    expect(snapshot.changeKey === baseline.changeKey).toBe(!sourceLink);
    expect(snapshot.metadata?.changeKey === baseline.metadata?.changeKey).toBe(!sourceLink);
    expect(parseAzuraCastNowPlaying(response, { nowPlayingUrl: API, streamUrl: STREAM })?.metadata)
      .not.toHaveProperty("sourceLink");
  }
});

test("Psyko-Trance attribution requires an exact normalized playlist and artist", () => {
  const cases = [
    { playlist: "Psyko-Trance Records", artist: "AlcheMyth", mapped: true },
    { playlist: "  psyko-TRANCE RECORDS  ", artist: "  aLCHEMYTH  ", mapped: true },
    { playlist: "Psyko-Trance Records", artist: "Another Artist", mapped: false },
    { playlist: "Psyko-Trance Records", artist: "AlcheMyth & Another Artist", mapped: false },
    { playlist: "Psyko-Trance Records", artist: undefined, mapped: false },
    { playlist: "Other playlist", artist: "AlcheMyth", mapped: false },
    { playlist: "Psyko-Trance Records extra", artist: "AlcheMyth", mapped: false },
    { playlist: undefined, artist: "AlcheMyth", mapped: false },
    { playlist: null, artist: "AlcheMyth", mapped: false },
  ];
  for (const { playlist, artist, mapped } of cases) {
    const response = {
      ...fixture,
      now_playing: { ...fixture.now_playing, playlist, song: { ...fixture.now_playing.song, artist } },
    };
    const snapshot = DEEPSIGNALS_NOW_PLAYING_CONFIG.parse(response)!;
    const baseline = parseAzuraCastNowPlaying(response, { nowPlayingUrl: API, streamUrl: STREAM })!;
    expect(snapshot.metadata?.sourceLink).toEqual(mapped
      ? { url: ALCHEMYTH_URL, label: "AlcheMyth on Spotify" }
      : undefined);
    expect(snapshot.metadata?.artist).toBe(artist?.trim() || undefined);
    expect(snapshot.metadata?.artworkUrl).toBe(ART);
    expect(snapshot.changeKey === baseline.changeKey).toBe(!mapped);
    expect(snapshot.metadata?.changeKey === baseline.metadata?.changeKey).toBe(!mapped);
  }
});

test("Psyko-Trance resolves the supplied artist destinations and track exceptions", () => {
  const cases = [
    { artist: "Elvispeker", title: "Mr. Magoo", id: "6Zt1hjGPfXY6FSWYXXdZhL", label: "Elvispeker" },
    { artist: "  ELVISPEKER ", title: "  mr. MAGOO  ", id: "6Zt1hjGPfXY6FSWYXXdZhL", label: "Elvispeker" },
    { artist: "Elvispeker", title: "Desert Impulse", id: "3I7Knrh3dU2J2HM2dbef4u", label: "Elvispeker" },
    { artist: "Elvispeker", title: "Dunes And Peyote", id: "3I7Knrh3dU2J2HM2dbef4u", label: "Elvispeker" },
    { artist: "Spiralmynd", title: "Awakening", id: "21cvbCw9LymPBJtwdzYvgW", label: "Spiralmynd" },
    { artist: "Spiralmynd", title: "Moksha", id: "21cvbCw9LymPBJtwdzYvgW", label: "Spiralmynd" },
    { artist: "Spiralmynd", title: "Samsara", id: "21cvbCw9LymPBJtwdzYvgW", label: "Spiralmynd" },
    { artist: "Triscele", title: "Corsair", id: "4SKBU6Dzedns3sfF71cKRh", label: "Triscele" },
    { artist: "Triscele", title: "Gnome Universe", id: "4SKBU6Dzedns3sfF71cKRh", label: "Triscele" },
    { artist: "Triscele", title: "Moth", id: "4SKBU6Dzedns3sfF71cKRh", label: "Triscele" },
    { artist: "Triscele", title: "Space Unreal", id: "4SKBU6Dzedns3sfF71cKRh", label: "Triscele" },
    { artist: "Ferno Style", title: "Techno (Triscele RMX)", id: "4SKBU6Dzedns3sfF71cKRh", label: "Triscele" },
    { artist: "Uranio", title: "Lovesta", id: "4qA9tVEROncwP1NU1Zj8ns", label: "Uranio" },
    { artist: "Space Fly", title: "Frozen Crown", id: "1VaLGarluNO8D8oBcTkdZ2", label: "Space Fly" },
    { artist: "Space Fly", title: "Ice's Queen", id: "1VaLGarluNO8D8oBcTkdZ2", label: "Space Fly" },
    { artist: "Space Fly", title: "King of Fire", id: "1VaLGarluNO8D8oBcTkdZ2", label: "Space Fly" },
    { artist: "Space Fly", title: "Realm Circle", id: "1VaLGarluNO8D8oBcTkdZ2", label: "Space Fly" },
    { artist: "Space Fly", title: "Zenith", id: "1VaLGarluNO8D8oBcTkdZ2", label: "Space Fly" },
    { artist: "Elvispeker", title: "Another track" },
    { artist: "Elvispeker", title: "Mr. Magoo remix" },
    { artist: "Another Artist", title: "Mr. Magoo" },
    { artist: "Ferno Style", title: "Another track" },
    { artist: "Ferno Style", title: "Techno (Triscele RMX) extended" },
    { artist: "Space Fly Project", title: "Frozen Crown" },
  ];
  for (const { artist, title, id, label } of cases) {
    const response = {
      ...fixture,
      now_playing: { ...fixture.now_playing, playlist: "Psyko-Trance Records", song: { ...fixture.now_playing.song, artist, title } },
    };
    const snapshot = DEEPSIGNALS_NOW_PLAYING_CONFIG.parse(response)!;
    expect(snapshot.metadata?.sourceLink).toEqual(id
      ? { url: `https://open.spotify.com/artist/${id}`, label: `${label} on Spotify` }
      : undefined);
    expect(snapshot.metadata).toMatchObject({ artist: artist.trim(), title: title.trim(), artworkUrl: ART });
    const otherPlaylist = DEEPSIGNALS_NOW_PLAYING_CONFIG.parse({
      ...response, now_playing: { ...response.now_playing, playlist: "Other playlist" },
    });
    expect(otherPlaylist?.metadata?.sourceLink).toBeUndefined();
  }
});

test("production enables Psytrance and restores its persisted selection without unlaunched entries", async ({ page }, testInfo) => {
  test.skip(testInfo.config.metadata.development === true, "Production preview only");
  await page.route(API, (route) => route.fulfill({ json: fixture }));
  await page.route(ART, (route) => route.fulfill({ status: 404 }));
  await page.addInitScript((id) => {
    localStorage.setItem("deepsignals.player.preferences.v3", JSON.stringify({ selectedAudioSourceId: id }));
  }, ID);
  await page.goto("/player/");
  const group = page.locator('optgroup[label="DEEPSIGNALS.FM"]');
  await expect(group.locator(`option[value="${ID}"]`)).toHaveText(NAME);
  await expect(group.locator(`option[value="${ID}"]`)).toBeEnabled();
  await expect(group.locator("option")).toHaveCount(1);
  await expect(page.getByLabel("Signal source")).toHaveValue(ID);
  await expect(transmission(page)).toHaveText("Biomekanik — Symphony of Noises");
  await expect(page.locator('option[value="psyndora-chillout"]')).toBeEnabled();
});

test.describe("DeepSignals production and development station", () => {
  test.beforeEach(({ pageErrors }) => {
    expect(pageErrors).toEqual([]);
  });

  test("track-specific Spotify links update together across track transitions", async ({ page }) => {
    await page.clock.install();
    let artist = "Elvispeker";
    let title = "Mr. Magoo";
    await page.route(API, (route) => route.fulfill({ json: {
      ...fixture,
      now_playing: { ...fixture.now_playing, playlist: "Psyko-Trance Records", song: { ...fixture.now_playing.song, artist, title } },
    } }));
    await page.route(ART, (route) => route.fulfill({
      path: "public\\branding\\deepsignals-logo-square.png", contentType: "image/png",
    }));
    await selectStation(page);
    const source = page.locator(".visual-feed-window__source-link");
    const artwork = page.locator(".visual-feed-window__artwork-link");
    for (const next of [
      { artist: "Elvispeker", title: "Mr. Magoo", id: "6Zt1hjGPfXY6FSWYXXdZhL", label: "Elvispeker" },
      { artist: "Elvispeker", title: "Desert Impulse", id: "3I7Knrh3dU2J2HM2dbef4u", label: "Elvispeker" },
      { artist: "Ferno Style", title: "Techno (Triscele RMX)", id: "4SKBU6Dzedns3sfF71cKRh", label: "Triscele" },
      { artist: "Ferno Style", title: "Another track", id: undefined, label: undefined },
    ]) {
      artist = next.artist;
      title = next.title;
      await page.clock.fastForward(10_100);
      await expect(transmission(page)).toHaveText(`${artist} — ${title}`);
      const url = next.id ? `https://open.spotify.com/artist/${next.id}` : "https://deepsignals.fm/";
      for (const link of [source, artwork]) {
        await expect(link).toHaveAttribute("href", url);
      }
      await expect(artwork).toHaveAttribute("title", `Visit ${next.label ?? "DeepSignals.FM"}${next.label ? " on Spotify" : ""}`);
      await expect(image(page)).toHaveAttribute("src", ART);
    }
  });

  test("playlist transitions update both link destinations and labels without changing AzuraCast artwork", async ({ page }) => {
    await page.clock.install();
    let playlist: string | undefined = "Mittai Music";
    let artist = fixture.now_playing.song.artist;
    let title = fixture.now_playing.song.title;
    let calls = 0;
    let fail = false;
    await page.route(API, (route) => {
      calls++;
      return fail ? route.fulfill({ status: 503 }) : route.fulfill({ json: {
        ...fixture,
        now_playing: {
          ...fixture.now_playing,
          ...(playlist === undefined ? {} : { playlist }),
          song: { ...fixture.now_playing.song, artist, title },
        },
      } });
    });
    await page.route(ART, (route) => route.fulfill({
      path: "public\\branding\\deepsignals-logo-square.png", contentType: "image/png",
    }));
    await page.route("https://a3.asurahosting.com/api/nowplaying/triplag", (route) => route.fulfill({
      json: { ...fixture, now_playing: {
        ...fixture.now_playing, playlist: "Psyko-Trance Records",
        song: { ...fixture.now_playing.song, artist: "AlcheMyth" },
      } },
    }));
    await selectStation(page);
    const source = page.locator(".visual-feed-window__source-link");
    const artwork = page.locator(".visual-feed-window__artwork-link");
    const about = page.locator(".visual-feed-window__about-link");
    const checkLinks = async (url: string, label?: string) => {
      for (const link of [source, artwork]) {
        await expect(link).toHaveAttribute("href", url);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
        if (label) {
          await expect(link).toHaveAttribute("title", `Visit ${label}`);
          await expect(link).toHaveAccessibleName(`Visit ${label}`);
        }
      }
      if (!label) {
        await expect(source).not.toHaveAttribute("title");
        await expect(source).toHaveAccessibleName(`Open source for ${title}`);
        await expect(artwork).toHaveAttribute("title", "Visit DeepSignals.FM");
        await expect(artwork).toHaveAccessibleName("Visit DeepSignals.FM");
      }
      await expect(about).toHaveAttribute("href", "/about/");
      await expect(about).toHaveAccessibleName("About DeepSignals.FM - opens in a new tab");
    };
    await checkLinks("https://mittaimusic.bandcamp.com/", "Mittai Music");
    for (const next of [
      { playlist: "Psyko-Trance Records", artist: "AlcheMyth", url: ALCHEMYTH_URL, label: "AlcheMyth on Spotify" },
      { playlist: "Psyko-Trance Records", artist: "Another Artist", url: "https://deepsignals.fm/", label: undefined },
      { playlist: "Other playlist", artist: "AlcheMyth", url: "https://deepsignals.fm/", label: undefined },
      { playlist: "Snee-Nee-Iq", artist: "Snee-Nee-Iq", url: "https://snee-nee-iq.bandcamp.com/music", label: "Snee-Nee-Iq" },
      { playlist: "Other playlist", artist: "Snee-Nee-Iq", url: "https://deepsignals.fm/", label: undefined },
      { playlist: "Mittai Music", artist: "Snee-Nee-Iq", url: "https://mittaimusic.bandcamp.com/", label: "Mittai Music" },
      { playlist: undefined, artist: "Snee-Nee-Iq", url: "https://deepsignals.fm/", label: undefined },
      { playlist: "Snee-Nee-Iq", artist: "Another Artist", url: "https://snee-nee-iq.bandcamp.com/music", label: "Snee-Nee-Iq" },
      { playlist: "Mittai Music", artist: "AlcheMyth", url: "https://mittaimusic.bandcamp.com/", label: "Mittai Music" },
      { playlist: "  psyko-trance records  ", artist: " alCHEMYTH ", url: ALCHEMYTH_URL, label: "AlcheMyth on Spotify" },
      { playlist: "Mittai Music", artist: "AlcheMyth", url: "https://mittaimusic.bandcamp.com/", label: "Mittai Music" },
      { playlist: "Psyko-Trance Records", artist: "AlcheMyth", url: ALCHEMYTH_URL, label: "AlcheMyth on Spotify" },
      { playlist: "Ektoplazm — Psytrance Rotation", artist: "AlcheMyth", url: "https://ektoplazm.com/", label: "ektoplazm.com" },
      { playlist: undefined, artist: "AlcheMyth", url: "https://deepsignals.fm/", label: undefined },
    ]) {
      playlist = next.playlist;
      artist = next.artist;
      const previousCalls = calls;
      await page.clock.fastForward(10_100);
      await expect.poll(() => calls).toBe(previousCalls + 1);
      await checkLinks(next.url, next.label);
      await expect(transmission(page)).toHaveText(`${artist.trim()} — ${title}`);
      await expect(image(page)).toHaveAttribute("src", ART);
    }

    artist = fixture.now_playing.song.artist;
    // Continue with the existing playlist and fallback transitions.
    for (const next of [
      { playlist: "Ektoplazm — Psytrance Rotation", url: "https://ektoplazm.com/", label: "ektoplazm.com" },
      { playlist: "", url: "https://deepsignals.fm/" },
      { playlist: "Mittai Music", url: "https://mittaimusic.bandcamp.com/", label: "Mittai Music" },
      { playlist: undefined, url: "https://deepsignals.fm/" },
      { playlist: "Ektoplazm — Psytrance Rotation", url: "https://ektoplazm.com/", label: "ektoplazm.com" },
      { playlist: "Psytrance rotation", url: "https://deepsignals.fm/" },
    ]) {
      playlist = next.playlist;
      if (!next.label) title = `Next track ${calls}`;
      const previousCalls = calls;
      await page.clock.fastForward(10_100);
      await expect.poll(() => calls).toBe(previousCalls + 1);
      await checkLinks(next.url, next.label);
      await expect(transmission(page)).toHaveText(`Biomekanik — ${title}`);
      await expect(image(page)).toHaveAttribute("src", ART);
    }

    playlist = "Psyko-Trance Records";
    artist = "AlcheMyth";
    await page.clock.fastForward(10_100);
    await checkLinks(ALCHEMYTH_URL, "AlcheMyth on Spotify");
    await page.getByLabel("Signal source").selectOption("triplag-darkpsy");
    for (const link of [source, artwork]) {
      await expect(link).toHaveAttribute("href", "https://triplag.com/webradio/");
    }
    await expect(source).not.toHaveAttribute("title");
    await expect(source).toHaveAccessibleName(`Open source for ${fixture.now_playing.song.title}`);
    await expect(artwork).toHaveAttribute("title", "Visit Triplag");
    await expect(artwork).toHaveAccessibleName("Visit Triplag");
    const stoppedAt = calls;
    await page.clock.fastForward(20_100);
    expect(calls).toBe(stoppedAt);

    playlist = undefined;
    artist = fixture.now_playing.song.artist;
    await page.getByLabel("Signal source").selectOption(ID);
    await expect(transmission(page)).toHaveText(`Biomekanik — ${title}`);
    await checkLinks("https://deepsignals.fm/");
    playlist = "Mittai Music";
    await page.clock.fastForward(10_100);
    await checkLinks("https://mittaimusic.bandcamp.com/", "Mittai Music");
    fail = true;
    await page.clock.fastForward(10_100);
    await expect(transmission(page)).toHaveText(NAME);
    title = NAME;
    await checkLinks("https://deepsignals.fm/");
    await expect(image(page)).toHaveAttribute("src", BRAND);
  });

  test("selects only in the DSFM group, updates metadata/art/stats in one poll and stops on switch", async ({ page, pageErrors }) => {
    await page.clock.install();
    let calls = 0;
    await page.route(API, (route) => {
      calls++;
      return route.fulfill({ json: calls === 1 ? fixture : {
        ...fixture,
        station: { mounts: [{ url: STREAM, bitrate: 192, listeners: { current: 0 } }] },
        now_playing: { ...fixture.now_playing, song: {
          ...fixture.now_playing.song, title: "Fragments of Reality", art: `${ART}?v=2`,
        } },
      } });
    });
    await page.route(`${ART}*`, (route) => route.request().url().includes("?v=2")
      ? route.fulfill({ status: 404 })
      : route.fulfill({ path: "public\\branding\\deepsignals-logo-square.png", contentType: "image/png" }));
    await selectStation(page);
    await expect(page.locator(`option[value="${ID}"]`)).toHaveCount(1);
    await expect(page.locator(`optgroup[label="DEEPSIGNALS.FM"] option[value="${ID}"]`)).toBeEnabled();
    await expect(page.locator('option[value="deepsignals-chillout-coming-soon"]')).toHaveCount(0);
    await expect(page.getByLabel("Seek playback")).toHaveCount(0);
    await expect(transmission(page)).toHaveText("Biomekanik — Symphony of Noises");
    await expect(listeners(page)).toHaveText("1");
    await expect(bitrate(page)).toHaveText("192");
    await expect(image(page)).toHaveAttribute("src", ART);
    await expect.poll(() => image(page).evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    await page.clock.fastForward(9_000);
    expect(calls).toBe(1);
    await page.clock.fastForward(1_100);
    await expect(transmission(page)).toHaveText("Biomekanik — Fragments of Reality");
    await expect(listeners(page)).toHaveText("0");
    await expect(image(page)).toHaveAttribute("src", BRAND);
    expect(calls).toBe(2);
    await page.getByLabel("Signal source").selectOption("psybient-sunset");
    await expect(transmission(page)).toHaveText("Psybient Sunset");
    await expect(listeners(page)).toHaveText("---");
    await expect(bitrate(page)).toHaveText("---");
    await page.clock.fastForward(60_000);
    expect(calls).toBe(2);
    expect(pageErrors).toEqual([]);
  });

  test("uses hidden polling cadence and clears API failures to existing fallbacks", async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => Object.defineProperty(document, "visibilityState", { get: () => "hidden" }));
    let calls = 0;
    const warnings: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "warning") warnings.push(message.text());
    });
    await page.route(API, (route) => {
      calls++;
      return calls === 1 ? route.fulfill({ json: fixture }) : route.fulfill({ status: 503 });
    });
    await page.route(ART, (route) => route.fulfill({ status: 404 }));
    await selectStation(page);
    await expect(transmission(page)).toHaveText("Biomekanik — Symphony of Noises");
    await page.clock.fastForward(59_000);
    expect(calls).toBe(1);
    await page.clock.fastForward(1_100);
    await expect(transmission(page)).toHaveText(NAME);
    await expect(image(page)).toHaveAttribute("src", BRAND);
    await expect(listeners(page)).toHaveText("---");
    await expect(bitrate(page)).toHaveText("---");
    expect(warnings.some((warning) => warning.includes(`${ID} Now Playing metadata unavailable`))).toBe(true);
  });

  test("refreshes immediately when a hidden tab becomes visible, then resumes the visible cadence", async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => {
      let state: DocumentVisibilityState = "hidden";
      Object.defineProperty(document, "visibilityState", { get: () => state });
      (window as unknown as { setVisibility: (next: DocumentVisibilityState) => void }).setVisibility = (next) => {
        state = next;
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });
    let calls = 0;
    await page.route(API, (route) => {
      calls++;
      return route.fulfill({ json: calls === 1 ? fixture : {
        ...fixture,
        now_playing: { ...fixture.now_playing, song: { ...fixture.now_playing.song, title: `Track ${calls}` } },
      } });
    });
    await page.route(`${ART}*`, (route) => route.fulfill({ status: 404 }));
    const setVisibility = (next: DocumentVisibilityState) => page.evaluate(
      (value) => (window as unknown as { setVisibility: (next: DocumentVisibilityState) => void }).setVisibility(value),
      next,
    );
    await selectStation(page);
    await expect(transmission(page)).toHaveText("Biomekanik — Symphony of Noises");
    await page.clock.fastForward(30_000);
    expect(calls).toBe(1);
    await setVisibility("visible");
    await expect(transmission(page)).toHaveText("Biomekanik — Track 2");
    expect(calls).toBe(2);
    await page.clock.fastForward(9_000);
    expect(calls).toBe(2);
    await page.clock.fastForward(1_100);
    await expect(transmission(page)).toHaveText("Biomekanik — Track 3");
    await setVisibility("hidden");
    await setVisibility("visible");
    await expect(transmission(page)).toHaveText("Biomekanik — Track 4");
    await page.getByLabel("Signal source").selectOption("psybient-sunset");
    await expect(transmission(page)).toHaveText("Psybient Sunset");
    await setVisibility("hidden");
    await setVisibility("visible");
    await page.clock.fastForward(60_000);
    expect(calls).toBe(4);
  });

  test("aborts pending metadata and ignores stale responses after station switching", async ({ page }) => {
    await page.clock.install();
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    let calls = 0;
    let aborted = false;
    let finished = false;
    page.on("requestfailed", (request) => {
      if (request.url() === API) aborted = true;
    });
    await page.route(API, async (route) => {
      calls++;
      if (calls === 1) {
        await pending;
        await route.fulfill({ json: fixture });
        finished = true;
      } else {
        await route.fulfill({ json: { ...fixture, now_playing: { song: { title: "Fresh track" } } } });
      }
    });
    await selectStation(page);
    await expect.poll(() => calls).toBe(1);
    await page.getByLabel("Signal source").selectOption("psybient-sunset");
    await expect(transmission(page)).toHaveText("Psybient Sunset");
    await expect.poll(() => aborted).toBe(true);
    await page.clock.fastForward(60_000);
    expect(calls).toBe(1);
    await page.getByLabel("Signal source").selectOption(ID);
    await expect(transmission(page)).toHaveText("Fresh track");
    release();
    await expect.poll(() => finished).toBe(true);
    await expect(transmission(page)).toHaveText("Fresh track");
    await page.goto("/about/");
    await page.clock.fastForward(60_000);
    expect(calls).toBe(2);
  });

  async function verifyPlayback(page: Page) {
    await page.getByLabel("Visual environment").selectOption("neon-hyper-racer");
    const measurements = [];
    for (const id of [ID, "demo-psychedelic-experience", ID]) {
      await page.getByLabel("Signal source").selectOption(id);
      expect((await readAudio(page)).paused).toBe(true);
      await page.getByRole("button", { name: "Play", exact: true }).click();
      await expect.poll(async () => (await readAudio(page)).rms, { timeout: 30_000 }).toBeGreaterThan(0.00001);
      await expect.poll(async () => (await readAudio(page)).runtime?.audio.energy ?? 0).toBeGreaterThan(0);
      await expect.poll(async () => (await readAudio(page)).runtime?.environment.motionSpeed ?? 0).toBeGreaterThan(0);
      const first = await readAudio(page);
      await expect.poll(async () => (await readAudio(page)).frequencySum).not.toBe(first.frequencySum);
      const audio = await readAudio(page);
      if (id === ID) expect(audio.src).toBe(PLAYBACK_STREAM);
      expect([audio.elementCount, audio.analyserCount, audio.sourceCount]).toEqual([1, 1, 1]);
      expect(audio.contextStates).toEqual(["running"]);
      expect(audio.error).toBeNull();
      expect(audio.assignments.every((assignment) => assignment.crossOrigin === "anonymous")).toBe(true);
      measurements.push({ id, rms: audio.rms, fft: audio.frequencySum, energy: audio.runtime?.audio.energy });
    }
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect.poll(async () => (await readAudio(page)).rms).toBe(0);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(async () => (await readAudio(page)).rms).toBeGreaterThan(0.00001);
    await page.getByRole("slider", { name: "Volume", exact: true }).fill("0");
    await expect.poll(async () => (await readAudio(page)).frequencySum).toBe(0);
    await expect.poll(async () => (await readAudio(page)).runtime?.environment.motionSpeed ?? Infinity).toBeLessThan(1);
    await page.getByRole("slider", { name: "Volume", exact: true }).fill("1");
    await expect.poll(async () => (await readAudio(page)).rms).toBeGreaterThan(0.00001);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    console.log("DeepSignals shared-graph measurements:", JSON.stringify(measurements));
  }

  test("preserves playback, shared analysis, controls and station switching", async ({ page }) => {
    test.setTimeout(90_000);
    await instrumentAudio(page);
    await page.route(PLAYBACK_STREAM, (route) => route.fulfill({
      path: TRACK, contentType: "audio/mpeg", headers: { "Access-Control-Allow-Origin": "*" },
    }));
    await page.route(API, (route) => route.fulfill({ json: fixture }));
    await page.route(ART, (route) => route.fulfill({ status: 404 }));
    await selectStation(page);
    await verifyPlayback(page);
  });

  for (const [browserName, userAgent] of [
    ["Safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"],
    ["iOS Chrome", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1"],
  ]) {
    test.describe(`${browserName} server-redirect compatibility (Chromium engine)`, () => {
      test.use({ userAgent });

      test("bypasses the non-CORS redirect on Play and resume while preserving canonical mount metadata", async ({ page }) => {
        await instrumentAudio(page);
        const requested: string[] = [];
        await page.route(`${STREAM}*`, (route) => {
          requested.push(route.request().url());
          return route.request().url() === STREAM
            ? route.fulfill({ status: 302, headers: { Location: PLAYBACK_STREAM } })
            : route.fulfill({ path: TRACK, contentType: "audio/mpeg", headers: { "Access-Control-Allow-Origin": "*" } });
        });
        await page.route(API, (route) => route.fulfill({ json: fixture }));
        await page.route(ART, (route) => route.fulfill({ status: 404 }));
        await selectStation(page);
        await expect(transmission(page)).toHaveText("Biomekanik — Symphony of Noises");
        await expect(listeners(page)).toHaveText("1");
        for (let attempt = 0; attempt < 2; attempt++) {
          await page.getByRole("button", { name: "Play", exact: true }).click();
          await expect.poll(async () => (await readAudio(page)).rms).toBeGreaterThan(0.00001);
          expect((await readAudio(page)).src).toBe(PLAYBACK_STREAM);
          await page.getByRole("button", { name: "Pause", exact: true }).click();
        }
        expect(requested.length).toBeGreaterThanOrEqual(2);
        expect(requested.every((url) => url === PLAYBACK_STREAM)).toBe(true);
      });

      test("real DeepSignals stream avoids the Safari-UA redirect and supplies analysable audio", async ({ page }) => {
        test.skip(process.env.DSFM_LIVE_STREAM_TEST !== "1", "Opt-in live network test; user agent coverage, not physical Safari");
        await instrumentAudio(page);
        await selectStation(page);
        const responsePromise = page.waitForResponse(PLAYBACK_STREAM);
        await page.getByRole("button", { name: "Play", exact: true }).click();
        const response = await responsePromise;
        expect(response.status()).toBe(200);
        expect(response.request().redirectedFrom()).toBeNull();
        expect(await response.headerValue("access-control-allow-origin")).toBe(new URL(page.url()).origin);
        await expect.poll(async () => (await readAudio(page)).rms, { timeout: 20_000 }).toBeGreaterThan(0.00001);
        await expect(transmission(page)).not.toHaveText(NAME);
        expect((await readAudio(page)).error).toBeNull();
        await page.getByRole("button", { name: "Pause", exact: true }).click();
      });
    });
  }

  test("audio and metadata remain available when AudioContext is unavailable", async ({ page }) => {
    await instrumentAudio(page);
    await page.addInitScript(() => Object.defineProperty(window, "AudioContext", { value: undefined }));
    await page.route(PLAYBACK_STREAM, (route) => route.fulfill({
      path: TRACK, contentType: "audio/mpeg", headers: { "Access-Control-Allow-Origin": "*" },
    }));
    await page.route(API, (route) => route.fulfill({ json: fixture }));
    await page.route(ART, (route) => route.fulfill({ status: 404 }));
    await selectStation(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect.poll(async () => (await readAudio(page)).currentTime).toBeGreaterThan(0.2);
    expect((await readAudio(page)).analyserCount).toBe(0);
    await expect(transmission(page)).toHaveText("Biomekanik — Symphony of Noises");
    await expect(page.locator(".floating-player-panel__audio-error")).toHaveCount(0);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
  });

  test("real DeepSignals stream plays with metadata, artwork, telemetry and reactive audio", async ({ page }) => {
    test.skip(process.env.DSFM_LIVE_STREAM_TEST !== "1", "Opt-in live network test");
    test.setTimeout(120_000);
    await instrumentAudio(page);
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    const responsePromise = page.waitForResponse(API);
    await selectStation(page);
    const response = await responsePromise;
    expect(response.ok()).toBe(true);
    const snapshot = parseAzuraCastNowPlaying(await response.json(), { nowPlayingUrl: API, streamUrl: STREAM })!;
    expect(snapshot.metadata?.title).toBeTruthy();
    expect(snapshot.metadata?.artworkUrl).toBeTruthy();
    await expect(transmission(page)).toContainText(snapshot.metadata!.title);
    await expect(image(page)).toHaveAttribute("src", snapshot.metadata!.artworkUrl!);
    await expect.poll(() => image(page).evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    await expect(listeners(page)).toHaveText(String(snapshot.telemetry!.listeners));
    await expect(bitrate(page)).toHaveText(String(snapshot.telemetry!.bitrateKbps));
    await verifyPlayback(page);
    expect(errors).toEqual([]);
  });
});
