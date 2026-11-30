import type { ThemeDefinition } from "../themeTypes";
import SpiralGalaxyTheme from "./SpiralGalaxyTheme";

const SpiralGalaxyDefinition: ThemeDefinition = {
  id: "spiral-galaxy",
  name: "Spiral Galaxy",
  description: "A vast psychedelic spiral galaxy seen from an oblique angle, turning faster as the music builds.",
  className: "theme-spiral-galaxy",
  performanceTier: "standard",
  Scene: SpiralGalaxyTheme,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default SpiralGalaxyDefinition;
