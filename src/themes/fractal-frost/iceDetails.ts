import * as THREE from "three";

// Draw once. Mipmaps keep the fine lines stable as the camera approaches.
export function icePattern() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.strokeStyle = ctx.shadowColor = "white";
  ctx.lineJoin = "round";
  ctx.shadowBlur = 9;
  let seed = 791;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function fracture(x: number, y: number, angle: number, size: number) {
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      angle += (rand() - .5) * 1.1;
      x += Math.cos(angle) * size;
      y += Math.sin(angle) * size;
      ctx.lineTo(x, y);
      ctx.lineWidth = size * .06 * (1 - i / 10);
      ctx.stroke();
      if (size > 12 && rand() < .34) fracture(x, y, angle + 1.2, size * .42);
    }
  }
  for (let i = 0; i < 9; i++) fracture(rand()*512, rand()*512, rand()*6.28, 28);
  // Fade incomplete branches at the tile edges.
  ctx.globalCompositeOperation = "destination-out";
  ctx.shadowBlur = 0;
  for (let i = 0; i < 24; i++) {
    ctx.globalAlpha = .18;
    ctx.lineWidth = 2;
    ctx.strokeRect(i, i, 512 - i*2, 512 - i*2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

// Single-stroke lettering on a 64 x 100 grid. Keep the open cuts, uneven
// crossbars and long brush exits visible even at a grazing angle.
const strokes: Record<string, string> = {
  T: "M-5 9 Q30 0 70 2 M36 6 L26 100",
  U: "M7 1 Q-7 116 29 98 Q55 88 60 0",
  N: "M2 101 L9 4 L52 96 L63 -4",
  E: "M62 0 L9 8 L3 98 L59 92 M6 53 L48 46",
  I: "M11 4 L57 1 M35 3 L25 97 M2 100 L48 96",
  R: "M1 99 L11 4 C78 -9 78 36 9 54 L64 102",
  A: "M-4 101 L39 0 L62 98 M8 69 L64 60",
  S: "M64 9 C37 -15 -26 32 24 46 S66 100 0 97",
  M: "M0 101 L9 1 L31 64 L62 0 L57 100",
  C: "M63 12 C17 -40 -37 139 59 90",
  D: "M0 98 L10 1 C85 -3 76 92 0 98",
  ".": "M8 94 L11 85",
};

export function caveInscriptions() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext("2d")!;
  ctx.strokeStyle = ctx.shadowColor = "white";
  ctx.lineJoin = ctx.lineCap = "round";
  const phrases = ["TUNE IN.", "TRANSMIT.", "TRANSCEND."];
  phrases.forEach((phrase, row) => {
    const ink = new Path2D();
    const step = 810 / (phrase.length - .6);
    for (let i = 0; i < phrase.length; i++) {
      const letter = phrase[i];
      if (letter === " ") continue;
      const phase = i * 1.8 + row * 2;
      const transform = new DOMMatrix()
        .translate(100 + i * step, 68 + 7 * Math.sin(phase))
        .rotate(4 * Math.cos(phase))
        .skewX(-9)
        .scale(step / 84, 1.08 + .1 * Math.cos(phase));
      ink.addPath(new Path2D(strokes[letter]), transform);
    }
    // Give each brush exit its own shape.
    ctx.save();
    ctx.translate(0, row * 256);
    const trail = new Path2D([
      "M54 204 Q248 163 510 202 Q648 218 784 185 M122 217 L258 198 M885 47 L918 26 M909 53 L943 42",
      "M87 211 L284 187 L274 214 Q482 176 674 203 L916 175 M82 93 L58 68 M95 74 L77 41",
      "M86 201 Q428 236 893 188 M370 225 Q557 217 643 195 M868 49 L910 23 M894 57 L954 32",
    ][row]);
    for (const [width, blur, alpha] of [[21, 26, .28], [12, 10, .65], [7, 0, 1]]) {
      ctx.shadowBlur = blur;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.stroke(ink);
      ctx.lineWidth = width * .42;
      ctx.stroke(trail);
    }
    ctx.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return map;
}
