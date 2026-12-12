import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { createRenderFpsSampler } from "../../app/renderFpsTelemetry";
import type { ThemeSceneProps } from "../themeTypes";
import { createHighwayField } from "./highwayField";
import { createHighwayState, updateHighway } from "./highwayRuntime";

// Three logs a failed link on first use but can still pass that program to useProgram.
// Check the actual driver programs once per context, before issuing any draws.
function linkHighway(renderer: THREE.WebGLRenderer, field: ReturnType<typeof createHighwayField>) {
  renderer.compile(field.scene, field.camera);
  const gl = renderer.getContext();
  const programs = renderer.info.programs;
  if (!programs?.length) {
    console.error("HIGHWAY 604: WebGL did not create any shader programs.");
    return false;
  }
  for (const { name, program, vertexShader, fragmentShader } of programs) {
    if (!(program instanceof WebGLProgram) || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(`HIGHWAY 604: shader link failed for ${name}`, {
        program: program instanceof WebGLProgram ? gl.getProgramInfoLog(program) : "No program",
        vertex: gl.getShaderInfoLog(vertexShader),
        fragment: gl.getShaderInfoLog(fragmentShader),
        contextLost: gl.isContextLost(),
      });
      return false;
    }
  }
  return true;
}

export default function Highway604Theme(props: ThemeSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  const [failed, setFailed] = useState(false);
  useEffect(() => { live.current = props; }, [props]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || failed) return;
    const compact = window.matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4
      || Math.min(mount.clientWidth, mount.clientHeight) < 600;
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { antialias: !compact, powerPreference: "high-performance", alpha: false });
    if (!gl) {
      console.error("HIGHWAY 604: WebGL 2 context unavailable.");
      setFailed(true);
      return;
    }
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
    renderer.domElement.setAttribute("aria-label", "HIGHWAY 604 canvas");
    renderer.domElement.style.display = "block";
    mount.appendChild(renderer.domElement);
    const field = createHighwayField(compact);
    const state = createHighwayState();
    state.color = Number(live.current.isPlaying);
    state.chroma = Number(live.current.chromaEnabled !== false);
    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      const budget = compact ? 1_000_000 : 2_300_000;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.7, Math.sqrt(budget / (width * height))));
      renderer.setSize(width, height);
      field.resize(width / height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    window.addEventListener("resize", resize);
    resize();
    let renderFps: number | undefined;
    let needsLink = true, recovering = false;
    const fps = createRenderFpsSampler((value) => {
      renderFps = value;
      recovering = false;
    });
    const onLost = () => {
      if (recovering) {
        console.error("HIGHWAY 604: WebGL context lost again before rendering stabilized.");
        setFailed(true);
        return;
      }
      recovering = true;
      needsLink = true;
      renderFps = undefined;
      fps.reset();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    let frame = 0, last = performance.now(), telemetry = -Infinity;
    const render = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (!gl.isContextLost()) {
        const controls = live.current;
        updateHighway(state, dt, controls, controls.getLatestAudioSnapshot?.());
        field.update(state);
        if (needsLink) {
          if (!linkHighway(renderer, field)) {
            setFailed(true);
            return;
          }
          needsLink = false;
        }
        renderer.render(field.scene, field.camera);
        fps.sample(performance.now());
        if (now - telemetry >= 100) {
          controls.onRuntimeTelemetry?.({
            renderFps, travelPosition: state.travel, motionSpeed: state.velocity, motionTargetSpeed: state.targetVelocity,
            hue: state.day * 360, surgeCount: state.surgeCount,
            lastSurgeAt: Number.isFinite(state.lastSurge) ? state.lastSurge : undefined,
          });
          telemetry = now;
        }
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("webglcontextlost", onLost);
      fps.dispose();
      field.dispose();
      renderer.dispose();
      canvas.remove();
      if (!gl.isContextLost()) renderer.forceContextLoss();
    };
  }, [failed]);
  if (failed) return <div className="player-shell__scene-status">HIGHWAY 604 unavailable. Select another environment.</div>;
  return <div ref={mountRef} aria-label="HIGHWAY 604 environment" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />;
}
