import { lazy } from "react";
import type { ThemeDefinition, ThemeSceneProps } from "../themeTypes";
import { imageDepthEnvironmentCatalog } from "./environmentCatalog";
import "./imageDepthThemeSkins.css";

function createImageDepthScene(
  environmentId: string,
): Pick<ThemeDefinition, "Scene" | "loadScene"> {
  const registration = imageDepthEnvironmentCatalog.find(
    (environment) => environment.id === environmentId,
  );

  if (!registration) {
    throw new Error(
      `Missing image-depth registration for environment ${environmentId}.`,
    );
  }

  const sceneId = registration.id;
  const sceneBackdrop = registration.sceneBackdrop;
  const asset = registration.asset;
  const scenePreset = registration.productionScenePreset;

  const loadScene = async () => {
    const { ImageDepthThemeScene } = await import("./ImageDepthThemeScene");
    function CatalogBackedImageDepthScene(props: ThemeSceneProps) {
      return (
        <ImageDepthThemeScene
          {...props}
          sceneId={sceneId}
          sceneBackdrop={sceneBackdrop}
          asset={asset}
          scenePreset={scenePreset}
          className="image-depth-theme-scene"
        />
      );
    }

    return { default: CatalogBackedImageDepthScene };
  };

  return { Scene: lazy(loadScene), loadScene };
}

export const imageDepthThemeDefinitions: ThemeDefinition[] =
  imageDepthEnvironmentCatalog.map((environment) => ({
    id: environment.id,
    name: environment.displayName,
    description: environment.description,
    className: `theme-${environment.id} image-depth-theme`,
    performanceTier: "enhanced",
    ...createImageDepthScene(environment.id),
    supportsChroma: true,
    supportsMotion: true,
    supportsVisualFeed: true,
    supportsAudioReactiveBehavior: true,
  }));
