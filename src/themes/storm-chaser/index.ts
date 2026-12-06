import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./StormChaserTheme");
const StormChaserTheme = lazy(loadScene);

const StormChaserDefinition: ThemeDefinition = {
  id: "storm-chaser",
  name: "Storm Chaser",
  description: "A blacklight highway race across an alien landscape toward a psychedelic thunderstorm on the horizon.",
  className: "theme-storm-chaser",
  performanceTier: "enhanced",
  Scene: StormChaserTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default StormChaserDefinition;
