import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./SignalTunnelTheme");
const SignalTunnelTheme = lazy(loadScene);

const SignalTunnelDefinition: ThemeDefinition = {
  id: "signal-tunnel",
  name: "Signal Tunnel",
  description: "Armored signal corridors, neon gateways and psychedelic chambers with music-driven surge waves.",
  className: "theme-signal-tunnel",
  performanceTier: "standard",
  Scene: SignalTunnelTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default SignalTunnelDefinition;