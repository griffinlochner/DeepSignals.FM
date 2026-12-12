<p align="center">
	<img src="public/branding/deepsignals-hero.png" alt="DeepSignals.FM — Tune In. Transmit. Transcend." width="1200">
</p>

# DeepSignals.FM

A psychedelic trance radio experience built with React, TypeScript and Three.js.

## Brand

**TUNE IN. TRANSMIT. TRANSCEND.**

| Role                   | Color        | Hex       |
| ---------------------- | ------------ | --------- |
| DEEP / primary signal  | Neon Green   | `#9cff57` |
| SIGNALS / transmission | Neon Cyan    | `#47f7ff` |
| .FM / broadcast accent | Neon Salmon  | `#ff7fa1` |
| Primary background     | Signal Black | `#020202` |

The wordmark colors come from the resolved decoder states in `src/components/publicBrandIdent.css`; Signal Black is the shared `html, body` background in `src/index.css`.

## Current Status

Public service online

The public player carries our self-hosted DeepSignals.FM Psytrance station and live music from independent radio partners with immersive, music-reactive visual environments.

## Planned Features

- Multiple visual environments
- Psytrance radio player
- Theme engine
- Community stations
- AI-generated visual experiences
- AI DJ experiments

Built primarily as a learning project and a love letter to psychedelic trance.

## E2E Testing

The Playwright regression suite tests the production build through Vite preview, not the Vite development server. The suite currently contains 298 specs and should be run in full before significant player or theme changes.

Install the browser once with `npx playwright install chromium`, then run `npm run test:e2e`. The HTML report is written to `playwright-report/` and can be opened with `npx playwright show-report`. Run one spec with `npx playwright test tests/smoke/player.spec.ts`.

The behavior spec also runs against the bundled `Illustrator — Psychedelic Experience` demo track, so it does not depend on live radio or metadata services. Run it with `npx playwright test tests/behavior/motion-chroma.spec.ts`.

Phase 2B also covers Race volume-zero and volume-ramp behavior, qualified SURGE during local demo playback, and the shared qualifier's arm/cooldown semantics. Run `npx playwright test tests/behavior/volume-surge.spec.ts tests/behavior/surge-qualification.spec.ts`.

Space Unicorn metadata and listener telemetry share the same Icecast source selector, so both follow the meaningful mount rather than favoring the AutoDJ station name. Missing or invalid listener statistics display `---`, while a reported zero remains `0`. Run `npm run test:space-unicorn` and `npx playwright test tests/smoke/space-unicorn-telemetry.spec.ts` for source-selection, mode-transition and unavailable-statistics regressions.

## Asteroid Runner: focused encounter refinement

**Asteroid Runner** remains independent of the original Signal Runner. Its current scene-specific details below supersede the historical Phase 2 inventory in the runtime guide; the shared runtime contract is unchanged.

- The distant ringed planet and background nebula are removed, including their shaders, geometry, materials and crossfade logic. Open space remains dark and star-filled. Signal gates are unchanged.
- [The journey](src/themes/signal-runner-2/runnerJourney.ts) retains three recycled region slots. Asteroid fields now span **1,440 units instead of 480** (18 seconds at the normal 80-unit/sec ceiling; longer with quieter music). Open and gate regions remain 480 units. Each field has three smooth planned bypasses, 420 units apart: 5.25 seconds between closest passes at full cruise, or 1.75 seconds at the temporary 240-unit/sec SURGE ceiling. Overlapping low-amplitude tails allow partial recentering without sharp turns.
- Each field contains 105 ordinary/debris rocks, two 12-18-unit major rocks and one seeded **26-30-unit hero**. The fractured geometry, geological colors, CHROMA rim/seams and tumbling are unchanged. Navigation clears the full 1.35x tumbling bounds, alternates lateral sides with modest vertical variation, and retains the 0.065-radian bank limit and 38-unit lookahead. Rocks stay in one instanced draw with the same **108-instance GPU capacity**; the three CPU region pools now hold 324 reusable rock records.
- [One pooled spacecraft](src/themes/signal-runner-2/runnerTraffic.ts) still appears every eight regions, only in open space. Six seeded variants cycle through left/right, diagonal and approaching/receding crossings, with the nose aligned to travel. A low-poly swept hull, canopy, paired nacelles, dorsal fin and DSFM accent strips improve readability without external models.
- Propulsion effects use **six light instances** (including two engine cores), **two exhaust-cone instances**, and **64 reusable mist/spark points**. Analytic lifetimes need no emitter or history queue. Cyan/lime/salmon interpolation and modest audio/SURGE intensity use the existing frozen animation clock; CHROMA OFF is restrained blue-gray. All four ship draw objects hide between events and dispose on unmount.
- The scene has **12 drawable objects, down from 13**, including four ship batches (up from two), with 900 stars and three SURGE rings unchanged. There are no textures, loaders, extra lights, postprocessing or additional animation loops. Only nearby rock/gate instances draw. Pause and MOTION OFF freeze navigation, tumbling, ship/exhaust and SURGE; normal propulsion, shared qualification, volume response, DPR cap and actual-render FPS sampling are unchanged.

Run `npx playwright test signal-runner-2.spec.ts surge-qualification.spec.ts volume-surge.spec.ts player.spec.ts` for focused geometry/pool tests, shared/player regressions, real-audio travel, freezes, desktop/mobile captures and cleanup after a rendered flyby. For visual inspection, watch an entire three-dodge field, the hero approach and near-pass, gradual recentering, the ship's nose/trail alignment across variants, CHROMA OFF/ON and pause during exhaust. At full cruise the first field starts around six seconds into travel and lasts about eighteen seconds; actual timing follows music energy.

## Deep Space Drift: Phase 3

Select **Deep Space Drift** under **3D EXPERIENCES**. The approved rotating rings, monoliths, slabs, path and open intervals are preserved. CHROMA OFF is dim, stable dark-teal machinery; ON is brighter DSFM cyan/green/salmon architecture with independent band illumination and traveling color. Playback pause and MOTION OFF freeze travel, rotating halos, suspended ribs, packets, SURGE clocks, wavefronts and streaks. Independent audio color response is still permitted with MOTION OFF. No new analyser, camera banking, FOV animation or player default changes.

Audio is read once per frame from the player's shared snapshot. Lighting uses `0.75 * smoothedEnergy + 0.25 * energy` for overall activation; clamped `0.7 * bass + 0.35 * bassPulse + 0.5 * kickPulse` emphasizes major rims and pylon channels; `mids` drives segmented mechanical bands and traveling rails; clamped `0.7 * highs + 0.5 * transient` activates small ribs, markers and sparse bright-star glints. Local attack/release smoothing preserves visible pulses without a global strobe. Ring circumference, pylon collars and bridge ribs activate at different spatial phases. CHROMA OFF suppresses ordinary audio illumination but retains restrained SURGE brightness.

[transitMotion.ts](src/themes/alien-megastructure-transit/transitMotion.ts) maps effective analyzed energy (`0.65 * smoothedEnergy + 0.35 * energy`, normalized from 0.012 to 0.562, clamped and squared) into a normal target range of **0-420 world units/sec**. Speed uses frame-rate-independent damping: attack rate 3/sec, release 1.8/sec. Missing/inactive/invalid analysis targets zero; mute settles speed to zero. Volume is not read or multiplied again. SURGE raises the temporary ceiling to **1,100 units/sec**, still weighted by effective energy.

SURGE uses the shared qualifier at up to 20 Hz: mapped energy <=68 for 400ms arms it, a subsequent rise >=99 triggers it, and shared cooldown is 1,500ms. Accepted-event sequence metadata is passed through; this remains energy hysteresis, not a trigger on every beat. Local events cannot overlap. The **4.2-second** envelope has a smooth 400ms attack, holds through 2.4 seconds, then releases over 1.8 seconds. Gated motion resets arming but freezes an existing event. During SURGE, activation travels from distant machinery toward the viewer, architecture flares with a local DSFM color sweep, three large pooled wavefronts approach along the shared path, and 24 sparse streaks reinforce speed. The near-black background/fog briefly washes deep teal toward violet, then returns to black; CHROMA OFF keeps this dimmer and teal-only.

The unchanged [transitWorld.ts](src/themes/alien-megastructure-transit/transitWorld.ts) still owns six recycled encounter slots. [transitArchitecture.ts](src/themes/alien-megastructure-transit/transitArchitecture.ts) retains seven batches and 758 active architectural instances (21,984 triangles). [transitSpace.ts](src/themes/alien-megastructure-transit/transitSpace.ts) replaces the patterned stars with seeded spherical random positions, randomized luminance and three size classes: 330 tiny/dim, 76 medium, 14 bright/large. Stars are mostly neutral; only the sparse bright class has subtle high-band cyan glints. Total stars stay at 420. Normal rendering uses 10 draw calls; SURGE adds two instanced draws (3 waves + 24 streaks), bringing the maximum to 12 draws / 24,576 triangles. Two simple lights, capped DPR, no textures, shadows, custom shaders, bloom or postprocessing. All resources are bounded and explicitly disposed.

For review, compare CHROMA OFF/ON repeatedly, ring bass response versus halo mid response, pylon vertical pulses, bridge underside sequences, and natural star spacing. Let the demo play from the beginning for a real qualified SURGE; compare full volume, 12%, 3% and mute. Encounter timing now follows musical energy instead of fixed seconds. Inspect the approaching waves, distant-to-near activation, void tint, portrait near-pass framing, and pause/MOTION freezes during an active surge. Open-space intervals and camera clearance are unchanged.

Run `npx playwright test tests/behavior/alien-megastructure-transit.spec.ts` for deterministic propulsion/SURGE/band/star tests, maximum-speed clearance, real demo volume and SURGE, bounded pools, control gates, live canvas checks, GPU/loop cleanup including active effects, FPS clearing and desktop/mobile screenshots. FPS is sampled only after actual draws.

## Player Architecture

### Twilight Tides: reactive twin-sun sky

Select **Twilight Tides** under **3D EXPERIENCES** in `/player/`. The unchanged fixed camera overlooks an open twilight ocean, starting with an orange/pink horizon, magenta/violet cloud veils and an indigo/near-black upper sky. A larger green alien sun sits upper-right of the smaller amber sun, with matching reflection and highlights. Both bodies have stable, saturated colors, soft angular edges, gentle limb shading and a restrained atmospheric halo. The existing cloud veils now composite **in front of the suns**; opacity is capped at 58% to retain readability. Sparse, seeded stars twinkle gently behind the clouds. No camera navigation or shoreline scenery is added.

[The always-present aurora](src/themes/twilight-tides/twilightAurora.ts) adds three overlapping, soft-edged curtains in the upper-mid sky. Folded mint/cyan/blue bases feather into violet and salmon fringes, with translucent emission, fine vertical structure and a small tint from the current cloud palette. Angular masks leave space around both suns and fade the light before the horizon, sky edges and zenith. The aurora composites behind the existing suns/cloud veils, not as a screen overlay. CHROMA OFF retains a dim, restrained authored curtain with no band accents or traveling hue. The sun-only SURGE below does not alter the aurora.

[Solar signal SURGE](src/themes/twilight-tides/twilightSurge.ts) uses the existing shared energy qualifier at up to 20 Hz, passing accepted-event sequence metadata. Qualification runs on an unscaled eligible-playback clock: mapped energy <=68 for 400ms arms it, a subsequent rise >=99 triggers, and the shared cooldown is 1500ms. No beat trigger, track timestamp, extra analyser or volume multiplier is added. The bounded **3.2-second** local event cannot overlap: a smooth **550ms attack** enlarges both sun radii to **1.5x**, holds through 1.45 seconds, then releases smoothly over 1.75 seconds. Sustained high energy does not retrigger. Pause and MOTION OFF freeze event age, scale and ribbon movement and clear qualifier arming; unavailable analysis clears arming without abruptly removing an existing burst.

Each sun emits three gently warped, counter-curling analytic light ribbons in its own directional tangent plane. Light grows outward from the limb, blends the sun's authored color into translucent spectral fringes, and tapers away without particles, flashing or a screen overlay. The discs keep their limb shading, saturation and soft halos; the same cloud veils composite over both discs and flares. CHROMA OFF retains the 1.5x bloom with dimmer, fixed authored-color ribbons rather than animated spectral colors. The shared sky shader reflects the enlarged discs and **35% of flare radiance** into the existing rippled water before Fresnel, cloud attenuation and haze. Solar specular highlights, water motion, horizon suppression, camera, meteors and aurora are unchanged.

Aurora motion reuses the existing frozen `skyTime`; sustained width reuses `waterEnergy`, and overall brightness uses `colorEnergy`. New bounded, frame-rate-independent envelopes read the same shared snapshot: `clamp(0.55 * bass + 0.35 * bassPulse + 0.85 * kickPulse)` drives width and localized crest-light waves (9/sec attack, 3/sec release); `mids` bends the ribbons (4/2); `clamp(0.8 * highs + 0.5 * transient)` reveals fine shimmer (7/3.5). Each band target is weighted by the existing mapped music energy, so stale bands cannot animate silence. Quiet/muted playback settles smoothly to narrow, dim, slowly drifting ribbons rather than removing them. Pause and MOTION OFF freeze all new band/shape envelopes and spatial progression; independent overall CHROMA illumination remains permitted under MOTION OFF, and pause holds everything. These envelopes do not feed water turbulence, cloud speed, sun colors or meteor scheduling.

[The ocean renderer](src/themes/twilight-tides/twilightOcean.ts) retains the techniques demonstrated by the [Three.js WebGL ocean](https://threejs.org/examples/#webgl_shaders_ocean): layered scrolling normals, Fresnel reflections, sun highlights and three low-amplitude foreground swells. Cloud noise is baked once into the existing small cubemap. A shared directional shader applies slow cloud drift/warping, evolving twilight colors, both suns, stars and shooting stars to **both the visible sky and water reflections**, without per-frame cubemap updates. Sun colors also drive their directional water highlights. Both reflected sun discs and specular highlights now fade out at grazing viewing angles (0.012..0.035 vertical eye-direction component), placing their start slightly below the horizon independently of viewport height. The far water blends completely into the actual zero-elevation sky color, removing the bright finite-grid seam without flattening foreground reflections. No WebGPU, bloom, HDRI, external texture, model, new analyser or debug interface is required.

The same directional aurora is evaluated at the existing rippled reflection direction, at **45% contribution** before the unchanged Fresnel and haze treatment. This supplies coherent colored traces rather than a second bright sky on the water. It adds no reflection pass or texture, and does not change the horizon fade or solar-highlight suppression.

Shared `smoothedEnergy` maps 0.015..0.5 into 0..1 with a 0.75-power curve, making ordinary playback visibly reactive without amplifying effective silence. Water energy damps at 2.4/sec attack and 1.6/sec release; atmospheric color at 2.5/1.5. Water time still runs at **0.045..1.145 units/sec**, turbulence at **0.65..1.5**, and sky drift at **0.025..0.425 units/sec**. The previous `kickPulse` sun-hue response remains removed: kicks now accent only the aurora, alongside the existing smooth water/cloud motion, atmospheric illumination and restrained bass/high reflection shimmer. Outside qualified SURGE, the suns evolve only with the slow palette clock, bypass the atmosphere's energy brightness multiplier, and never flash on beats. Reflected discs, halos and highlights use the same current sun colors and cloud attenuation. No extra analyser, DOM-meter reads or second volume multiplier. Mute, inactive/missing/invalid analysis and very quiet sound settle to extremely slow ambient movement while playback/MOTION remain enabled.

Pause and MOTION OFF freeze water turbulence, cloud drift, sun colors, palette evolution, star twinkle and active meteor progression. Independent audio-driven CHROMA atmospheric illumination may still respond with MOTION OFF; pause holds current lighting. CHROMA OFF uses the restrained authored palette, steady stars and no meteors, while permitted ocean/cloud movement continues. ON follows a **300-second eligible-playback cycle** through four authored moods: **warm pink/orange/purple → rose/indigo/blue → violet/green → coral/cyan → warm**. Each 75-second transition uses smoothstep interpolation with zero slope at its endpoints, including the loop seam. Ten reusable linear-light palette colors are interpolated once per frame on the CPU and shared by the sky, cloud layers, suns and water reflections. Sun colors are authored for contrast with each mood; the upper star region stays dark. The cycle is independent of music energy; CHROMA OFF freezes its clock and ON resumes it.

The single analytic meteor slot first becomes eligible after **8 seconds** of audible, motion-enabled CHROMA playback. Normal waits are now **8..16 seconds** after each unchanged 1.8-second soft trail; every fourth event is followed by a **2.8-second wait**, creating occasional close pairs without simultaneous streaks. Six short paths alternate across the upper sky. A sustained-audible four-minute simulation produces 19..23 meteors (previously 7..9), with trails present less than 18% of the time. Events cannot overlap and no new events start at effective silence. This is ambient scenery, not SURGE.

Quality limits are unchanged: a 256px-per-face cloud cubemap and 112x144 water grid on desktop, 128px and 72x96 for compact/coarse-pointer or <=4-core devices. Resize caps DPR at 1.6/1.25 and drawing-buffer budgets at 2.6M/1.1M pixels. The generated 128x128 RGBA ripple-normal texture remains 64 KiB before mipmaps; **no assets or dependencies are added**. There are still six one-time bake draws and two draws per frame, with no extra meshes, reflection pass, lights or postprocessing. Palette interpolation moves out of the fragment shader; soft solar halos add modest analytic fragment work. Cloud occlusion reuses the same cubemap sample, including for reflected highlights, rather than adding texture lookups. Stars and meteors remain analytic features, not particle systems. Both sun discs are analytic to avoid cubemap pixelation. Resource disposal, context release, resize handling and actual-render FPS telemetry are unchanged.

Aurora cost is three scalar uniforms/envelopes plus a fixed three-layer analytic fragment loop, evaluated only within its directional sky region in both materials. It adds trigonometric/exponential work but no GPU resources, texture lookups or per-frame allocations. Derivative filtering suppresses subpixel filaments, particularly in rippled reflections. This is a lightweight stylized curtain, not volumetric ray marching; real mobile-GPU performance still needs device testing.

Solar SURGE adds three scalar uniforms and bounded qualifier/envelope state. Ribbon trigonometry is skipped outside the event and outside each sun's small angular neighborhood; derivative filtering softens subpixel ribbons in reflections. There are still **two draws per frame**, with no new textures, geometry, reflection passes, lights, dependencies or animation loops. The existing FPS telemetry now also publishes the local surge count/start time. Focused tests measure rendered sun-radius ratios, isolated ribbon/reflection contribution, exact return to baseline, shared qualification/non-overlap, active-event freezes (including reduced motion), resource cleanup and uninstrumented burst-versus-baseline desktop/compact FPS.

The baked cloud map is regenerated after WebGL context restoration; lost-context callbacks neither advance the ocean nor count as rendered FPS. Run `npx playwright test twilight-tides.spec.ts player.spec.ts` for runtime, aurora band isolation/smoothing, always-present quiet/CHROMA-OFF curtains, measured sky/water contribution, real-audio aurora and mute decay, bounded meteor/control gates, measured music-versus-mute water changes, sun-color stability, cloud occlusion/soft-edge checks, horizon pixels at four desktop/mobile heights, sun contrast across palette/cloud positions, five-minute clock continuity, context-restoration and cleanup coverage. Tests also record uninstrumented desktop/compact FPS observations and aurora screenshots with controls hidden only during capture. Let Playwright start its configured preview, or rebuild a reused preview with `VITE_HIRSCHMILCH_METADATA_URL=http://127.0.0.1:4173` for the player metadata mocks.

For local visual review, run `npm run dev`, open `/player/`, select Twilight Tides and play either existing demo or radio. Compare quiet/loud passages and kick-driven ribbon crests, mid-band bending and fine high-band shimmer; the suns must not flicker. Compare CHROMA OFF/ON, volume/mute, pause/resume and MOTION OFF/ON. With no saved override, OS reduced motion starts MOTION OFF; explicitly switching ON must animate even while the OS preference remains enabled. Collapse the player and close INFO to see more upper sky; the existing compact player still overlaps much of the aurora on narrow portrait screens. Resize vertically to inspect the clean horizon and subdued aurora reflections. Watch 10..60 seconds for shooting stars and close pairs, and five minutes for all four palette moods. Use the existing FPS readout and diagnostics.

For the first solar SURGE, play **Illustrator — Psychedelic Experience** from the beginning at full volume, with MOTION and CHROMA ON, and watch around **26 seconds**. Both discs should grow together with colorful curls, then settle back by roughly 30 seconds. This is real audio qualification, not a timed cue: low volume or starting/seeking directly into high energy may not arm it. Pause or turn MOTION OFF during the burst to inspect the held shape; resume to finish its remaining eligible time. Run `npx playwright test twilight-tides.spec.ts surge-qualification.spec.ts player.spec.ts` for focused validation and desktop/mobile captures.

### Toxic Horizon: slime ocean and erupting volcano

Select **Toxic Horizon** under **3D EXPERIENCES** (id `toxic-horizon`). It is an independent sibling of Twilight Tides in [src/themes/toxic-horizon/](src/themes/toxic-horizon/): no Twilight module is imported or changed. It deliberately clones Twilight's engineering — the fixed camera (55° FOV, position `0,6,0`, target `0,-3,-140`), straight horizon, foreground-weighted ocean grid, three low-amplitude swells, the generated ripple-normal texture, Fresnel, grazing-angle fade, far-water horizon blend, quality tiers, capped DPR, resize handling, owning loop, disposal and FPS sampling — and replaces the atmosphere.

**Liquid.** [toxicOcean.ts](src/themes/toxic-horizon/toxicOcean.ts) keeps near-black emerald troughs and adds emitted lime light on facets tilted toward the viewer, with restrained cyan/violet accents under CHROMA. Facets tipped away mirror more slime rather than the bright horizon band. The finest ripple layer has less weight for a thicker liquid; no simulation is added.

**Sky.** [toxicSky.ts](src/themes/toxic-horizon/toxicSky.ts) replaces the suns and sunset with a near-black night, sparse twinkling stars, magenta haze gathered at the horizon behind the volcano and thin drifting smoke veils. [toxicAurora.ts](src/themes/toxic-horizon/toxicAurora.ts) adapts Twilight's curtain shader: four crossing curtains on desktop (three on compact devices) in toxic green and violet with magenta/cyan fringes. The zenith stays dark.

**Volcano.** [toxicVolcano.ts](src/themes/toxic-horizon/toxicVolcano.ts) is a directional shader layer, not geometry or a model: an asymmetric jagged ridgeline with shoulder peaks and a distant range, a notched crater, obsidian strata, and magma channels that follow the cone's fall lines in violet, magenta and hot pink with selective orange. The foot fades into the same horizon haze that the far liquid blends into, so there is no seam. A smoke plume lit from within, a small flame at the vent and six reused ember slots keep the mountain visibly active between events. [toxicVolcanoFrame](src/themes/toxic-horizon/toxicRuntime.ts) scales the mountain to 60% on portrait screens and keeps the crater slightly right of center.

**Reflection.** The visible sky evaluates the volcano analytically for crisp edges. The liquid mirrors the same layer from a small per-frame bake (512x192 desktop, 256x96 compact, 8-bit with square-root encoding, mipmapped) sampled at Twilight's rippled reflection direction, before the unchanged Fresnel and haze. Rippled reflection directions are incoherent between neighboring fragments, so this bounds the cost and filters thin lava lines instead of letting them shimmer. Eruption light is mirrored at 60% and the aurora at 50%. Twilight's directional sun highlight is re-aimed at the crater for the broken molten path toward the viewer. There is no full-scene reflection pass.

**Music.** One shared snapshot per frame; no analyser, media element or volume multiplier is added. Sustained energy drives liquid glow, water/sky/magma clocks and atmospheric color with Twilight's mapping and damping. `bass` raises fissure illumination (6/2.5 attack/release per second) and gently raises swell (2/1.2). `clamp(0.9 * kickPulse + 0.4 * bassPulse)` makes a fast pulse at the crater lips (16/5) with a slower echo further down the fissures (5/1.6); kicks never pump the liquid. `mids` folds the aurora, and `clamp(0.8 * highs + 0.6 * transient)` brightens embers (8/3.5) alongside aurora shimmer. Every band target is weighted by mapped energy, so mute and silence settle to a slow ambient baseline: water at 0.045, sky at 0.025 and magma at 0.22 units/sec.

**SURGE.** [toxicSurge.ts](src/themes/toxic-horizon/toxicSurge.ts) uses the shared qualifier exactly as Twilight does (unscaled eligible-playback clock, up to 20 Hz, accepted-sequence metadata, shared arming and cooldown) with a non-overlapping **3.2-second** eruption. Every phase is a pure function of event age: crater pressure builds over 0.38 s, the fountain rises from 0.28 s and subsides by 2.9 s, up to 14 analytic lava fragments (8 compact) launch from 0.42 s on ballistic arcs and are gone by 3.05 s, three lightning flashes of at most 0.34 s start at 0.62, 1.04 and 1.52 s with three forked analytic bolts each, a flare front travels down the fissures from 0.35 s, and the aurora widens and brightens before everything returns exactly to the ambient frame. Nothing is spawned or allocated; sustained loud music cannot retrigger it.

**Controls.** CHROMA OFF is restrained, not grayscale: darker emerald slime, one authored deep purple for the fissures, a subtler orange crater, a dim green-violet aurora with no traveling hue or band accents, and a subdued fixed-color eruption. Pause and MOTION OFF freeze water, sky, stars, magma, smoke, embers, band envelopes, the eruption age and the qualifier clock, and clear arming; overall illumination may still follow the music with MOTION OFF. The scene uses PlayerShell's resolved motion permission and never reads the OS preference or changes the user's choice.

**Cost.** Three draws per frame (bake quad, sky, water), two generated textures (the 128x128 ripple normals and a 256x256 or 128x128 seamless noise tile) and one small render target; no assets, dependencies, lights, postprocessing or extra loops. Generated textures and the per-frame bake rebuild themselves after WebGL context restoration. Observed with the bundled demo: headless software rendering (SwiftShader) gave 15–16 FPS at 1440x900 and 50–52 at 390x844 against Twilight's 17 and 55–58; an uncapped RTX 5090 gave about 410–465 FPS at 1440x900 for both scenes. Mid-range and mobile GPUs have not been measured.

For review, run `npm run dev`, open `/player/`, select Toxic Horizon and play **Illustrator — Psychedelic Experience** from the beginning at full volume with MOTION and CHROMA ON; the first eruption arrives around **26 seconds**. Close INFO or collapse the player to see the volcano at laptop sizes: the expanded panel covers it at 1440x900 and on portrait phones. Run `npx playwright test toxic-horizon.spec.ts` for the focused suite and desktop/mobile captures.

### Spiral Galaxy: music-paced psychedelic galaxy

Select **Spiral Galaxy** under **3D EXPERIENCES** (id `spiral-galaxy`). It is a self-contained procedural scene in [src/themes/spiral-galaxy/](src/themes/spiral-galaxy/) with no assets, models or imports from other themes. Stage 1 established structure, scale, palette and smooth rotation; stage 2 added the SURGE below. There is no camera choreography or bloom yet.

**Structure.** [galaxyStars.ts](src/themes/spiral-galaxy/galaxyStars.ts) seeds one static point cloud (240,000 stars on desktop, 100,000 on compact devices): four logarithmic arms with their own pitch, width, length and meander ([GALAXY_ARMS](src/themes/spiral-galaxy/galaxyConfig.ts)), a tight spine inside a diffuse envelope, thinned inner-edge dust lanes, uneven clumping, star-forming knots, open feathers, a smooth older disk, a bar, a Plummer bulge and a sparse halo. The disk is thick at the core and thin at the rim, slightly warped and lopsided. Hue follows position (violet/magenta inner arms cooling to blue and cyan, pink emission patches, a gold and white core), so neighboring stars agree instead of averaging to a pastel.

**Rendering.** [galaxyField.ts](src/themes/spiral-galaxy/galaxyField.ts) draws the stars as one additive `Points` object with soft round sprites, perspective sizing and energy-conserving minimum size. Luminous mist is two or three stacked disk slices whose [shader](src/themes/spiral-galaxy/galaxyShaders.ts) evaluates the same arm equations as the star generator over one generated noise tile, plus a flattened bulge billboard and 2,600 (1,400 compact) distant stars. Everything accumulates in a half-float target and is tone-mapped once, so dense regions roll off toward warm white rather than clipping; without float targets the layers are dimmed instead. Seven draws per frame on desktop, six on compact devices, plus one instanced beam draw during a SURGE; DPR is capped at 1.6/1.25 inside a pixel budget.

**Motion.** [galaxyRuntime.ts](src/themes/spiral-galaxy/galaxyRuntime.ts) maps shared `smoothedEnergy` through two cascaded followers (energy -> drive -> speed), so the pattern turns between 0.014 rad/s at quiet playback and 0.062 rad/s at sustained high energy with no response to individual kicks. The smooth disk and bulge orbit slightly faster than the arms. Pause glides the rotation, twinkle, sway and palette clocks to a complete stop over a few seconds and resume spins up the same way; MOTION OFF freezes them immediately. This deliberate glide differs from the strict travel freeze used by Tunnel.

**Color and framing.** CHROMA ON adds a bounded palette drift and a slow radial hue wave within the cyan-blue-violet-magenta-pink-gold loop, plus a brightness lift and a bass-led core swell from smoothed energy; CHROMA OFF is a restrained silver-lilac galaxy with a warm core and no palette travel. [galaxyFraming](src/themes/spiral-galaxy/galaxyRuntime.ts) keeps the disk oblique and dominant: wide viewports see it at 33° elevation, tall viewports at 45° turned toward the long axis with the sides cropped. **SURGE.** [galaxySurge.ts](src/themes/spiral-galaxy/galaxySurge.ts) uses the shared qualifier as Toxic Horizon does (unscaled eligible-playback clock, up to 20 Hz, accepted-sequence metadata, shared arming and cooldown) with a non-overlapping **6.4-second** event whose layers are all pure functions of event age. The core charges for 0.8 s with an accelerating build and a palette-cycling corona, then releases: a short burst, up to 16 instanced camera-facing beams (10 compact; two polar jets plus rays near the disk plane) that extend over 0.8 s and drift slowly apart, branching plasma bolts in the inner 42% of the disk that stream outward along flowing noise instead of flickering, and three out-of-round rings launched 0, 0.55 and 1.15 s after the release that cross the disk in 2.8 s. Stars and mist flare and take on each ring's color as it passes, with a small vertical ripple; the inner arms stay brighter and the rotation gains up to 0.02 rad/s through the existing speed follower. Everything eases to exactly zero over the last 2.2 s. The rings and plasma live in the existing star and mist shaders, so the only new object is one instanced beam mesh, hidden outside the event.

Pause glides the event age to a hold with the rotation and resume continues it; MOTION OFF holds it immediately and clears arming. CHROMA OFF keeps the event at 60% light in the restrained palette. All timings, counts and intensities are in `GALAXY_SURGE`.

Every structural, motion, color and camera value is a named constant in [galaxyConfig.ts](src/themes/spiral-galaxy/galaxyConfig.ts). For the first SURGE, play **Illustrator — Psychedelic Experience** from the beginning at full volume with MOTION and CHROMA ON and watch around **26 seconds**. Run `npx playwright test spiral-galaxy.spec.ts` for the focused checks and a desktop capture.

### Deep Signal Runner: music-paced hyperlane flight

Select **Deep Signal Runner** under **3D EXPERIENCES** (id `deep-signal-runner`). It is the successor to Signal Runner, not a replacement: the original stays registered and untouched. The scene is self-contained and procedural in [src/themes/deep-signal-runner/](src/themes/deep-signal-runner/), with no assets, models or imports from other themes. This is the baseline pass; there is no SURGE or bloom yet.

**Motion.** [deepRunnerRuntime.ts](src/themes/deep-signal-runner/deepRunnerRuntime.ts) keeps Signal Runner's recipe: shared `smoothedEnergy` over the same 0.04–0.72 window, eased, then squared, so quiet music cruises at 3 units/s and only sustained energy reaches 112. It adds a second follower with a slower release (energy -> drive -> speed), so a sudden wall of sound takes about two seconds to reach light speed and silence coasts down more slowly. Kicks never reach travel. The route curves gently: a bend proportional to squared depth leans the vanishing point into each turn, the camera banks up to 0.1 rad and the distant sky turns against it. Pause and MOTION OFF hold every clock as a still frame and playback resumes the same flight; a new signal spins up from rest.

**Layers.** [deepRunnerField.ts](src/themes/deep-signal-runner/deepRunnerField.ts) draws, back to front: a full-screen [backdrop](src/themes/deep-signal-runner/deepRunnerShaders.ts) with the signal core at the vanishing point, speed rays and an intermittent log-polar tunnel haze; 1,800 distant stars (900 compact); one pooled flyby; up to nine nebula billboards (five compact); the vortex ribbons; and 3,200 stars (1,500 compact) in near, mid and far cylinders around a clear travel axis. Each star is an instanced screen-space capsule from its tail to its head, a round point when slow and a tapered streak when fast. All travel happens in the vertex shaders from per-layer wrapped distances, so no buffers are rewritten per frame.

**Vortex.** Eight ribbons (six compact) are real strips wound into helices by the vertex shader: a three-start corkscrew inside a wider counter-rotating pair, then a tight double helix around the axis. They roll about their own spines, are shaded by how they face the camera and carry packets of light that run ahead. The two families take turns along an 1,800-unit route with open space between them.

**Nebulae and flybys.** Clouds and tall plasma curtains arrive in clusters of three to five, off to the side, separated by 500–1,400 units of open space, and dissolve before they could fill the frame. One large feature at a time follows a fixed order with seeded variants and a 520–1,150-unit gap: a banded planet (sometimes ringed, sometimes a small dark moon) passing well clear of the route, two to four gates flown through in a row, or a tube of tumbling debris lit from the core. Solid bodies write depth, so they hide the light behind them.

**Color.** The palette loop is pink, magenta, violet, blue, cyan, green, lime and amber. CHROMA ON travels it with a 140-second drift plus Signal Runner's energy-mapped hue, and lifts brightness with energy; soft dim layers stay between pink and green so they never read as brown. CHROMA OFF is a restrained ice palette with no palette travel. Stopped playback is black and white and color fades back in on play. Everything accumulates in a half-float target and is tone-mapped once; five to eight draws per frame, DPR capped at 1.7/1.25 inside a pixel budget.

Every tunable is a named constant in [deepRunnerConfig.ts](src/themes/deep-signal-runner/deepRunnerConfig.ts). Run `npx playwright test deep-signal-runner.spec.ts` for the motion, freeze and journey checks.

### Psychedelic Tunnel: luminous transmission tunnel

Select **Psychedelic Tunnel** under **3D EXPERIENCES** (id `psychedelic-tunnel`). It is a remix of Signal Tunnel, not a replacement: the original stays registered and untouched. The scene is self-contained and procedural in [src/themes/psychedelic-tunnel/](src/themes/psychedelic-tunnel/), with no assets, models or imports from other themes.

**What it keeps and changes.** Signal Tunnel's single curved centerline, evenly spaced rings and strict freeze are kept. The route has well under half the curvature, and the camera aims 34 units down it, so the vanishing point stays in view through most turns. Signal Tunnel's open chambers and doors are gone: this is one continuous bore whose cross-section and wall pattern change instead. Nothing is rebuilt on the CPU per frame; every layer is placed in its vertex shader from route phases wrapped in double precision.

**Structure.** [psyTunnelField.ts](src/themes/psychedelic-tunnel/psyTunnelField.ts) draws a 9-unit bore 256 units ahead. Thirty-five instanced ribs stand across it every 8 units; every fourth is a deeper double ring carrying node lights. Four 480-unit section styles take turns: a round diamond lattice, a twisting hexagon with chevrons and corner light rails, a five-fluted rotating spiral, and a twisting octagon of signal lanes. Each morphs through the plain round bore at its joints, which are marked by an acid-green gate band. Seven helical ribbons (five compact) in two families take turns along the route, 420 tracers (180 compact) hang in the bore or outrun the camera, and a core disc lights the far end, into which the walls dissolve.

**Wall shader.** The [wall](src/themes/psychedelic-tunnel/psyTunnelShaders.ts) is one mesh. Its lines are a thin core, box-filtered over the pixel footprint, inside a soft halo, and they settle to their average once finer than a pixel, so the far tunnel does not shimmer. Only the section styles in view are evaluated (at most two of four). Light runs along the lattice, chevrons stream toward the camera, comets ride the circuit lanes at whole-step speeds, and wide energy bands sweep the whole tunnel.

**Motion and reactivity.** [psyTunnelRuntime.ts](src/themes/psychedelic-tunnel/psyTunnelRuntime.ts) mixes 75% `smoothedEnergy` with 25% raw energy over the 0.04–0.72 window and passes it through two followers (energy -> drive -> speed, slower release), so quiet music cruises at 7 units/s and sustained energy reaches 74. Kicks never reach travel. Drive also sets the band speed, helix spin and a travelling swell of the bore; bass swells the whole bore by up to 3.5% and brightens the core; mids raise band activity; highs sparkle the tracers. The kick envelope (fast attack, smooth decay) lifts node lights, major ribs, lattice crossings and gates. Rib runway pulses, node chases and ribbon packets follow the source BPM when one is reported and 144 otherwise. Pause and MOTION OFF hold every clock and envelope as a still frame; with MOTION OFF only the slow glow still follows the music.

**Color.** The palette loop is acid green, cyan, electric blue, violet, magenta, pink, purple and azure, in linear light so it stays neon after tone mapping. It travels once per 640 units along the wall and, with CHROMA ON, drifts once per 90 seconds, faster with energy; brightness, saturation, bloom and a radial colour fringe rise with energy. Dim wall glow stays between blue and magenta so it never reads as olive or maroon. CHROMA OFF is a restrained silver-lilac at 30% saturation with no palette travel and no energy or kick response in its light; travel speed and the breathing of the bore still follow the music. Stopped playback is black and white and color fades back in on play.

**SURGE.** [psyTunnelSurge.ts](src/themes/psychedelic-tunnel/psyTunnelSurge.ts) uses the shared qualifier on an unscaled eligible-playback clock with a non-overlapping **3.6-second** event whose layers are pure functions of event age. The far core charges for 0.45 s, then three wavefronts leave the far end 0.3 s apart and race toward the camera at 190 units/s, flaring walls, ribs and nodes as they pass. Both helix families are summoned, the palette and spin accelerate, the fringe widens and travel gains up to 30 units/s through a smooth envelope. Everything eases to exactly zero over the last 1.3 s; CHROMA OFF keeps half the flare.

**Performance.** Five scene draws accumulate in a half-float target, followed by a quarter-resolution bloom (one bright pass, then one or two separable blurs) and one composite: eleven passes on desktop, nine on compact devices. Additive layers have soft profiles instead of hard edges, so there is no MSAA. DPR is capped at 1.7/1.25 inside a pixel budget; compact devices also drop the finest wall overlays, two ribbons and the wider bloom blur.

Every tunable is a named constant in [psyTunnelConfig.ts](src/themes/psychedelic-tunnel/psyTunnelConfig.ts). Run `npx playwright test psychedelic-tunnel.spec.ts` for the motion, freeze and SURGE checks.

### Storm Chaser: blacklight highway toward a psychedelic thunderstorm

Select **Storm Chaser** under **3D EXPERIENCES** (id `storm-chaser`). It is a successor to Race to the Signal Nexus, not a replacement: the original stays registered and untouched. The scene is self-contained and procedural in [src/themes/storm-chaser/](src/themes/storm-chaser/), with no assets, models or imports from other themes. It is a first-person drive with no vehicle, steering or HUD.

**Route and camera.** One centerline (two sine terms sideways, two vertical) places the road, the terrain, every roadside object and the camera, so the camera cannot leave the road: it stays at the origin, 1.5 units above the centerline, and the vertex shaders place everything relative to it from route phases wrapped in double precision. Headings stay within about 11 degrees and grades under 8%. The camera aims 42 units down the road, and rolls by exactly the bank of the surface under it (at most 0.05 rad), so the road stays level in the frame and the horizon leans instead. The storm is a direction, not a place: the camera only turns, so it never gets closer.

**Road and landscape.** [stormChaserField.ts](src/themes/storm-chaser/stormChaserField.ts) draws 448 units ahead. The [road](src/themes/storm-chaser/stormChaserShaders.ts) is one ribbon whose shader draws near-black asphalt, iridescent dashed lane lines, solid edge lines, wide neon strips with a runway chase, long luminous streaks and the storm's reflection at grazing angles. Lines are box-filtered over the pixel footprint, so the far road does not shimmer. The terrain is one faceted mesh of rows snapped to the route, with neon contour lines every 4.5 units of height and light flowing along them. Once every 960 units the ground falls 15 units away for 320 units and the road crosses a misty valley on lit pylons. Guideposts every 24 units and the pylons share one instanced draw; 26 crystal clusters (14 compact) of three or four faceted crystals stand on the terrain and move to a new place each time they recycle; a pair of hexagonal rings spans the road every 240 units.

**Sky and storm.** The sky is one full-screen triangle at the far plane, drawn after the scenery so only open sky is shaded. The storm is a height field of billows from a 256-pixel tileable texture baked at startup (height, gradient and soft noise): thresholding it against an anvil profile gives the puffy outline, and lighting its gradient gives the relief, with cool light above and the storm's glow below. A second, darker deck stands behind it on desktop. The billows are wound into spiral bands around a glowing eye in the cloud base. There is no raymarching. Behind the storm are two star layers, a nebula, a two-armed spiral galaxy and (desktop) a ringed planet; the galaxy and planet keep to the upper corners of any viewport shape. Five instanced ribbons of light (three compact) are drawn before the sky, which is composited over them so the clouds and the horizon haze hide them.

**Lightning.** Six pooled strikes each own a glow inside the cloud and, unless they are in-cloud flashes, a bolt of up to 96 segments grown from a seed into a preallocated buffer: cloud to ground, or out of the cloud top into open sky, with forks two levels deep. Bolts are screen-space quads in electric purple, cyan, hot pink, neon orange and occasional lime. Every flash rises over 0.07 s, decays, has one softer return stroke and ends at exactly zero after 0.95 s; strikes are at least 0.2 s apart, their glow is local to the cloud around them, and only 7% of each reaches the haze, road and terrain, so the frame never strobes.

**Motion and reactivity.** [stormChaserRuntime.ts](src/themes/storm-chaser/stormChaserRuntime.ts) keeps Race to the Signal Nexus's 0.04–0.72 energy window and mixes 80% `smoothedEnergy` with 20% raw energy through two followers (energy -> drive -> speed, slower release), so quiet music cruises at 14 units/s and sustained energy reaches 96. Kicks never reach travel. Bass and energy brighten the road and the vortex; mids move the ribbons; highs raise the strike rate; a slow follower of sustained energy (about two seconds up, four and a half down) sets how active the storm is, from one strike every ten seconds or so to about one a second. The kick envelope lifts the strips, guideposts, gates, crystals and contour lines. Chases follow the source BPM when one is reported and 144 otherwise. Pause and MOTION OFF hold every clock, envelope and strike as a still frame; with MOTION OFF only the slow glow still follows the music.

**Color.** The palette loop is electric purple, cyan, lime, neon orange, hot pink and magenta in linear light. It travels once per 640 units along the road and, with CHROMA ON, drifts once per 80 seconds, faster with energy, and sustained energy pushes it directly. CHROMA OFF is restrained to 30% saturation with pale violet lightning and no palette travel. Stopped playback is black and white and color fades back in on play.

**SURGE.** [stormChaserSurge.ts](src/themes/storm-chaser/stormChaserSurge.ts) uses the shared qualifier on an unscaled eligible-playback clock with a non-overlapping **4.2-second** event whose layers are pure functions of event age. The vortex charges for 0.5 s, then the storm breaks: strikes arrive two to three a second, larger and more forked, cloud interiors light up, the ribbons widen and speed up, two wavefronts of light race up the road at 250 units/s flaring strips, posts, gates, crystals and contours as they pass, and travel gains up to 26 units/s through a smooth envelope. Everything eases to exactly zero over the last 1.4 s; CHROMA OFF keeps half the flare.

**Performance.** Eight scene draws accumulate in a half-float target, followed by a quarter-resolution bloom and one composite: fourteen passes on desktop, twelve on compact devices. Nothing is rebuilt on the CPU per frame except a bolt's buffer when its strike starts. DPR is capped at 1.7/1.25 inside a pixel budget; compact devices also drop the rear cloud deck, the finest cloud detail, the planet, two ribbons and the wider bloom blur. There is no MSAA.

Every tunable is a named constant in [stormChaserConfig.ts](src/themes/storm-chaser/stormChaserConfig.ts). Run `npx playwright test storm-chaser.spec.ts` for the camera, motion, freeze, storm and SURGE checks.

### HIGHWAY 604: pastel Goa road trip

Select **HIGHWAY 604** under **3D EXPERIENCES** (id `highway-604`). This [procedural scene](src/themes/highway-604/) needs no external assets. The road, rolling hills, bridge supports and recycled scenery follow one camera-relative route. A single lettering atlas supplies the five roadside signs and the floating E=mc², which fades into view only briefly during portal trips and occasional surges. The sky changes from cyan to peach and lavender, with ringed planets, galaxies and clouds that curl into spirals.

[Travel and events](src/themes/highway-604/highwayRuntime.ts) advance only during playback with MOTION on. Sustained energy and bass ease the ride from 12 units/s toward 54, capped at 62 with boosts. Bass and kicks light up flowing indigo and orchid bands on the road. Mids and highs animate the sky, signs and sculptures. CHROMA OFF softens saturation and lighting; stopped playback fades to grayscale.

Each shuffled set includes a flying saucer, Spiral Avenue, Sky Bridge, Great Descent and two portal trips: a psychedelic palette shift and a dark mint-and-coral wireframe world under a striped sun. Each lasts 900 units. The [shaders](src/themes/highway-604/highwayShaders.ts) preview the destination through both entry and exit gates without drawing a second scene. Independently, shared-qualified SURGE turns the world into a neon grid for six seconds, with a 15-second start-to-start cooldown and a reserved approach before each major section. Pause and MOTION OFF freeze even a crossing or surge in progress.

Run `npx playwright test highway-604.spec.ts` for route, event, playback, switching and shader failure checks. On Windows the tests use full Chromium to exercise the native ANGLE backend when available. A failed program link reports the material name and driver logs, stops the scene before drawing and leaves the player controls available.

### Mycelial Rapids: bioluminescent river through a living jungle

Select **Mycelial Rapids** under **3D EXPERIENCES** (id `mycelial-rapids`), directly after Storm Chaser. It reuses Storm Chaser's architecture (one shared route, scenery placed in vertex shaders, pooled recycling, pure-function SURGE) for a different journey: a first-person float down a winding river through an alien jungle at night. The scene is self-contained and procedural in [src/themes/mycelial-rapids/](src/themes/mycelial-rapids/), with no assets, models or imports from other themes. There is no boat, steering or HUD.

**Route and camera.** One centerline places the water, both banks, every plant and the camera. It winds sideways on two sine terms (headings within about 21 degrees) and only ever runs downhill: a constant grade plus two slower terms that never exceed it, and a 1.2-unit cascade every 240 units. Where the river falls steeply it is a rapid; where it is nearly flat it is calm. The camera stays at the origin 1.35 units above the calm surface, aims 26 units downstream, leans up to 0.04 rad into bends, and adds a slow lateral drift (at most 1.1 units), a bob and a slight roll that are functions of wrapped clocks. The half width of each bank is its own sum of sines (about 7 to 22 units), so the river has narrows, pools and coves; nothing solid stands within 3.2 units of the centerline, root arches clear the water by more than 4 units over that lane, and vines stop 3.6 units above it.

**Water.** The [river](src/themes/mycelial-rapids/mycelialRapidsShaders.ts) is one ribbon that follows both shorelines. Its surface pattern moves downstream past the banks at 60% of the camera's speed plus a base flow, in coordinates that follow the banks, so streamlines gather in the narrows. A flow map makes mid-stream run ahead of the water by the banks (two copies of the pattern half a cycle apart, cross-faded), and a drifting curl field adds eddies. Two layers of a baked wave texture (height and gradient in one fetch) perturb the normal; the surface mirrors the night sky where the canopy is open, the glow down the river as a glittering path, and the lights of each bank where the reflected ray would meet them. Under the surface a web of luminous currents is bent by the swell above it. Foam gathers along the banks, on the crests of the rapids and around rocks, and rides the flow. There is no fluid simulation and no reflection pass.

**Jungle.** [mycelialRapidsField.ts](src/themes/mycelial-rapids/mycelialRapidsField.ts) draws 296 units ahead. The banks are one mesh whose columns follow the shoreline exactly and rise through mossy mounds into a wall of distant jungle. Mushrooms are one instanced lathe shaped in the vertex shader (flared stem, glowing radial gills, dome with a bright rim and spots): 48 colonies (26 compact) of one tall mushroom with up to six smaller ones around and under it, plus 9 giants (5 compact) whose caps reach over the river. One instanced tube draws 30 leaning trunks (18 compact) with buttress roots, root arches over the river (a thick limb with two thinner companions, present about 70% of the time at two places per span) and roots that loop over the bank into the water. Ferns, split leaves and glowing grass are cut out of instanced blades; boulders stand on the banks and in the river; crystal clusters, hanging tendrils and 700 spores (320 compact) complete it. Everything takes a new side, place and size each time it recycles, so the journey repeats only every 3840 units.

**Placement.** Small growth (foliage, rocks, crystals, roots, vines) still takes its side and distance from a per-lap hash in the shaders. The large scenery does not: [mycelialRapidsLayout.ts](src/themes/mycelial-rapids/mycelialRapidsLayout.ts) solves where every colony, giant and trunk stands in each of the twelve laps of the pattern period, once at startup (about 30 ms), and the vertex shaders read the result from a small float texture. Giants are placed first, then colonies, then trunks; each candidate is tested as upright cylinders (a giant's stem and cap, a colony's whole footprint, six segments of a leaning trunk) against everything already standing in its own and the neighbouring laps, with a distance that allows for the bends shearing the banks. It gets 24 tries at a new side and shore offset and is left out of that lap if none is free. Giants keep their stems 18 units apart, a trunk is left out once two tall things already stand within 18 units on its bank, trunks keep their roots 6 units back from the shoreline, and nothing large stands at the feet of a root arch or reaches into its span. A colony may stand under a giant's cap only if it is shorter than the rim, and inside a colony the smaller mushrooms either fit under the tall one or stand clear of it. On desktop that leaves all 9 giants, about 43 colonies and 25 trunks in a lap.

**Mycelium network.** A 512-pixel tileable texture baked at startup holds a branching web (the borders between warped cells), a finer web of capillaries, the distance to each cell's centre and soft noise. It is drawn across the banks, rocks, trunks, arches and the far jungle wall. Patches awaken with sustained energy, light runs along the strands, and pulses travel through the whole network downstream and outward from the river; mushrooms, leaves and crystals flare as a pulse passes under them. Glowing filaments are strung from each mushroom colony to the next, carrying signals.

**Sky and canopy.** The sky is one far-plane triangle drawn after the scenery: nebula, two star layers, a spiral galaxy and (desktop) a violet planet and two ribbons of light. Over it the same shader draws two roofs of leaves on planes 15 and 27 units above the water, so the canopy has parallax, gaps with stars in them, and opens into clearings on a slow cycle along the route. Mist is distance fog plus a low layer that hugs the water, brightest where the river vanishes.

**Motion and reactivity.** [mycelialRapidsRuntime.ts](src/themes/mycelial-rapids/mycelialRapidsRuntime.ts) mixes 80% `smoothedEnergy` with 20% raw energy over the 0.04–0.72 window through two followers (energy -> drive -> speed, slower release): quiet music drifts at 6.5 units/s and sustained energy reaches 29, multiplied by an eased current of 0.78 in calm water to 1.25 in rapids. Kicks never reach travel. Bass brightens the glow down the river; the kick envelope lifts ripples, foam, gills and the river's light on the banks; mids drive mushroom light, vegetation sway and the network's pulses; highs raise water glints and spores; a slow follower of sustained energy sets how much of the mycelium is awake. Pause and MOTION OFF hold every clock and envelope as a still frame; with MOTION OFF only the slow glow still follows the music. CHROMA OFF is restrained to 30% saturation with no palette travel, and stopped playback is black and white.

**SURGE.** [mycelialRapidsSurge.ts](src/themes/mycelial-rapids/mycelialRapidsSurge.ts) uses the shared qualifier with a non-overlapping **5-second** event whose layers are pure functions of event age. The river gathers light for 0.6 s, then three waves leave from behind the camera 0.45 s apart and run downstream at 150 units/s, reaching the jungle later the further it is from the water, so each one spreads outward through veins, mushrooms, leaves, vines and canopy. The whole network awakens, the water gets rougher and foamier, spores and mist intensify, the palette accelerates and travel gains up to 12 units/s. Everything eases to exactly zero over the last 1.6 s; CHROMA OFF keeps half the flare.

**Performance.** Eleven scene draws accumulate in a half-float target, followed by a quarter-resolution bloom and one composite: seventeen passes on desktop, fifteen on compact devices. Nothing is rebuilt on the CPU per frame. DPR is capped at 1.7/1.25 inside a pixel budget; compact devices also thin every instanced layer and drop the lower canopy, the planet, the ribbons and the wider bloom blur. There is no MSAA.

Every tunable is a named constant in [mycelialRapidsConfig.ts](src/themes/mycelial-rapids/mycelialRapidsConfig.ts). Run `npx playwright test mycelial-rapids.spec.ts` for the registration, clearance, placement, motion, freeze and SURGE checks.

### Event Horizon: orbit around a lensed black hole

Select **Event Horizon** under **3D EXPERIENCES** (id `event-horizon`), directly after Spiral Galaxy. It is an observation, not a journey: the camera circles an enormous black hole and the matter around it does the moving. The scene is self-contained and procedural in [src/themes/event-horizon/](src/themes/event-horizon/), with no assets, models or imports from other themes. Distances are in Schwarzschild radii: the hole has radius 1 at the origin and the disk lies in the plane y = 0. The music never changes the size of the hole.

**Lensing.** One full-screen [lens pass](src/themes/event-horizon/eventHorizonShaders.ts) bends every pixel's ray in closed form; there is no ray marching. A ray's impact parameter gives its total bending (2 / b far away, growing without bound at the edge of the shadow at 2.598) and its closest approach, and the ray leaves along a straight line that samples the stars, galaxies and clouds, so they stretch into arcs near the hole. The ray's path lies in one plane through the hole, so it meets the disk plane at known angles: the first is the direct image (which lifts the far side of the disk over the top of the shadow), the second is the far side seen around the hole (the arc under the shadow) and the third (desktop) joins the photon ring. Rays inside the shadow return exactly black unless the near side of the disk or a planet is in front, and the composite pass lets no bloom into it.

**Accretion disk.** The disk runs from 2.35 to 15 with faint spiral streamers out to 30. Two layers of a 256-pixel baked noise texture are carried around the hole at radius^-1.5, so the inner disk outruns the outer; the shear restarts in two overlapping phases, which keeps the pattern from winding up without a visible jump. Fine filaments ride slightly above the gas for parallax. It is hot gold by the hole and travels the palette toward the rim, darker with radius, with two slow spiral arms, luminous knots and a brighter, bluer side where matter turns toward the viewer.

**Camera.** [eventHorizonRuntime.ts](src/themes/event-horizon/eventHorizonRuntime.ts) orbits at 0.02 rad/s when quiet and 0.052 at sustained energy (two followers; kicks never reach it). Elevation swings between about 6 and 33 degrees above the disk, distance between about 11 and 22 with an occasional close pass, and the aim wanders about one radius from the hole, so the shadow never leaves the frame. Tall viewports widen the field of view to 76 degrees and roll the frame so the jets run up the screen.

**Nebulae and discharges.** Storm Chaser's technique on two cylindrical shells (radius 70 and, on desktop, 160) that slide against each other as the camera orbits: a height field of billows thresholded against a belt around the sky, with relief from the baked gradient, colour moving through the interiors and a bright lining at thin edges. Where the belt is thin the sky is open. Six pooled discharges favour the clouds behind the hole; each lights the cloud around it and most grow a forked bolt of up to 96 segments, through the clouds or out into open space. Flashes rise over 0.08 s and end at exactly zero after 1.05 s.

**Jets, planets and matter.** Two jets along the disk axis are shaded where each ray passes closest to it, with helical strands on the near and far walls of the sheath and knots travelling outward; they never draw over the shadow. Three planets and a moon are analytic spheres in the lens pass with glowing fissures, met by the straight ray in front of the hole and by the bent ray behind it. One instanced draw holds dust, an asteroid belt at 19–23.5 and grains riding three spiral arms inward (2,870 quads; 1,180 compact). Layers drawn after the lens pass are scaled by its alpha, so the shadow, the disk and the planets hide them.

**Captures.** One at a time, 55–105 seconds apart after the first at 36 seconds, in turn: a planet, an asteroid cluster, a gas cloud. Each falls along a logarithmic spiral with Kepler's angular speed from radius 28 to 3 in 44–50 seconds, so it whips around at the end. The planet's fissures brighten from radius 20, its surface is eaten away between 13 and 6.5, and up to 1,800 grains (800 compact) leave it; every grain rides the same path a little ahead or behind, so the clump is drawn out into a stream that winds into the disk and fades at the inner edge. Every layer is a pure function of the event's age.

**Reactivity.** Sustained energy and bass speed the accretion flow and brighten the disk and the photon ring. Each accepted kick event sends a wave out from the inner edge, strongest around one azimuth (four pooled). Mids move the clouds and speed the palette; highs raise the discharge rate and sparkle the knots and grains; a slow follower of sustained energy sets jet length and brightness and how active the clouds are. Pause and MOTION OFF hold every clock, envelope, discharge, wave and capture as a still frame; with MOTION OFF only the slow glow still follows the music. CHROMA OFF is restrained to 30% saturation with pale discharges and no palette travel, and stopped playback is black and white.

**SURGE.** [eventHorizonSurge.ts](src/themes/event-horizon/eventHorizonSurge.ts) uses the shared qualifier with a non-overlapping **8-second** event whose layers are pure functions of event age. The inner disk and ring charge for 1.1 s; at the release the disk flares, the jets erupt to as much as three times their length, discharges arrive two to three a second and the bending of the background increases by 30% while the shadow stays the same. Three waves of gold and cyan light then leave the inner disk 0.7 s apart and run out through the disk, the orbiting matter and finally the clouds. Everything eases to exactly zero over the last 2.8 s; CHROMA OFF keeps half the flare.

**Performance.** Three or four scene draws accumulate in a half-float target, followed by a quarter-resolution bloom and one composite: ten passes on desktop, eight on compact devices. DPR is capped at 1.6/1.25 inside a pixel budget; compact devices also drop the far cloud shell, the finest cloud detail, the third image of the disk, the far strands of the jets and the wider bloom blur.

Every tunable is a named constant in [eventHorizonConfig.ts](src/themes/event-horizon/eventHorizonConfig.ts). Run `npx playwright test event-horizon.spec.ts` for the registration, camera, lensing, motion, freeze, capture and SURGE checks.

For new visualization work, start with the [visualization theme authoring and runtime guide](docs/environment-runtime-contract.md). It covers canonical scenes, registration, lifecycle, controls, shared audio/SURGE, FPS, performance, and testing.

Hirschmilch track metadata uses a small server-side [Cloudflare Worker](docs/hirschmilch-metadata-worker.md) because its metadata service does not support browser clients. Hirschmilch audio still streams directly to the browser.

For DeepSignals.FM Psytrance only, exact AzuraCast `now_playing.playlist` values override both SOURCE and the clickable artwork destination: `Mittai Music` links to `https://mittaimusic.bandcamp.com/` ("Visit Mittai Music"), and `Ektoplazm — Psytrance Rotation` links to `https://ektoplazm.com/` ("Visit ektoplazm.com"). All other values retain the station URL and existing labels, including manually queued tracks with empty playlist attribution. Track metadata, AzuraCast artwork images, other stations, and ABOUT are unchanged. Mocked regression coverage lives in `tests/smoke/deepsignals-psytrance.spec.ts`.

PsyBrazil uses the direct browser-readable `https://psybrazil.com.br/api/track.php?station=<mount>` endpoint. As verified on October 26, 2026, every station parameter returns the full `stations` object, not a filtered station. The adapters select the exact mount key (`psybr` for Main, `dumangue`, `progressive`, `lofi`, plus the existing `lowbpm` and `electro` channels), never the first entry or network totals. Track text comes from `now_playing` or `stream.current`; telemetry uses `stream.listeners` (or station-level numeric `listeners`) and `stream.bitrate`. Legacy single-station JSON and plain-text track responses remain supported. Missing, offline or mismatched entries retain station-name/unknown-stat fallbacks. Track polling remains 15 seconds and telemetry polling 45 seconds, with station-switch cancellation unchanged.

PsyBrazil's track feed currently contains no artwork fields. Current-track artwork still uses the existing `https://psybrazil.com.br/api/artwork.php?station=<mount>&song=<raw track>` image endpoint: live checks returned a JPEG for Main and generated station-placeholder SVGs for the sampled Dumangue, Progressive and LoFi tracks. Album-art availability therefore depends on PsyBrazil's backend; successful placeholder images are not evidence of album artwork. Failed image requests retain the local station-art/brand fallback chain. No new artwork provider or proxy is used. Run `npm run test:psybrazil-metadata`, `npm run test:psybrazil-telemetry` and `npx playwright test tests/smoke/psybrazil-telemetry.spec.ts tests/smoke/player.spec.ts --grep "PsyBrazil"` for focused regression coverage.

Psybient Sunset is available as an External Signals test station, using its station logo with no metadata or telemetry integrations. The shared audio element sets `crossOrigin = 'anonymous'` before assigning any source and reuses the existing analyser across station switches. External Signals is alphabetized in the player selector. Run `npx playwright test tests/smoke/psybient-sunset.spec.ts` for deterministic coverage; set `DSFM_LIVE_STREAM_TEST=1` to also test the real Psybient Sunset stream and existing stations (requires reachable live services).

Triplag Darkpsy is an External Signal using the direct HTTPS [MP3 stream](https://a3.asurahosting.com/listen/triplag/radio.mp3) and [public AzuraCast JSON](https://a3.asurahosting.com/api/nowplaying/triplag). One shared poll supplies metadata and mount-specific listener/bitrate telemetry every 20 seconds while visible or 60 seconds while hidden (scheduled after each response), respecting the endpoint's 15-second HTTP cache. The existing audio element, analysis graph and controls are unchanged; no proxy or embedded player is involved.

ESOTERICA RADIO S4 uses its direct HTTPS [MP3 stream](https://esoterica.servemp3.com:444/listen/psytrance_progressivepsytrance/radio.mp3) and [AzuraCast now-playing API](https://esoterica.servemp3.com:444/api/nowplaying/psytrance_progressivepsytrance) through the same shared playback and polling paths. API artwork is displayed when available, with the existing brand fallback on failure; sampled artwork has included station-level images. Run `npx playwright test tests/smoke/esoterica-radio-s4.spec.ts` for mocked coverage, or set `DSFM_LIVE_STREAM_TEST=1` to include the live endpoint check. Esoterica's audio advertising policy remains unverified.

Triplag titles and artists are displayed verbatim, with an explicitly labelled album in the existing Transmission text when supplied. A broadcast item may be a whole release or DJ mix, not the individual track within it; missing fields are not inferred. HTTPS API artwork uses the existing artwork fallback chain. No separately approved Triplag logo has been supplied, so missing/failed artwork falls back to the DSFM brand image; obtain Vic's approved station logo before adding a local branding asset. API failures clear metadata/stats to station-name/brand-artwork/unknown-stat fallbacks without interrupting playback, and station switches cancel polling and discard stale responses. Dub Chilltrip is not included.

Run `npx playwright test tests/smoke/triplag.spec.ts tests/smoke/psybient-sunset.spec.ts tests/smoke/player.spec.ts` for focused parser, polling, fallback, shared-controller and existing-station coverage. Set `DSFM_LIVE_STREAM_TEST=1` and run `npx playwright test tests/smoke/triplag.spec.ts --grep "real Triplag"` for a short live-stream check of changing FFT/time-domain samples, scene energy, pause/resume, volume/mute and station switching. These tests reuse the existing runtime bridge and audio probes, not a new diagnostic panel. Live tests require reachable services; short probes cannot establish continuous service availability.

The architecture notes below are historical: their environment inventory and some control/volume descriptions predate the current implementation. Use the guide's source references for current behavior.

DeepSignals.FM currently features **19 registered environments** across several distinct families, each with different audio-reactivity contracts and visual semantics.

The player is designed to be extended through well-defined audio signal contracts rather than duplicating analysis pipelines in every new environment.

### Environment Inventory

**Three.js Environments (3):**

- **Signal Runner**: Audio-reactive signal flight with sustained-energy travel
- **Race to the Signal Nexus**: High-performance travel track with smooth energy-based speed
- **The Signal Nexus**: Standalone complex reactive scene with orbital/particle systems

**Minimal Environment (1):**

- CSS-based fallback, no audio reactivity

**2.5D Image-Depth Environments (15):**

- Production-preset environments (7): UV Reactive Jungle, Analog Signal Laboratory, Bioluminescent Psy Forest, Bioluminescent Psy Reef, Crystal Cavern, Slime Cavern, Female DJ 1
- Additional registered environments (8): Psychedelic Temple, Alien DJ 1, Dark Psy Temple, Dark Ritual Swamp, Energy Rift Swamp, Female Meditation 1, Lost Relay Tower, Psy Swamp Citadel

The public player currently exposes 10 of these via the environment dropdown.

## Player Control Semantics

The player provides four control dimensions: **PLAY/STOP**, **MOTION**, **CHROMA**, and **VOLUME**. These controls implement shared semantics across all environment families, though family-specific behavior notes are documented separately.

### PLAY / STOP

**PLAYING** state enables audio analysis and audio-driven reactivity.

**STOPPED** state:

- Audio-derived values return toward neutral (zero energy, zero frequency data, etc.)
- Audio-driven scene behavior stops
- Some environments may retain **authored** or **procedural** non-audio visuals while stopped

Do NOT assume every visual effect freezes on STOP. For example, some Three.js environments may continue procedural animation or color effects that are not audio-dependent.

### MOTION

MOTION follows the OS reduced-motion preference until the listener explicitly changes it. Manual ON/OFF takes precedence and persists across reloads, station changes and environment changes. Existing saved boolean preferences are preserved. UI accessibility animations continue following the OS independently; visualization movement has no separate OS veto.

**MOTION ON** permits:

- Spatial animation: travel, parallax, camera/world movement
- Geometric animation: rotations, scale changes, object motion
- Time-based scene evolution where applicable
- SURGE geometry movement

**MOTION OFF** freezes all spatial/time-based animation specific to motion, but:

- CHROMA/color response may continue
- Procedural time-independent effects may continue
- Lighting may respond to audio if environment design allows

MOTION is **independent** from CHROMA. Disabling motion should not disable color/hue response.

### CHROMA

**CHROMA ON** (default) enables:

- Dynamic hue/palette behavior
- Shared mapped chroma hue (if environment uses it)
- Audio-driven color reactivity

**CHROMA OFF** returns colors to stable authored palette. The visual result depends on environment design but generally eliminates audio-driven color changes.

### VOLUME

The audio analysis pipeline operates as:

```
audio source → analyser → destination
```

The analyser examines audio **before** the speaker output volume control.

**Important**: Audio-analysis snapshots use the analyzer connected directly to the media source (`source → analyser → destination`), so they are **NOT automatically volume-attenuated** by the player output level. Scenes that want direct player volume control must apply it explicitly.

**Current volume behavior by environment:**

- **Signal Runner**: Volume is not part of the environment's explicit travel mapping. It uses its own audio-driven travel behavior and may retain slow forward/coasting movement as musical energy approaches zero.
- **Image-Depth scenes**: Do NOT apply volume to snapshot signals
- **Race to the Signal Nexus**: Volume participates in the environment's travel mapping, so volume zero settles primary travel to a stop.

**Current presentation difference**:

- **Race to the Signal Nexus** can reach a complete stop at volume zero because volume participates in its primary travel mapping.
- **Signal Runner** may retain slow idle/coasting movement even when energy approaches zero. These family-specific behaviors are intentional and do not need normalization unless future design/testing gives a reason to change them.

**Future implementations**: Avoid accidentally applying volume twice (once in analysis gain, once in the scene). Use current code patterns as reference.

## Environment Families

### 2.5D Image-Depth Environments

These scenes use a parallax depth-map approach with strong beat/depth relationships.

**Audio signal consumption:**

- `bass` → primary parallax depth influence (sustained low-frequency motion)
- Accepted kick / kick envelope → discrete depth-envelope responses (thumps/pulses)
- `smoothedEnergy` → sustained lighting/glow intensity
- `transient` → short accent glow/sparkle effects
- Shared CHROMA hue → palette rotation/color mapping

**Important semantic distinction**: Beat-driven depth thumping is **intentional** for this family and should NOT be treated as a mistake. Depth-map scenes benefit from perceptible kick response for visual rhythm. This is different from the anti-pumping rule for Three.js travel scenes (see below).

**Motion gating behavior:**

- MOTION OFF: Depth parallax and autonomous breathing freeze; lighting/CHROMA reactivity continues
- Reactive depth envelopes: Controlled by geometry-motion gating, not independently available while motion is off

**Authoring approach:** These scenes excel at artistic visual interpretation of depth. Strong parallax + beat thumping is a valid design pattern for this family.

### Modern Three.js Travel / Reactive Environments

**Signal Runner** and **Race to the Signal Nexus** represent the contemporary pattern for Three.js environments.

#### Core principle: Separate sustained motion from beat detail

**Sustained travel** uses `smoothedEnergy`:

```
smoothedEnergy (sustained audio envelope)
  → normalized to [0, 1]
  → mapped to target speed
  → eased to current speed
  → accumulated for world position
```

This produces smooth acceleration/deceleration, not tick-by-tick pumping.

**Beat detail** uses `kick` and `transient` for:

- Localized reactor pulses
- Short accent geometry
- Discrete visual detail, not large-scale motion

**Why not use raw kick for travel?**

Direct kick/transient usage causes undesirable:

```
fast → slow → fast → slow → fast
```

pumping, especially noticeable during kick-heavy music. Smooth energy preserves musical alignment without distraction.

**Volume in Race to the Signal Nexus:** Volume participates explicitly in the travel mapping and gives the player direct control over that environment's primary travel energy. Do NOT assume the same volume semantics for Signal Runner without an explicit design decision.

**Motion/CHROMA behavior:**

- MOTION OFF: All spatial travel and world animation freezes; procedural twinkle and CHROMA may continue
- CHROMA ON: Shared mapped hue affects environment colors while playback is active; hue resets when stopped
- SURGE: Rare qualified burst event (see below) may temporarily override normal behavior

#### Implementation pattern

New Three.js travel environments should:

1. Consume `smoothedEnergy` for travel/locomotion semantics
2. Use `kick`/`transient` for localized short-lived detail only
3. Implement shared CHROMA hue mapping rather than custom color analysis
4. Respect MOTION and CHROMA gates
5. Create artistic interpretation of signals, not duplicate analysis

### The Signal Nexus

Standalone older implementation with richer local reactive mappings:

- Mapped from `smoothedEnergy`, `bass`, `mids`, `highs`, `kick` into multiple reactive dimensions
- Orbital/particle/lane reactivity with independent intensity states
- Local smoothing envelopes per dimension

This environment does not yet represent the finalized modern Three.js pattern. It can later be deliberately migrated to use shared signals.

**Current status**: Functional; do not use as template for new environments. Reference Signal Runner / Race to the Signal Nexus instead.

### Minimal Environment

- CSS-based fallback with no Three.js
- No audio reactivity
- MOTION and CHROMA controls not exposed in UI
- Intended as lightweight static backdrop

---

## Audio Reactivity Signal Reference

The audio-analysis pipeline produces these signals available to environments via `AudioReactiveSnapshot`:

### `smoothedEnergy`

**Represents:** Sustained musical energy across the audio spectrum.

**Temporal behavior:** Attack ≈0.2/sec, Release ≈0.04/sec (exponential envelope).

**Good for:**

- Travel speed / locomotion semantics
- Large-scale scene intensity
- Sustained visual state
- CHROMA hue mapping target
- Overall energy/presence

**Avoid for:**

- Short-lived visual detail
- Beat-by-beat thumping (use `kickPulse` instead)

### `kickPulse`

**Represents:** Low-frequency beat response (kick drum, bass transients).

**Temporal behavior:** Attack ≈0.78/sec, Release ≈0.16/sec; cooldown 205ms between detected events.

**Good for:**

- Depth thumps (image-depth scenes)
- Localized reactor/core pulses
- Discrete beat details
- Short accent lighting

**Avoid for:**

- Primary vehicle speed (causes pumping)
- Sustained motion

### `transient`

**Represents:** Broadband onset energy (sudden spectral change of any frequency).

**Temporal behavior:** Fast attack ≈0.48/sec, moderate release ≈0.16/sec, cooldown 95ms.

**Good for:**

- Sparkle/accent effects
- Short hi-hat response
- Localized flashes
- Transient detail

### `bass`, `mids`, `highs`

Frequency-band-separated energy:

- `bass`: 30–220 Hz (kick, sub-bass)
- `mids`: 180–2000 Hz (vocals, snare, mid-range synths)
- `highs`: 2–10 kHz (cymbals, presence, sparkle)

**Use case:** Component-specific reactivity where appropriate (e.g., bass for depth, highs for particles). Do not over-prescribe globally.

### `kickPulseAcceptedEvent` / `kickPulseAcceptedEventCount` / `kickPulseAcceptedEventSequence`

Discrete accepted beat event detection.

**Important clarification:**

```
acceptedKickEvent ≠ SURGE
```

Multiple accepted kicks occur continuously without triggering a SURGE. The kick event provides the raw beat information; SURGE is a separate qualified state machine.

---

## CHROMA / Hue Mapping Semantics

Environments that support CHROMA (all except Minimal) use a shared hue mapping:

```typescript
targetHue = mapSignalToHueDegrees(smoothedEnergy);

currentHue += (targetHue - currentHue) * temporalSmoothingResponse;
```

**Key pattern:**

Do NOT use:

```typescript
lerp(0, targetHue, response);
```

That scales/compresses the target. Instead, temporally smooth **toward** the target, preserving its magnitude.

**Visual implementation:**

Authored material colors should be **rotated** by the shared hue offset rather than replacing every object with one absolute color. This preserves authored palette relationships while enabling dynamic hue response.

---

## Shared SURGE Semantics

A shared qualification algorithm in `sharedSurgeQualification.ts` provides a qualified high-energy event.

### Current Architecture

**Race to the Signal Nexus** currently consumes this shared qualifier. Signal Runner does not currently consume qualified SURGE state.

### Qualification Semantics

**State machine behavior:**

1. **Arm** when `smoothedEnergy` ≤ 68% for ≥400ms
2. **Trigger** when energy rises above 99% while armed
3. **Cooldown** for 1500ms before next possible trigger
4. **Reset** when playback stops or MOTION is disabled

**Sequence participation:** `kickPulseAcceptedEventSequence` participates in event semantics for tighter rhythm coupling.

### Important distinction

```
accepted kick event (continuous)
≠
SURGE (rare qualified burst)
```

Multiple kicks occur without triggering SURGE. SURGE is the qualified state transition, not every beat.

### Visual interpretation

Each environment decides how to visualize the same semantic event:

- **Race to the Signal Nexus** → Nexus/starfield overload with surge waves and bolts

This separation of **shared semantics** (when the event occurs) from **family-specific visualization** (how it looks) is the key pattern.

---

## Building Environments

### Building a New Three.js Reactive Environment

New travel-style or complex Three.js environments should consume shared semantic signals rather than reimplementing audio analysis.

**Input signals available:**

```
playback state (isPlaying)
motion enabled (motionEnabled)
chroma enabled (chromaEnabled)
smoothedEnergy
shared mapped chroma hue (calculated externally)
shared SURGE qualification (via helper)
optional localized detail:
  kickPulse
  transient
  bass / mids / highs
```

**Design pattern:**

1. **Sustained motion/state:** Use `smoothedEnergy` for travel speed, world intensity, large-scale evolution
2. **Beat detail:** Use `kick`/`transient` for localized fast effects, not primary motion
3. **Color:** Consume shared chroma hue for palette rotation; apply it to materials via offset rather than absolute replacement
4. **Motion gating:** Respect `motionEnabled`; freeze spatial animation but allow CHROMA/procedural effects
5. **SURGE:** Call `updateSharedSurgeQualification()` to detect rare burst events; decide how to visualize them
6. **Authorship:** Create artistic interpretation, not a duplicate audio-analysis pipeline

**Why reuse signals?**

- Consistency across environments
- Reduced complexity
- Easier to tune global audio response
- Future agents understand established patterns

**Code reference:** Signal Runner (`src/experiments/signal-runner/SignalRunnerScene.tsx`) and Race to the Signal Nexus (`src/themes/neon-hyper-racer/NeonHyperRacerTheme.tsx`) are the primary examples.

### Building a New 2.5D Image-Depth Environment

The existing workflow below is proven and should be used for all new image-depth scenes.

**Key reactivity notes specific to this family:**

- **Bass → Depth**: Bass-band energy directly influences parallax depth displacement (sustained low-frequency motion)
- **Kick → Depth envelope**: Accepted kick events trigger discrete depth-thumping envelopes (fast attack, slower release)
- **Energy → Lighting**: Sustained `smoothedEnergy` drives glow, saturation, and brightness pulses
- **Transient → Accent**: Short broadband transients add accent glow (hi-hat sparkle effect)
- **CHROMA**: Shared hue mapping applies to palette rotation; enable/disable via CHROMA toggle

**Design philosophy:**

Beat-driven depth thumping is intentional and appropriate for this family. Do NOT try to replace all depth motion with smooth travel energy; that rule applies to Three.js travel scenes, not depth-map artistic displacement.

Strong visual rhythm from kick response is a valid design goal for image-depth themes.

## Image Environment Workflow

DeepSignals.FM uses a source-controlled workflow for image/depth environments.

Proven workflow:

1. Generate or create source artwork.
2. Upscale to the desired master resolution.
3. Generate a matching depth map.
4. Optimize the production color asset.
5. Create `public/environments/<id>/`.
6. Add `<id>-color.webp`.
7. Add `<id>-depth.png`.
8. Register the environment in `src/themes/image-depth/environmentCatalog.ts`.
9. Run `npm run validate:environments`.
10. Define or tune behavior in `src/themes/image-depth/productionScenePresets.ts` (or use overrides in the catalog registration seed).
11. Visually verify in `/player`.
12. Optionally verify runtime behavior in `/player` while running locally in DEV.
13. Validate and commit.

Detailed guide: `docs/creating-image-environments.md`

**DeepSignals.FM** is available under **DEPTH WORLDS** for every signal source.
It reuses the supplied observatory artwork/depth pair and the shared 2.5D renderer,
CHROMA, MOTION, and audio mapping. See the
[registration and calibration notes](docs/creating-image-environments.md#deepsignalsfm).

### Removing an image environment

Use this manual cleanup workflow:

1. Remove the environment seed from `src/themes/image-depth/environmentCatalog.ts`.
2. Remove its production preset from `src/themes/image-depth/productionScenePresets.ts`.
3. Remove any now-unused preset imports.
4. Delete its color and depth assets under `public/environments/<environment-id>/`.
5. Delete environment-specific wrapper files under `src/themes/<environment-id>/` only if such files actually exist.
6. Search the repository for the environment id, display name, and preset symbol to confirm no stale references remain.
7. Run `npm run build`, `npm run lint`, and `npm run validate:environments`.

The environment validator derives its total count from the catalog automatically, so a hard-coded environment count usually does not need updating.

## Player State & Behavior Matrix

### Shared Semantics

The player controls define a shared semantic contract across all environments:

| State          | Intended Meaning                                                         |
| -------------- | ------------------------------------------------------------------------ |
| **PLAYING**    | Audio analysis and audio-driven reactivity available                     |
| **STOPPED**    | Audio-derived values return toward neutral; audio-driven behavior pauses |
| **MOTION ON**  | Spatial/time-based scene animation permitted                             |
| **MOTION OFF** | Spatial scene animation frozen; other effects may continue               |
| **CHROMA ON**  | Dynamic color/hue/palette behavior permitted                             |
| **CHROMA OFF** | Stable authored palette; audio-driven color changes suppressed           |
| **SURGE**      | Rare qualified high-energy event used by the Race environment            |

### Family-Specific State Behavior Notes

#### 2.5D Image-Depth Scenes

**MOTION OFF:**

- Depth parallax geometry freezes
- Autonomous depth breathing stops
- Lighting/CHROMA reactivity continues unaffected
- Result: Static depth with active color response

**STOPPED:**

- Grayscale filter animates in
- Audio-driven lighting stops
- Non-audio color effects may persist depending on implementation

#### Signal Runner

**MOTION OFF:**

- Travel and spatial movement freeze
- Star spatial movement stops completely
- The environment uses a Three.js viewscreen; no large CSS/DOM control panel is part of the current player

**STOPPED:**

- Travel speed becomes zero
- Audio signals drop to zero baseline
- Visual elements render at reduced opacity

#### Race to the Signal Nexus

**MOTION OFF:**

- Track travel freezes
- Nexus spatial rotation/scale animation stops
- SURGE-driven geometry movement suppressed
- Star procedural twinkle continues (gated by CHROMA, not MOTION)
- Shared hue mapping continues if CHROMA ON

**STOPPED + CHROMA ON:**

- Star procedural twinkle **may continue** (intentional for testability)
- Shared audio-driven hue resets because analysis is not available while stopped
- Result: Procedural animation without audio color response

**Note:** This star-twinkle behavior is intentional and provides a way to observe procedural animation independent of playback state.

#### The Signal Nexus

**MOTION OFF:**

- Scene elapsed-time completely freezes (unlike modern travel scenes which may continue procedural detail)
- Orbital motion, rotations, traveler movement all stop
- Lighting/color response continues
- Particle opacity may respond to audio if CHROMA is enabled

**Design note:** This older environment does not yet follow the modern pattern of separating motion-gated geometry from color-responsive effects. It is architecturally sound but represents an earlier design phase.

#### Minimal

No state changes; static CSS grid regardless of control state.

---

## Tech Stack

- TypeScript
- React
- Vite
- Three.js
- GitHub Pages
- GitHub Actions

## Local Development

### Prerequisites

Install a current Node.js LTS release, which includes npm.

### Setup

Clone the repository, then install dependencies:

```bash
git clone https://github.com/griffinlochner/DeepSignals.FM.git
cd DeepSignals.FM
npm install
```

Start the local Vite development server:

```bash
npm run dev
```

Vite will print a local URL, typically:

```text
http://localhost:5173/
```

The public landing page is available at `/`.

The public player is available locally at:

```text
http://localhost:5173/player/
```

### DeepSignals.FM Psytrance: public station

The existing **DEEPSIGNALS.FM** selector group enables **DeepSignals.FM Psytrance**
in development and production, including persisted station selections.
The unlaunched DeepSignals.FM Chillout placeholder is removed; external chillout
stations are unchanged.

Playback uses `https://a6.asurahosting.com:7530/radio.mp3?_ic2=1`.
The query bypasses Icecast's Safari-user-agent redirect: the canonical URL returns
a 302 without CORS headers for Safari/iOS, even though its final MP3 response
allows CORS. This breaks anonymous-CORS embedded playback, not direct navigation.
The host, port and MP3 mount are unchanged; metadata/telemetry still match the
canonical mount URL without the query. Triplag has no corresponding redirect and
is unchanged. Anonymous CORS and the shared Web Audio graph remain enabled.
The public AzuraCast station-764 endpoint,
`https://a6.asurahosting.com/api/nowplaying/764`, supplies artist/title, HTTPS
song artwork, and exact-mount listener/bitrate statistics using the same parser
and polling engine as Triplag. Polling is 10 seconds visible / 60 seconds hidden,
scheduled after each response with HTTP cache bypass and immediate refresh when
the tab becomes visible (without overlapping in-flight requests). Triplag retains
its existing 20-second cadence and caching. Switching sources or
leaving the player aborts requests and clears timers/stale data. Missing/failed
metadata or artwork uses the existing station-name, DSFM-brand and unknown-stat
fallbacks without changing audio playback.

On October 30, 2026, production-preview live checks verified the API, artwork and
192 kbps MP3 stream. The API allowed cross-origin reads and Icecast allowed the
local and `https://deepsignals.fm` origins. Playback and visualization use the existing anonymous-CORS media
element and shared Web Audio analyser, with no proxy, credentials, new service
or diagnostic UI. Existing DEV-only diagnostics remain available at
`/player/?audioDebug=1`. Hosting/CORS and artwork availability can change.

Live-stream Pause releases the connection; Play reconnects to the current broadcast
rather than replaying a paused buffer. Buffering remains cancellable. Unexpected
live network errors, ended streams or 15-second waits/stalls can reconnect while
Play intent remains active, with at most three retries per explicit Play
(3/8/15-second error backoff and a 15-second connection watchdog), additionally
bounded by a fixed 20-second wall-clock window from the first detected interruption.
Retries/watchdogs are capped at that deadline; repeated errors cannot extend it.
Callbacks, pending retry completions, playback events and visibility changes check
expiry so a suspended tab cannot initiate an expired reconnect when it resumes.
Expiry releases the stream, invalidates pending work and requires a new Play.
JavaScript cannot enforce a timer while the browser suspends execution; expired
playback is stopped when execution/events resume. Successful
playback clears the interruption deadline but does not replenish the attempt budget. Pause, station switching and leaving the
player cancel recovery; permission rejection stops automatic retries and asks for
Play. No reconnect is attempted for unsupported/undecodable media or demo tracks.
iOS background execution, lock-screen/Bluetooth controls and Wi-Fi-to-cellular
handoff still require physical-device checks; browsers may suspend timers or
require a fresh user gesture. There is no guarantee of uninterrupted background audio.

Focused deterministic production tests (builds and starts Vite preview):

```bash
npx playwright test deepsignals-psytrance.spec.ts
```

In PowerShell, opt into a real browser stream/artwork/analysis probe:

```powershell
$env:DSFM_LIVE_STREAM_TEST = "1"
npx playwright test deepsignals-psytrance.spec.ts --grep "real DeepSignals"
Remove-Item Env:\DSFM_LIVE_STREAM_TEST
```

Verify production availability and unchanged shared AzuraCast behavior:

```bash
npx playwright test deepsignals-psytrance.spec.ts live-recovery.spec.ts triplag.spec.ts player.spec.ts
```

These are local checks only; do not push or deploy to test this station.

## Production Build

Create a production build locally with:

```bash
npm run build
```

Vite writes the production-ready files to the `dist/` directory.

To preview the production build locally:

```bash
npm run preview
```

## Commit and Deployment Workflow

GitHub Actions is configured to build and deploy the site to GitHub Pages.

The deployment workflow runs automatically whenever changes are pushed to the `main` branch.

A typical workflow is:

```bash
npm run build
git status
git diff --stat
git add .
git commit -m "Describe the change"
git push origin main
```

What each step does:

- `npm run build` verifies that the production build succeeds.
- `git status` shows the current working-tree state.
- `git diff --stat` provides a compact summary of uncommitted changes.
- `git add .` stages the changes.
- `git commit` saves a local Git checkpoint.
- `git push origin main` uploads the commits to GitHub and triggers deployment.

Deployment progress can be viewed in the repository under:

```text
GitHub → Actions
```

Once the workflow succeeds, GitHub Pages publishes the latest production build to:

```text
https://deepsignals.fm
```

## Notes

- Pushing to `main` deploys the current project build.
- The public landing page is live.
- The public player is live at `/player/`.
- Vite builds `/player/` as a direct multi-page entry for GitHub Pages.
