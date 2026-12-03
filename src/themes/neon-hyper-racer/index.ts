import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./NeonHyperRacerTheme");
const NeonHyperRacerTheme = lazy(loadScene);

const NeonHyperRacerDefinition: ThemeDefinition = {
  id: "neon-hyper-racer",
  name: "Race to the Signal Nexus",
  description: "A high-speed neon flythrough across a futuristic night corridor.",
  className: "theme-neon-hyper-racer",
  performanceTier: "standard",
  Scene: NeonHyperRacerTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default NeonHyperRacerDefinition;