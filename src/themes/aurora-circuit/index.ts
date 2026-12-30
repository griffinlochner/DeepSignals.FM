import { lazy } from "react";
import type { ThemeDefinition } from "../themeTypes";

const loadScene = () => import("./AuroraCircuitTheme");

export default {
  id: "aurora-circuit",
  name: "Aurora Circuit",
  description: "Glide through a glacial canyon beneath the northern lights.",
  className: "theme-aurora-circuit",
  performanceTier: "standard",
  Scene: /* @__PURE__ */ lazy(loadScene),
  loadScene,
  supportsMotion: true,
  supportsChroma: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
} satisfies ThemeDefinition;
