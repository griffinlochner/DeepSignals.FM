import { useCallback, useEffect, useState, type ComponentType } from "react";
import type { ThemeDefinition, ThemeSceneProps } from "../themes/themeTypes";

type SceneResult = {
  theme: ThemeDefinition;
  attempt: number;
} & (
  | { Scene: ComponentType<ThemeSceneProps>; error: null }
  | { Scene: null; error: unknown }
);

export function useLazyThemeScene(theme: ThemeDefinition | undefined) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<SceneResult | null>(null);

  useEffect(() => {
    if (!theme) return;
    let active = true;
    void theme.loadScene().then(
      ({ default: Scene }) => {
        if (active) setResult({ theme, attempt, Scene, error: null });
      },
      (error: unknown) => {
        console.error(`Unable to load environment "${theme.id}"`, error);
        if (active) setResult({ theme, attempt, Scene: null, error });
      },
    );
    return () => {
      active = false;
    };
  }, [theme, attempt]);

  const current = result && result.theme === theme && result.attempt === attempt ? result : null;
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { Scene: current?.Scene ?? null, failed: current !== null && current.Scene === null, retry };
}
