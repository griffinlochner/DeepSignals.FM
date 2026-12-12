import { lazy } from "react";
import type { ThemeDefinition } from "../themeTypes";

const loadScene = () => import("./Highway604Theme");

const Highway604Definition: ThemeDefinition = {
  id: "highway-604",
  name: "HIGHWAY 604",
  description: "A pastel Goa road trip through rolling hills, cloud bridges, psychedelic portals and neon wireframe realities.",
  className: "theme-highway-604",
  performanceTier: "enhanced",
  Scene: lazy(loadScene),
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default Highway604Definition;
