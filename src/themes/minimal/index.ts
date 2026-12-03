import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./MinimalTheme");
const MinimalTheme = lazy(loadScene);

const MinimalDefinition: ThemeDefinition = {
  id: "minimal",
  name: "Minimal",
  description:
    "Lightweight grayscale theme for low-power and distraction-free browsing",
  className: "theme-minimal",
  performanceTier: "minimal",
  Scene: MinimalTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: false,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default MinimalDefinition;
