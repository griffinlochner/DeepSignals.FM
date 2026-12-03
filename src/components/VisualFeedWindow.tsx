import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
} from "react";
import "./visualFeedWindow.css";
import { publicAssetUrl } from "../app/publicAssetUrl";
import {
  applyChromaHueResponse,
  mapSmoothedEnergyToHue,
} from "../app/sharedChroma";
import type { AudioReactiveSnapshot, AudioSource } from "../app/playerTypes";
import type { TrackSignalMetadata } from "../app/trackSignalMetadata";
import { useTrackSignalMetadata } from "../app/useTrackSignalMetadata";
import type { ThemeVisualFeedFrameProps } from "../themes/themeTypes";

const BRAND_FALLBACK_ARTWORK_URL = publicAssetUrl(
  "/branding/deepsignals-logo-player.webp",
);

type VisualFeedWindowProps = {
  open: boolean;
  dockMode: "right" | "bottom";
  playerCollapsed?: boolean;
  selectedTrackSource: AudioSource | null;
  metadataOverride?: TrackSignalMetadata | null;
  listeners?: number | null;
  bitrateKbps?: number | null;
  audioSnapshot?: AudioReactiveSnapshot;
  getLatestSnapshot?: () => AudioReactiveSnapshot;
  analysisStatus?: string;
  playbackStatus?: string;
  chromaEnabled?: boolean;
  fps?: number | null;
  Frame?: ComponentType<ThemeVisualFeedFrameProps>;
  className?: string;
};

function DefaultFrame({ children }: ThemeVisualFeedFrameProps) {
  return <>{children}</>;
}

function ExternalLinkIcon() {
  return (
    <svg
      className="visual-feed-window__external-link-icon"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M9 2h5v5" />
      <path d="M14 2 8 8" />
      <path d="M13 9v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4" />
    </svg>
  );
}

const SIGNAL_RUNNER_MESSAGES = [
  { text: "WELCOME TO", color: "white", joined: false },
  { text: "DEEP", color: "green", joined: false },
  { text: "SIGNALS", color: "cyan", joined: true },
  { text: ".FM", color: "salmon", joined: true },
  { text: "TUNE IN.", color: "green", joined: false },
  { text: "TRANSMIT.", color: "cyan", joined: false },
  { text: "TRANSCEND.", color: "salmon", joined: false },
] as const;

function SignalInfoMarquee() {
  const renderMessage = (copyIndex: number) => (
    <span className="visual-feed-window__marquee-group" key={copyIndex}>
      {SIGNAL_RUNNER_MESSAGES.map((message) => (
        <span key={`${copyIndex}-${message.text}`}>
          <span
            className={`visual-feed-window__marquee-part visual-feed-window__marquee-part--${message.color}${message.joined ? " visual-feed-window__marquee-part--joined" : ""}`}
          >
            {message.text}
          </span>
          {message.text === ".FM" ? (
            <span
              className="visual-feed-window__marquee-spacer"
              aria-hidden="true"
            />
          ) : null}
          {message.text === "TRANSCEND." ? (
            <>
              <span
                className="visual-feed-window__marquee-spacer visual-feed-window__marquee-spacer--cluster"
                aria-hidden="true"
              />
              <span
                className="visual-feed-window__marquee-cluster"
                aria-hidden="true"
              >
                👽 🚀 🪐 ✦ ⌁ ∆
              </span>
            </>
          ) : null}
        </span>
      ))}
    </span>
  );

  return (
    <div
      className="visual-feed-window__marquee"
      aria-label="DeepSignals.FM message"
    >
      <div className="visual-feed-window__marquee-track" aria-hidden="true">
        {renderMessage(0)}
        {renderMessage(1)}
      </div>
      <span className="visual-feed-window__marquee-live" aria-live="polite">
        WELCOME TO DEEPSIGNALS.FM // TUNE IN. TRANSMIT. TRANSCEND. // Alien,
        rocket, planet, star, signal, delta.
      </span>
    </div>
  );
}

function VisualFeedWindow({
  open,
  dockMode,
  playerCollapsed,
  selectedTrackSource,
  metadataOverride,
  listeners,
  bitrateKbps,
  audioSnapshot,
  getLatestSnapshot,
  playbackStatus,
  chromaEnabled,
  fps,
  Frame,
  className,
}: VisualFeedWindowProps) {
  const contentId = useId();
  const [artworkFailures, setArtworkFailures] = useState<{
    preferredArtworkUrl: string;
    failedUrls: Set<string>;
  }>(() => ({ preferredArtworkUrl: "", failedUrls: new Set() }));
  const [liveSnapshot, setLiveSnapshot] = useState(audioSnapshot);
  const panelElementRef = useRef<HTMLElement | null>(null);
  const FrameComponent = Frame ?? DefaultFrame;
  const { status, metadata } = useTrackSignalMetadata(selectedTrackSource);
  const chromaReactive = chromaEnabled === true && playbackStatus === "playing";
  const preferredArtworkUrl =
    metadataOverride?.artworkUrl ??
    metadata?.artworkUrl ??
    selectedTrackSource?.artworkUrl ??
    BRAND_FALLBACK_ARTWORK_URL;
  const failedArtworkUrls =
    artworkFailures.preferredArtworkUrl === preferredArtworkUrl
      ? artworkFailures.failedUrls
      : new Set<string>();

  useEffect(() => {
    if (!open || !getLatestSnapshot) {
      return;
    }

    const publish = () => setLiveSnapshot(getLatestSnapshot());
    publish();
    const intervalHandle = window.setInterval(publish, 100);

    return () => window.clearInterval(intervalHandle);
  }, [getLatestSnapshot, open]);

  useEffect(() => {
    let frameId: number | null = null;
    let currentHue = 0;

    const updateHue = () => {
      const targetHue = chromaReactive
        ? mapSmoothedEnergyToHue(
            getLatestSnapshot?.().smoothedEnergy ?? 0,
          )
        : 0;
      currentHue = applyChromaHueResponse(currentHue, targetHue);
      panelElementRef.current?.style.setProperty(
        "--visual-feed-chroma-hue",
        `${currentHue}deg`,
      );
      frameId = window.requestAnimationFrame(updateHue);
    };

    updateHue();

    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [chromaReactive, getLatestSnapshot]);

  if (!open) {
    return null;
  }

  const resolvedTitle =
    metadataOverride?.title ||
    metadata?.title ||
    selectedTrackSource?.title ||
    selectedTrackSource?.displayName ||
    "Signal source unavailable";
  const sourceLink =
    selectedTrackSource?.id === "deepsignals-psytrance"
      ? metadataOverride?.sourceLink
      : undefined;
  const artworkLinkLabel = sourceLink?.label ?? (
    selectedTrackSource?.kind === "live-stream"
      ? selectedTrackSource.sourceLinkLabel ?? selectedTrackSource.displayName
      : resolvedTitle);
  const artworkUrl =
    [
      metadataOverride?.artworkUrl,
      metadata?.artworkUrl,
      selectedTrackSource?.artworkUrl,
      BRAND_FALLBACK_ARTWORK_URL,
    ].find((candidate) => candidate && !failedArtworkUrls.has(candidate)) ??
    null;
  const isBrandFallback = artworkUrl === BRAND_FALLBACK_ARTWORK_URL;
  const isLoading = status === "loading";
  const fallbackLabel = isLoading
    ? `Loading cover artwork for ${resolvedTitle}`
    : `Cover artwork unavailable for ${resolvedTitle}`;
  const externalSourceUrl =
    selectedTrackSource?.kind === "live-stream"
      ? sourceLink?.url ?? selectedTrackSource.sourceUrl
      : undefined;
  const artworkImage = artworkUrl ? (
    <img
      className={[
        "visual-feed-window__artwork",
        selectedTrackSource?.kind === "live-stream" && !isBrandFallback
          ? "visual-feed-window__artwork--live-station"
          : "",
      ]
        .filter(Boolean)
        .join(" ")}
      src={artworkUrl}
      alt={
        isBrandFallback
          ? "DeepSignals.FM"
          : `Cover artwork for ${resolvedTitle}`
      }
      onError={() => {
        setArtworkFailures((current) => {
          const failedUrls =
            current.preferredArtworkUrl === preferredArtworkUrl
              ? new Set(current.failedUrls)
              : new Set<string>();
          failedUrls.add(artworkUrl);

          return { preferredArtworkUrl, failedUrls };
        });
      }}
    />
  ) : null;

  return (
    <section
      className={[
        "visual-feed-window",
        `visual-feed-window--dock-${dockMode}`,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label="Signal info panel"
      data-stage="open"
      data-player-collapsed={playerCollapsed ? "true" : "false"}
      data-chroma-reactive={chromaReactive}
      style={
        {
          "--visual-feed-reactive-energy": chromaReactive
            ? Math.max(0, Math.min(1, liveSnapshot?.smoothedEnergy ?? 0))
            : 0,
        } as CSSProperties
      }
      aria-hidden="false"
      ref={panelElementRef}
    >
      <header className="visual-feed-window__header">
        <div className="visual-feed-window__telemetry">
          <span className="visual-feed-window__fps" aria-label="Frames per second">
            <span className="visual-feed-window__metric-label">FPS</span>
            <span className="visual-feed-window__metric-value">
              {typeof fps === "number" ? fps : "---"}
            </span>
          </span>
          <span className="visual-feed-window__metric visual-feed-window__metric--listeners">
            <span className="visual-feed-window__metric-label">LISTENERS</span>
            <span className="visual-feed-window__metric-value">
              {typeof listeners === "number" ? listeners : "---"}
            </span>
          </span>
          <span className="visual-feed-window__metric visual-feed-window__metric--bitrate">
            <span className="visual-feed-window__metric-label">BITRATE</span>
            <span className="visual-feed-window__metric-value">
              {typeof bitrateKbps === "number" ? bitrateKbps : "---"}
            </span>
            <span className="visual-feed-window__metric-unit">kbps</span>
          </span>
        </div>
        {externalSourceUrl ? (
          <a
            className="visual-feed-window__source-link"
            href={externalSourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={sourceLink ? `Visit ${sourceLink.label}` : `Open source for ${resolvedTitle}`}
            title={sourceLink
              ? `Visit ${sourceLink.label}`
              : selectedTrackSource?.id === "esoterica-radio-s4"
                ? `Visit ${artworkLinkLabel}`
                : undefined}
          >
            SOURCE <ExternalLinkIcon />
          </a>
        ) : (
          <span className="visual-feed-window__source-link">
            SOURCE <ExternalLinkIcon />
          </span>
        )}
      </header>

      <div className="visual-feed-window__body" id={contentId}>
        <FrameComponent>
          <div
            className="visual-feed-window__viewport"
            aria-label="Signal artwork"
          >
            <div className="visual-feed-window__artwork-shell">
              {artworkImage && externalSourceUrl ? (
                <a
                  className="visual-feed-window__artwork-link"
                  href={externalSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit ${artworkLinkLabel}`}
                  title={`Visit ${artworkLinkLabel}`}
                >
                  {artworkImage}
                </a>
              ) : artworkImage ? (
                artworkImage
              ) : (
                <div
                  className="visual-feed-window__artwork-fallback"
                  role="img"
                  aria-label={fallbackLabel}
                >
                  <span className="visual-feed-window__artwork-fallback-grid" />
                </div>
              )}
            </div>
          </div>
          <div className="visual-feed-window__details">
            <section
              className="visual-feed-window__meters"
              aria-label="Signal levels"
            >
              {[
                ["energy", "⌁∆", "Energy", liveSnapshot?.energy ?? 0],
                ["bass", "◈∿", "Bass", liveSnapshot?.bass ?? 0],
                ["kick", "⊙↯", "Kick", liveSnapshot?.kickPulse ?? 0],
                ["mids", "∷≈", "Mids", liveSnapshot?.mids ?? 0],
                ["highs", "⋰⌁", "Highs", liveSnapshot?.highs ?? 0],
              ]
                .filter((meter) => {
                  // In collapsed mode, show only Energy and Kick
                  if (playerCollapsed) {
                    const signalId = meter[0] as string;
                    return signalId === "energy" || signalId === "kick";
                  }
                  return true;
                })
                .map(([signalId, glyph, semanticName, rawValue]) => {
                const normalized = Math.min(
                  1,
                  Math.max(0, Number(rawValue) || 0),
                );
                const valueTone =
                  normalized <= 0.333
                    ? "green"
                    : normalized <= 0.666
                      ? "cyan"
                      : "salmon";
                return (
                  <div
                    className="visual-feed-window__meter"
                    key={signalId as string}
                    data-testid={`signal-meter-${signalId}`}
                    aria-label={`${semanticName} signal level`}
                  >
                    <span
                      className="visual-feed-window__meter-label"
                      aria-hidden="true"
                    >
                      {glyph}
                    </span>
                    <span
                      className="visual-feed-window__meter-track"
                      aria-hidden="true"
                    >
                      <span style={{ width: `${normalized * 100}%` }} />
                    </span>
                    <span
                      className={`visual-feed-window__meter-value visual-feed-window__meter-value--${valueTone}`}
                    >
                      {normalized.toFixed(3)}
                    </span>
                  </div>
                );
              })}
            </section>
          </div>
        </FrameComponent>
      </div>
      <footer className="visual-feed-window__footer">
        <SignalInfoMarquee />
        <a
          className="visual-feed-window__about-link"
          href="/about/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="About DeepSignals.FM - opens in a new tab"
        >
          <span>ABOUT</span>
          <ExternalLinkIcon />
        </a>
      </footer>
    </section>
  );
}

export default VisualFeedWindow;
