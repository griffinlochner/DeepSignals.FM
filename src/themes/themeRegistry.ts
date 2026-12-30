import type { ThemeDefinition } from "./themeTypes";
import CosmicNexusDefinition from "./cosmic-nexus";
import { imageDepthThemeDefinitions } from "./image-depth/imageDepthThemeDefinitions";
import MinimalDefinition from "./minimal";
import NeonHyperRacerDefinition from "./neon-hyper-racer";
import StormChaserDefinition from "./storm-chaser";
import AuroraCircuitDefinition from "./aurora-circuit";
import MycelialRapidsDefinition from "./mycelial-rapids";
import Highway604Definition from "./highway-604";
import SignalGradientDefinition from "./signal-gradient";
import SignalRainDefinition from "./signal-rain";
import SignalRunnerDefinition from "./signal-runner";
import SignalRunner2Definition from "./signal-runner-2";
import DeepSignalRunnerDefinition from "./deep-signal-runner";
import CosmicRollerCoasterDefinition from "./cosmic-roller-coaster";
import SignalTunnelDefinition from "./signal-tunnel";
import PsychedelicTunnelDefinition from "./psychedelic-tunnel";
import AlienMegastructureTransitDefinition from "./alien-megastructure-transit";
import TwilightTidesDefinition from "./twilight-tides";
import ToxicHorizonDefinition from "./toxic-horizon";
import SpiralGalaxyDefinition from "./spiral-galaxy";
import EventHorizonDefinition from "./event-horizon";

export const themeRegistry: ThemeDefinition[] = [
  MinimalDefinition,
  SignalGradientDefinition,
  SignalRainDefinition,
  CosmicNexusDefinition,
  NeonHyperRacerDefinition,
  StormChaserDefinition,
  ...(import.meta.env?.DEV ? [AuroraCircuitDefinition] : []),
  MycelialRapidsDefinition,
  Highway604Definition,
  SignalRunnerDefinition,
  SignalRunner2Definition,
  DeepSignalRunnerDefinition,
  CosmicRollerCoasterDefinition,
  SignalTunnelDefinition,
  PsychedelicTunnelDefinition,
  AlienMegastructureTransitDefinition,
  TwilightTidesDefinition,
  ToxicHorizonDefinition,
  SpiralGalaxyDefinition,
  EventHorizonDefinition,
  ...imageDepthThemeDefinitions,
];

export const defaultThemeId = "minimal" as const;
