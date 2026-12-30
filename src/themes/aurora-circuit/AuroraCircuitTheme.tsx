import { useEffect, useRef } from "react";
import * as THREE from "three";
import { createRenderFpsSampler } from "../../app/renderFpsTelemetry";
import { createSharedSurgeQualificationState, updateSharedSurgeQualification } from "../../app/sharedSurgeQualification";
import type { ThemeSceneProps } from "../themeTypes";
import { center, createCanyon, lap } from "./canyon";

export default function AuroraCircuitTheme(props: ThemeSceneProps) {
  const mount = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  useEffect(() => { live.current = props; }, [props]);

  useEffect(() => {
    const host = mount.current;
    if (!host) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.domElement.setAttribute("aria-label", "Aurora Circuit canvas");
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);
    const field = createCanyon();
    const u = field.uniforms;
    const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 200);
    const budget = navigator.hardwareConcurrency <= 4 ? 1100000 : 2200000;
    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(budget / (w * h))));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    window.addEventListener("resize", resize);
    resize();

    let qualification = createSharedSurgeQualificationState();
    let elapsed = 0, surgeCount = 0;
    let lastSurgeAt: number | undefined;
    let speed = 0, travel = 0, frame = 0;
    let last = performance.now(), reported = -Infinity;
    let renderFps: number | undefined;
    const fps = createRenderFpsSampler(value => { renderFps = value; });
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, .05);
      last = now;
      if (renderer.getContext().isContextLost()) {
        fps.reset();
        return;
      }
      const p = live.current;
      const moving = p.isPlaying && p.motionEnabled !== false && !p.reducedMotion;
      const snapshot = p.getLatestAudioSnapshot?.();
      const audio = snapshot?.isActive ? snapshot : undefined;
      const energy = audio?.smoothedEnergy ?? 0;
      const target = moving ? 6 + 10 * energy : 0;
      const damp = THREE.MathUtils.damp;
      if (moving) elapsed += dt * 1000;
      const result = updateSharedSurgeQualification(qualification, {
        nowMs: elapsed, isPlaying: p.isPlaying && !!audio, motionEnabled: moving,
        smoothedEnergy: energy, acceptedSequence: audio?.kickPulseAcceptedEventSequence ?? 0,
      });
      qualification = result.state;
      if (result.triggered && u.surge.value >= 3) {
        u.surge.value = 0;
        lastSurgeAt = elapsed;
        surgeCount++;
      }
      if (moving) {
        u.surge.value = Math.min(3, u.surge.value + dt);
        speed = damp(speed, target, 1.6, dt);
        travel += speed * dt;
        u.skyTime.value += dt * .48;
        u.waterEnergy.value = damp(u.waterEnergy.value, energy, 2, dt);
        u.auroraBass.value = damp(u.auroraBass.value, audio?.bass ?? 0, 4, dt);
        u.auroraMids.value = damp(u.auroraMids.value, audio?.mids ?? 0, 3, dt);
        u.auroraHighs.value = damp(u.auroraHighs.value, audio?.highs ?? 0, 5, dt);
      } else {
        speed = 0;
      }
      u.playing.value = Number(p.isPlaying);
      u.chroma.value = Number(p.chromaEnabled !== false);
      // Illumination remains independent of the travel and curtain clocks.
      const light = u.playing.value * u.chroma.value *
        (energy * .55 + (audio?.bass ?? 0) * .35 + (audio?.kickPulse ?? 0) * .3);
      u.illumination.value = damp(u.illumination.value, light, 7, dt);
      // Fast attacks highlight selected faces without perturbing the travel speed.
      const hit = u.playing.value * u.chroma.value * Math.min(1,
        (audio?.kickPulse ?? 0) * .72 + (audio?.transient ?? 0) * .8);
      u.accent.value = damp(u.accent.value, hit, hit > u.accent.value ? 32 : 8, dt);
      u.colorEnergy.value = .32 + u.illumination.value;
      // Keep a section behind the eye for peripheral rays on wide displays.
      const z = 32 + ((travel + lap - 32) % lap);
      camera.position.set(center(z), 2.4, -z);
      camera.lookAt(center(z + 12), 3.5, -z - 12);
      field.updateVisibility(z);
      field.sky.position.copy(camera.position);
      renderer.render(field.scene, camera);
      fps.sample(performance.now());
      if (now - reported >= 100) {
        p.onRuntimeTelemetry?.({ renderFps, motionSpeed: speed, motionTargetSpeed: target, travelPosition: travel, surgeCount, lastSurgeAt });
        reported = now;
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      fps.dispose();
      field.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={mount} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />;
}
