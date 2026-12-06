import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./MycelialRapidsTheme");
const MycelialRapidsTheme = lazy(loadScene);

const MycelialRapidsDefinition: ThemeDefinition = {
  id: "mycelial-rapids",
  name: "Mycelial Rapids",
  description: "A first-person float down a bioluminescent river through an alien jungle joined by a living mycelium network.",
  className: "theme-mycelial-rapids",
  performanceTier: "enhanced",
  Scene: MycelialRapidsTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default MycelialRapidsDefinition;
