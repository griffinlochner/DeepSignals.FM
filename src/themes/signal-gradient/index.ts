import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./SignalGradientTheme");
const SignalGradientTheme = lazy(loadScene);

const SignalGradientDefinition: ThemeDefinition = {
  id: "signal-gradient",
  name: "Signal Gradient",
  description: "A minimal audio-reactive field of DeepSignals color.",
  className: "theme-signal-gradient",
  performanceTier: "minimal",
  Scene: SignalGradientTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: false,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default SignalGradientDefinition;