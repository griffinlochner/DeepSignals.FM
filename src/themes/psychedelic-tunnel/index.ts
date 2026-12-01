import type { ThemeDefinition } from "../themeTypes";
import PsychedelicTunnelTheme from "./PsychedelicTunnelTheme";

const PsychedelicTunnelDefinition: ThemeDefinition = {
  id: "psychedelic-tunnel",
  name: "Psychedelic Tunnel",
  description: "A luminous transmission tunnel of neon ribs, shifting signal patterns and music-driven light.",
  className: "theme-psychedelic-tunnel",
  performanceTier: "enhanced",
  Scene: PsychedelicTunnelTheme,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default PsychedelicTunnelDefinition;
