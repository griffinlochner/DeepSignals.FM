import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./SpiralGalaxyTheme");
const SpiralGalaxyTheme = lazy(loadScene);

const SpiralGalaxyDefinition: ThemeDefinition = {
  id: "spiral-galaxy",
  name: "Spiral Galaxy",
  description: "A vast psychedelic spiral galaxy seen from an oblique angle, turning faster as the music builds.",
  className: "theme-spiral-galaxy",
  performanceTier: "standard",
  Scene: SpiralGalaxyTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default SpiralGalaxyDefinition;
