import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./CosmicNexusTheme");
const CosmicNexusTheme = lazy(loadScene);

const CosmicNexusDefinition: ThemeDefinition = {
  id: "cosmic-nexus",
  name: "The Signal Nexus",
  description:
    "A reactive orbital signal-analysis array suspended in deep space.",
  className: "theme-cosmic-nexus",
  performanceTier: "enhanced",
  Scene: CosmicNexusTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default CosmicNexusDefinition;
