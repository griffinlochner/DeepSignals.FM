import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./DeepSignalRunnerTheme");
const DeepSignalRunnerTheme = lazy(loadScene);

const DeepSignalRunnerDefinition: ThemeDefinition = {
  id: "deep-signal-runner",
  name: "Deep Signal Runner",
  description: "A music-paced hyperlane flight through star streaks, signal vortices, nebulae and passing worlds",
  className: "theme-deep-signal-runner",
  performanceTier: "enhanced",
  Scene: DeepSignalRunnerTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default DeepSignalRunnerDefinition;
