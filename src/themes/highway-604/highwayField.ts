import * as THREE from "three";
import {
  highwayBank, highwayEquationOpacity, highwayLift, highwayOffset, highwayPhase, insideHighwayPortal, isPortalSection,
  ROUTE, SECTIONS, type HighwayState,
} from "./highwayRuntime";
import { LAND_FRAGMENT, LAND_VERTEX, ROAD_FRAGMENT, ROAD_VERTEX } from "./highwayShaders";
import { SKY_FRAGMENT, SKY_VERTEX } from "./highwaySky";
import { BOX_FRAGMENT, BOX_VERTEX, GEM_FRAGMENT, GEM_VERTEX, PANEL_FRAGMENT, PANEL_VERTEX } from "./highwayScenery";

// Red holds the glyph, green its wider silhouette. The shaders light both without redrawing the atlas.
function lettering() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 6 * 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("HIGHWAY 604: unable to create lettering atlas");
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.fillStyle = "white";
  ctx.strokeStyle = "#00ff00";
  for (const [index, text] of ["TUNE IN.", "TRANSMIT.", "TRANSCEND.", "604", "420", "E=mc\u00b2"].entries()) {
    const font = index === 5 ? "italic bold 242px Georgia, serif" : index === 4 ? "bold 310px Georgia, serif"
      : `900 ${index === 3 ? 266 : 181}px "Arial Black", Arial, sans-serif`;
    ctx.font = font;
    ctx.lineWidth = index === 5 ? 25 : 18;
    if (text === "420") {
      // Georgia uses old-style figures: the 4 descends below the other digits.
      for (const [i, digit] of [...text].entries()) {
        const m = ctx.measureText(digit);
        ctx.save();
        ctx.translate(512 + (i - 1) * 208, index * 320 + 160);
        ctx.scale(1, 190 / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
        const y = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
        ctx.strokeText(digit, 0, y);
        ctx.fillText(digit, 0, y);
        ctx.restore();
      }
      continue;
    }
    const y = index * 320 + 171;
    ctx.strokeText(text, 512, y, 888);
    ctx.fillText(text, 512, y, 888);
  }
  return new THREE.CanvasTexture(canvas);
}

function strip(columns: number, spacing: number, deck: boolean) {
  const rows = ROUTE.span / spacing + 1;
  const geometry = new THREE.PlaneGeometry(2, 1, columns, rows);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const col = i % (columns + 1);
    const z = Math.floor(i / (columns + 1)) * spacing - ROUTE.behind;
    if (deck) {
      position.setXYZ(i, col < 2 ? -1 : 1, col === 0 || col === columns ? 1 : 0, z);
    } else {
      const t = position.getX(i);
      position.setXYZ(i, Math.sign(t) * (7.3 + 565 * Math.abs(t) ** 1.82), 0, z);
    }
  }
  return geometry;
}

function instances(base: THREE.BufferGeometry, slots: number[]) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(base.index);
  for (const [key, attribute] of Object.entries(base.attributes)) geometry.setAttribute(key, attribute);
  geometry.setAttribute("aSlot", new THREE.InstancedBufferAttribute(Float32Array.from(slots), 4));
  geometry.instanceCount = slots.length / 4;
  return geometry;
}

function scenery(compact: boolean) {
  const boxes: number[] = [], boards: number[] = [], gems: number[] = [], wheels: number[] = [], clouds: number[] = [];
  for (let x = 0; x < ROUTE.span; x += ROUTE.boardSpacing) {
    const at = ROUTE.firstBoard + x;
    boards.push(at, 0, 0, 0);
    for (const side of [-1, 1]) boxes.push(at, side, 2, 0);
  }
  boards.push(301, 1, 3, 0, 664, -1, 3, 0);
  for (const side of [-1, 1]) {
    for (let i = 0; i < ROUTE.span; i += 24) boxes.push(i, side, 0, 0);
    for (let i = 0; i < ROUTE.span; i += 32) boxes.push(i, side, 1, 0);
    for (let i = 0; i < 7; i++) wheels.push(32 + i * 88 + side * 19, side, 2, 0);
    for (let i = 0; i < (compact ? 20 : 34); i++) {
      clouds.push(277 + i * (compact ? 29 : 17), side, 4, (i * .618 + .31 * side + 1) % 1);
    }
  }
  for (let i = 0; i < 8; i++) {
    const at = 46 + i * 96, side = i % 3 === 1 ? 1 : -1;
    gems.push(at, side, 0, 1, at, side, 6, .56);
    if (!compact) gems.push(at, side, -5, .42);
  }
  const gem = new THREE.OctahedronGeometry();
  const corners = new Float32Array(gem.getAttribute("position").count * 3);
  for (let i = 0; i < corners.length / 3; i++) corners[i * 3 + i % 3] = 1;
  gem.setAttribute("aCorner", new THREE.BufferAttribute(corners, 3));
  const panels = (slots: number[]) => instances(new THREE.PlaneGeometry(), slots);
  return {
    boxes: instances(new THREE.BoxGeometry(), boxes), gems: instances(gem, gems), boards: panels(boards),
    portal: panels([0, 0, 1, 0]), wheels: panels(wheels), clouds: panels(clouds),
  };
}

export function createHighwayField(compact: boolean) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, .12, 1500);
  const aim = new THREE.Vector3();
  const atlas = lettering();
  const u = {
    uPhase: { value: new THREE.Vector4() }, uProfile: { value: new THREE.Vector4() },
    uGate: { value: new THREE.Vector3() }, uBasis: { value: new THREE.Matrix3() },
    uTan: { value: new THREE.Vector2() }, uSpread: { value: 1 }, uLetters: { value: atlas },
    uTravel: { value: 0 }, uFlow: { value: 0 }, uSpin: { value: 0 }, uDrift: { value: 0 }, uDay: { value: 0 },
    uChroma: { value: 1 }, uColor: { value: 0 }, uWire: { value: 0 }, uPulse: { value: 0 },
    uBass: { value: 0 }, uMids: { value: 0 }, uHighs: { value: 0 }, uEquation: { value: 0 },
    uStart: { value: 0 }, uVariant: { value: 0 }, uInside: { value: 0 }, uPortal: { value: 0 }, uEye: { value: 0 },
    uBridge: { value: 0 }, uDescent: { value: 0 }, uSaucer: { value: 0 }, uGridPortal: { value: 0 },
  };
  const materials: THREE.ShaderMaterial[] = [];
  function material(name: string, vertexShader: string, fragmentShader: string) {
    const shader = new THREE.ShaderMaterial({ name: `Highway604_${name}`, vertexShader, fragmentShader, uniforms: u, side: THREE.DoubleSide });
    materials.push(shader);
    return shader;
  }
  const meshes: THREE.Mesh[] = [];
  function add(geometry: THREE.BufferGeometry, shader: THREE.ShaderMaterial) {
    const mesh = new THREE.Mesh(geometry, shader);
    mesh.frustumCulled = false;
    mesh.renderOrder = meshes.length;
    meshes.push(mesh);
    scene.add(mesh);
    return mesh;
  }
  const pool = scenery(compact);
  add(strip(3, 3, true), material("Road", ROAD_VERTEX, ROAD_FRAGMENT));
  add(strip(compact ? 84 : 132, 6, false), material("Terrain", LAND_VERTEX, LAND_FRAGMENT));
  add(pool.boxes, material("PostsAndSupports", BOX_VERTEX, BOX_FRAGMENT));
  add(pool.gems, material("Crystals", GEM_VERTEX, GEM_FRAGMENT));
  const panel = material("Panels", PANEL_VERTEX, PANEL_FRAGMENT);
  add(pool.boards, panel);
  const gate = add(pool.portal, panel);
  const wheels = add(pool.wheels, panel);
  const clouds = add(pool.clouds, panel);
  const sky = new THREE.BufferGeometry();
  sky.setAttribute("position", new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  add(sky, material("Sky", SKY_VERTEX, SKY_FRAGMENT));

  return {
    scene, camera,
    resize(aspect: number) {
      camera.aspect = aspect;
      camera.fov = 90 - 24 * THREE.MathUtils.smoothstep(aspect, .6, 1.35);
      camera.updateProjectionMatrix();
      const halfHeight = Math.tan(camera.fov * Math.PI / 360);
      u.uTan.value.set(halfHeight * aspect, halfHeight);
      u.uSpread.value = Math.min(1, Math.atan(halfHeight * aspect) / .85);
    },
    update(state: HighwayState) {
      const { travel, section } = state;
      const { rise, fall, length, height } = SECTIONS[section];
      const start = state.start - travel;
      u.uTravel.value = travel % ROUTE.period;
      for (let i = 0; i < 4; i++) u.uPhase.value.setComponent(i, highwayPhase(travel, i));
      u.uProfile.value.set(rise, fall, length, height);
      u.uStart.value = start;
      u.uVariant.value = state.variant;
      u.uBridge.value = Number(section === "bridge");
      u.uDescent.value = Number(section === "descent");
      const crest = section === "descent" ? highwayLift(state, 0) / height : 0;
      u.uEye.value = ROUTE.eye + 4.8 * crest;
      u.uSaucer.value = Number(section === "saucer");
      u.uInside.value = Number(insideHighwayPortal(state));
      const ahead = start > 0 ? start : start + length;
      gate.visible = isPortalSection(section) && ahead > 0 && ahead < 690;
      u.uPortal.value = Number(gate.visible);
      u.uGridPortal.value = Number(section === "gridPortals" && (gate.visible || u.uInside.value));
      if (gate.visible) {
        highwayOffset(state, ahead, u.uGate.value);
        u.uGate.value.y += 4 - ROUTE.eye;
      }
      wheels.visible = section === "spirals" && start < 690 && start + length > -ROUTE.behind;
      clouds.visible = section === "bridge" && start < 420 && start + length > 0;
      u.uWire.value = state.wire;
      u.uEquation.value = highwayEquationOpacity(state);
      u.uFlow.value = state.flow;
      u.uSpin.value = state.spin;
      u.uDrift.value = state.drift;
      u.uDay.value = state.day;
      u.uPulse.value = state.pulse;
      u.uBass.value = state.bass;
      u.uMids.value = state.mids;
      u.uHighs.value = state.highs;
      u.uColor.value = state.color;
      u.uChroma.value = state.chroma;
      highwayOffset(state, ROUTE.lookAhead, aim);
      aim.y += ROUTE.lookAhead * (ROUTE.pitchBias - .06 * crest);
      camera.lookAt(aim);
      camera.rotateZ(-highwayBank(state));
      camera.updateMatrixWorld();
      u.uBasis.value.setFromMatrix4(camera.matrixWorld);
    },
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const shader of materials) shader.dispose();
      atlas.dispose();
    },
  };
}
