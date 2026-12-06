import type { ThemeDefinition } from "../themeTypes";
import { lazy } from "react";

const loadScene = () => import("./EventHorizonTheme");
const EventHorizonTheme = lazy(loadScene);

const EventHorizonDefinition: ThemeDefinition = {
  id: "event-horizon",
  name: "Event Horizon",
  description: "An endless orbit around an enormous black hole: a lensed accretion disk, plasma jets and nebulae alive with discharges.",
  className: "theme-event-horizon",
  performanceTier: "enhanced",
  Scene: EventHorizonTheme,
  loadScene,
  supportsChroma: true,
  supportsMotion: true,
  supportsVisualFeed: true,
  supportsAudioReactiveBehavior: false,
};

export default EventHorizonDefinition;
