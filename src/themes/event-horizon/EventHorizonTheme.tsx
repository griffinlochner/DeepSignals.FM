import { useEffect, useRef } from "react";
import * as THREE from "three";
import { createRenderFpsSampler } from "../../app/renderFpsTelemetry";
import type { ThemeSceneProps } from "../themeTypes";
import { createHorizonField } from "./eventHorizonField";
import { createHorizonState, horizonHue, horizonQuality, updateHorizonState } from "./eventHorizonRuntime";

export default function EventHorizonTheme({
  isPlaying,
  getLatestAudioSnapshot,
  motionEnabled = true,
  chromaEnabled = true,
  reducedMotion,
  onRuntimeTelemetry,
}: ThemeSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ isPlaying, getLatestAudioSnapshot, motionEnabled, chromaEnabled, reducedMotion, onRuntimeTelemetry });
  useEffect(() => {
    propsRef.current = { isPlaying, getLatestAudioSnapshot, motionEnabled, chromaEnabled, reducedMotion, onRuntimeTelemetry };
  }, [isPlaying, getLatestAudioSnapshot, motionEnabled, chromaEnabled, reducedMotion, onRuntimeTelemetry]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const constrained = window.matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4;
    const quality = horizonQuality(mount.clientWidth, mount.clientHeight, window.devicePixelRatio, constrained);
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    renderer.setClearColor(0x000000, 1);
    renderer.domElement.style.display = "block";
    renderer.domElement.setAttribute("aria-label", "Event Horizon canvas");
    mount.appendChild(renderer.domElement);
    const field = createHorizonField(renderer, quality);
    const state = createHorizonState();
    state.chroma = propsRef.current.chromaEnabled ? 1 : 0;
    state.color = propsRef.current.isPlaying ? 1 : 0;
    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      renderer.setPixelRatio(horizonQuality(width, height, window.devicePixelRatio, constrained).pixelRatio);
      renderer.setSize(width, height);
      field.resize(width / height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    window.addEventListener("resize", resize);
    resize();
    let measuredFps: number | undefined;
    const fpsSampler = createRenderFpsSampler((renderFps) => { measuredFps = renderFps; });
    let frame = 0;
    let lastFrame = performance.now();
    let lastTelemetry = -Infinity;
    const render = (now: number) => {
      if (renderer.getContext().isContextLost()) {
        lastFrame = now;
        fpsSampler.reset();
        frame = requestAnimationFrame(render);
        return;
      }
      const props = propsRef.current;
      updateHorizonState(state, (now - lastFrame) / 1000, props, props.getLatestAudioSnapshot?.());
      lastFrame = now;
      field.update(state);
      field.render();
      fpsSampler.sample(performance.now());
      if (now - lastTelemetry >= 100) {
        props.onRuntimeTelemetry?.({
          renderFps: measuredFps,
          motionTargetSpeed: state.targetVelocity,
          motionSpeed: state.velocity,
          travelPosition: state.travel,
          hue: (horizonHue(state) % 1) * 360,
          surgeCount: state.surge.count,
          lastSurgeAt: Number.isFinite(state.surge.startedAt) ? state.surge.startedAt : undefined,
        });
        lastTelemetry = now;
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      fpsSampler.dispose();
      field.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={mountRef} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} aria-label="Event Horizon environment" />;
}
