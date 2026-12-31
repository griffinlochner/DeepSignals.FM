import { lazy } from "react";
import type { ThemeDefinition } from "../themeTypes";

const loadScene = () => import("./FractalFrostTheme");

export default {
  id: "fractal-frost",
  name: "Fractal Frost",
  description: "Glide through a glacial canyon beneath the northern lights.",
  className: "theme-fractal-frost",
  performanceTier: "standard",
  Scene: /* @__PURE__ */ lazy(loadScene),
  loadScene,
  supportsMotion: true,
  supportsChroma: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
} satisfies ThemeDefinition;
