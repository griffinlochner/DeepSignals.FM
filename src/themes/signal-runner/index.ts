import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./SignalRunnerTheme");
const SignalRunnerTheme = lazy(loadScene);

const SignalRunnerDefinition: ThemeDefinition = {
  id: "signal-runner",
  name: "Signal Runner",
  description: "Audio-reactive signal flight environment",
  className: "theme-signal-runner",
  performanceTier: "enhanced",
  Scene: SignalRunnerTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default SignalRunnerDefinition;