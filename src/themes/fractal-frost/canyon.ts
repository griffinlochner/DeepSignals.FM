import * as THREE from "three";
import { twilightAuroraShader } from "../twilight-tides/twilightAurora";

import { caveInscriptions, icePattern } from "./iceDetails";

export const lap = 2048;
const caveStart = 600;
const caveEnd = 704;
const prismStart = 1112;
const prismEnd = 1192;

// Fully exposed spans. The first crosses the lap seam. Each shoulder is a
// stretch of mixed ice and grid, leaving the vault and the prisms intact.
const gridSpans = [[-80, 100], [328, 444], [820, 956], [1300, 1408], [1616, 1728]];
const shoulder = 72;

function exposureAt(distance: number) {
  const first = gridSpans[0][0] - shoulder;
  const d = (distance - first) % lap + first;
  for (const [start, end] of gridSpans) {
    if (d >= start - shoulder && d <= end + shoulder) {
      return 1 - THREE.MathUtils.smoothstep(Math.max(start - d, d - end), 0, shoulder);
    }
  }
  return 0;
}

export function center(distance: number) {
  const phase = distance * 2 * Math.PI / lap;
  return 13 * Math.sin(8 * phase) + 4 * Math.sin(19 * phase) + 6 * Math.sin(3 * phase);
}

// Repeat the first cross section exactly at the seam. Even the innermost
// ledge is 6 units out, well beyond the interpolation error over a 4-unit row.
function canyonGeometry() {
  let seed = 604;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const positions: number[] = [];
  const indices: number[] = [];
  const rows = lap / 4;
  const stride = 10;
  for (let i = 0; i <= rows; i++) {
    const z = -4 * i;
    if (i === rows) {
      for (let j = 0; j < stride; j++) positions.push(positions[j * 3], positions[j * 3 + 1], z);
    } else {
      const x = center(-z);
      for (const side of [-1, 1]) {
        const foot = 6 + random() * 3;
        const height = 11 + 4 * Math.sin(i * Math.PI / 8 + side) + random() * 6;
        const profile = [
          [foot, 0], [foot + random() * 3, 1 + random() * 2],
          [foot + 2 + random() * 3, height * 0.6],
          [foot + 3 + random() * 4, height],
          [foot + 7, height + 0.8],
        ];
        if (side < 0) profile.reverse();
        for (const [width, y] of profile) positions.push(x + side * width, y, z);
      }
    }
    if (i === 0) continue;
    for (let j = i * stride; j < (i + 1) * stride - 1; j++) {
      indices.push(j - stride, j - stride + 1, j, j, j - stride + 1, j + 1);
    }
  }
  // Stitch the vault directly to the third ledge on each wall.
  const vaultStart = indices.length;
  let previous: number[] = [];
  for (let d = caveStart; d <= caveEnd; d += 4) {
    const row = d / 4 * stride;
    const arch = [row + 2];
    for (const offset of [-5, 0, 5]) {
      arch.push(positions.length / 3);
      positions.push(center(d) + offset, 9 - Math.abs(offset) * .55 + random() * 2, -d);
    }
    arch.push(row + 7);
    for (let j = 1; j < previous.length; j++) {
      indices.push(previous[j-1], previous[j], arch[j], previous[j-1], arch[j], arch[j-1]);
    }
    previous = arch;
  }
  const vaultEnd = indices.length;
  // Sparse tilted ice blades share the canyon buffer and lighting.
  for (let d = 64; d < lap - 40; d += 48 + Math.floor(random()*72)) {
    if (d > caveStart - 12 && d < caveEnd + 12) continue;
    const side = random() < .5 ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const x = center(d) + side * (5.6 + random());
      const z = -d - i;
      const base = positions.length / 3;
      positions.push(x-.6,0,z, x+.6,0,z-.5, x+.4,0,z+.6, x-side*random(),1+random()*4,z-.8);
      indices.push(base,base+1,base+3, base+1,base+2,base+3, base+2,base,base+3);
    }
  }
  // Tilted hexagonal prisms with faceted tips, anchored outside the travel lane.
  const crystalStart = indices.length;
  for (let d = prismStart; d < prismEnd; d += 4) {
    for (const side of [-1, 1]) {
      const distance = d + 3 * random();
      const x = center(distance) + side * (5.6 + random());
      const height = 3 + 8 * random();
      const lean = side * (random() * 2 - 1);
      const base = positions.length / 3;
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * i / 3;
        const dx = 1.1 * Math.cos(a), dz = 1.5 * Math.sin(a);
        positions.push(x + dx, 0, -distance + dz,
          x + dx + lean, height * (.7 + .12 * random()), -distance + dz);
      }
      positions.push(x + lean * 1.6, height, -distance + .5);
      for (let i = 0; i < 6; i++) {
        const a = base + 2 * i, b = base + 2 * ((i + 1) % 6);
        indices.push(a,b,a+1, b,b+1,a+1, a+1,b+1,base+12);
      }
    }
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const exposure = new Float32Array(positions.length / 3);
  for (let i = 0; i < exposure.length; i++) exposure[i] = exposureAt(-positions[i * 3 + 2]);
  grid.setAttribute("exposure", new THREE.BufferAttribute(exposure, 1));
  grid.setIndex(indices);
  const geometry = grid.toNonIndexed();
  grid.dispose();
  geometry.computeVertexNormals();
  // Non-indexed faces let us label surfaces without extra draw calls.
  const surface = new Uint8Array(indices.length);
  surface.fill(1, vaultStart, vaultEnd);
  surface.fill(2, crystalStart);
  geometry.setAttribute("surface", new THREE.BufferAttribute(surface, 1));
  return geometry;
}

const finish = /* glsl */ `
  uniform float playing, surge, wire, rupture;
  float wave(float distanceAhead) {
    float delta = distanceAhead - (surge * 52. - 6.);
    return (1. - smoothstep(0., 9., abs(delta))) * (1. - smoothstep(1.4, 2., surge));
  }

  // Use the same angular cells above and through the trench during a rupture.
  vec3 stars(vec3 d, float openness, float burst) {
    vec2 cells = vec2(atan(d.x,-d.z), asin(clamp(d.y,-1.,1.))) * 112.;
    vec2 id = floor(cells);
    float seed = fract(sin(dot(id,vec2(17.13,71.79))) * 32145.);
    float radius = clamp(fwidth(cells.y)*.5,.09,.18) + .055*burst;
    vec2 offset = .18 + .64 * fract(seed * vec2(95.2, 217.4));
    float star = 1. - smoothstep(0.,radius,length(fract(cells)-offset));
    float density = smoothstep(.91-.16*openness-.065*burst,1.,seed);
    float fade = smoothstep(.08-.1*openness,.38-.23*openness,d.y);
    return vec3(.65,.86,1.) * star * density * mix(fade,1.,burst) * (1.+openness+burst);
  }
  const vec3 horizon = vec3(.13, .32, .49);
  vec4 outputLight(vec3 light) {
    return vec4(mix(vec3(dot(light, vec3(.213,.715,.072))), light, playing), 1.);
  }
`;

export function createCanyon() {
  const scene = new THREE.Scene();
  const uniforms = {
    wire: { value: 0 }, playing: { value: 0 }, chroma: { value: 0 }, skyTime: { value: 0 },
    waterEnergy: { value: 0 }, colorEnergy: { value: 0 },
    auroraBass: { value: 0 }, auroraMids: { value: 0 }, auroraHighs: { value: 0 },
    illumination: { value: 0 }, accent: { value: 0 }, surge: { value: 3 }, rupture: { value: 0 },
    cracks: { value: icePattern() }, inscriptions: { value: caveInscriptions() },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 16), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform float chroma, skyTime, waterEnergy, colorEnergy;
      const vec3 cloudLightColor = vec3(.12,.8,1.);
      ${finish}
      ${twilightAuroraShader}
      void main() {
        vec3 d = normalize(ray);
        vec3 sky = mix(horizon, vec3(.004,.008,.048), smoothstep(.0,.32,d.y));
        vec3 curtains = auroraLight(vec3(d.x*.76,d.y*.78,d.z),1.,1.).rgb;
        float mist = d.y - .53 - .17*sin(d.x*4.) + .035*sin(d.x*17.);
        sky += vec3(.024,.012,.052) * exp(-18.*mist*mist);
        float openness = max(wire, rupture);
        sky *= 1. - openness * .94;
        sky += stars(d, openness, rupture);
        float flare = (wave(12. + 28.*abs(d.x)) + rupture) * (.38 + .62*chroma);
        gl_FragColor = outputLight(sky + (1.75 - .78*wire + 3.*flare) * curtains);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = 1;
  const ice = new THREE.Mesh(canyonGeometry(), new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: `
      attribute float surface;
      attribute float exposure;
      uniform float rupture;
      varying float gridWeight;
      flat varying float faceSeed;
      varying vec3 point, facet, viewOffset, bary;
      varying float kind;
      void main() {
        kind = surface;
        bary = vec3(0.);
        bary[gl_VertexID % 3] = 1.;
        point = position;
        gridWeight = exposure;
        faceSeed = fract(float(gl_VertexID / 3) * .618034);
        // Keep markings in object space as the rim falls away. Lift the vault
        // instead of lowering it through the camera, including its shared ledges.
        float vault = smoothstep(${caveStart-16}.,${caveStart}.,-point.z)
                    * (1.-smoothstep(${caveEnd}.,${caveEnd+16}.,-point.z));
        vec3 displaced = point;
        displaced.y *= (1.-.55*exposure) * (1.+rupture*mix(-.53,.35,vault));
        viewOffset = (modelViewMatrix * vec4(displaced,1.)).xyz;
        facet = normal;
        gl_Position = projectionMatrix * vec4(viewOffset,1.);
      }`,
    fragmentShader: `
      varying vec3 point, facet, viewOffset, bary;
      varying float kind;
      varying float gridWeight;
      flat varying float faceSeed;
      uniform float illumination, chroma, skyTime, accent;
      uniform sampler2D cracks, inscriptions;
      uniform mat4 projectionMatrix;
      ${finish}

      // Fixed projections from three points along the approach compensate for
      // foreshortening. Object-space coordinates keep the paint locked to the ice.
      vec3 caveInk(float pulse) {
        float d = -point.z;
        vec2 uv;
        float row;
        vec3 tint;
        // On narrow screens the banks fall outside the approach view. Use the
        // vault instead, keeping exactly one painted patch for each phrase.
        bool narrow = projectionMatrix[1][1] < 1.2 * projectionMatrix[0][0];
        bool ceiling = kind > .5;
        if (d > 618. && d < 632. && (narrow ? ceiling : !ceiling && point.x > 0.)) {
          row = 0.;
          vec2 ray = (point.xy-vec2(3.,2.4))/(d-606.);
          uv = narrow ? (ray-vec2(-.3,.377))/vec2(.61,.17)
                      : (ray-vec2(.307,.061))/vec2(.381,.15);
          tint = vec3(.012,.94,1.);
        } else if (d > 653. && d < 668. && (narrow ? ceiling : !ceiling && point.x < -6.)) {
          row = 1.;
          vec2 ray = (point.xy-vec2(-3.85,2.4))/(d-641.);
          uv = narrow ? (ray-vec2(-.031,.36))/vec2(.61,.16)
                      : (ray-vec2(-.52,.062))/vec2(.405,.134);
          tint = vec3(.14,1.,.055);
        } else if (ceiling && d > 680. && d < 701.) {
          row = 2.;
          vec2 ray = (point.xy-vec2(-6.,2.4))/(d-673.);
          uv = (ray-vec2(-.19,.40))/vec2(.68,.166);
          tint = vec3(1.,.015,.49);
        } else {
          return vec3(0.);
        }
        uv.y += .029*sin(uv.x*9.+row*2.) - .05*uv.x;
        if (max(abs(uv.x),abs(uv.y)) >= .5) return vec3(0.);
        vec2 atlas = vec2(.5+uv.x, (2.5-row+uv.y)/3.);
        float paint = texture2D(inscriptions,atlas).a;
        float phase = skyTime*(4.2+row*1.3) + row*2.1;
        float shimmer = .14*sin(phase) + .045*sin(phase*3.7 + uv.x*6.);
        float glow = .55 + chroma*(.34+shimmer) + .22*illumination + .18*accent + pulse;
        float sheen = .84 + .16*abs(facet.z);
        return mix(vec3(.22,.28,.36),tint,.65+.35*chroma) * paint * glow * sheen;
      }

      void main() {
        float depth = length(viewOffset);
        vec3 pixels = bary / max(fwidth(bary),vec3(.00001));
        float diffuse = max(0., dot(facet, normalize(vec3(.45,.78,-.5))));
        float cap = smoothstep(6.,16.,point.y);
        vec3 ice = mix(vec3(.008,.03,.095),vec3(.32,.77,.92),diffuse*diffuse);
        ice += cap * vec3(.18,.28,.4);
        vec3 glow = mix(vec3(.16,.06,.58),vec3(.01,.83,.72),.5+.5*facet.x);
        ice += glow * illumination * (.25 + abs(facet.z)) * exp(-.14*point.y);
        float cave = smoothstep(${caveStart-12}.0,${caveStart+4}.0,-point.z)
                   * (1.-smoothstep(${caveEnd-4}.0,${caveEnd+12}.0,-point.z));
        float pulse = wave(-viewOffset.z) * (.32 + .68*chroma);
        vec3 beam = vec3(.12,.92,.8);
        // Nearby facets share a palette, but only selected planes catch a beat.
        float catchLight = smoothstep(.58,.94,faceSeed)*accent;
        float band = .5 + .5*sin(point.z*.105 + faceSeed*2.5 + facet.x);
        vec3 pigment = mix(vec3(.025,.67,.81),vec3(.49,.04,.9),band);
        ice += pigment * (.055 + chroma*(.14*faceSeed + .19*illumination) + catchLight*.85);
        ice *= 1. - .96*cave;
        vec3 marks = vec3(0.);
        float veins = 0.;
        ice += beam * pulse * (.16 + .5*abs(facet.z));
        if (point.y < .001) {
          float grain = sin(point.z * (440. * 6.2831853 / ${lap}.0) + sin(point.x*3.))*.5+.5;
          ice = mix(vec3(.018,.065,.12),vec3(.16,.38,.48),smoothstep(2.,42.,depth));
          ice += grain * vec3(.005,.015,.021);
          veins = texture2D(cracks, point.xz / 16.).a;
          ice *= 1. - .88*cave;
          ice += beam * (.06*illumination + .15*pulse + veins*(.15 + .35*illumination + 2.*pulse));
          if (-point.z > ${prismStart-6}. && -point.z < ${prismEnd+6}.) {
            float spill = smoothstep(${prismStart-6}.,${prismStart+4}.,-point.z)
                        * smoothstep(-${prismEnd+6}.,-${prismEnd-4}.,point.z);
            vec3 wash = mix(vec3(.02,.72,.86),vec3(.68,.05,.9),
                            .5+.5*sin(point.z*.43 + skyTime*.7*chroma));
            ice += wash * spill * (.035 + .06*illumination + veins*.3);
          }
        } else if (cave > 0.) {
          marks = cave * (1.-smoothstep(28.,43.,depth)) * caveInk(pulse);
          ice += marks;
        } else if (kind > 1.5) {
          float phase = point.z*.43 + skyTime*.7*chroma + facet.x*1.7;
          vec3 tint = mix(vec3(.005,.84,.73),vec3(.19,.035,1.),.5+.5*sin(phase));
          tint = mix(tint,vec3(.94,.025,.65),smoothstep(.24,1.,cos(phase)));
          tint = mix(vec3(.08,.52,.84),tint,.42+.58*chroma);
          float gleam = .5 + .5*sin(phase*2. + point.y*.8);
          float core = .08 + .53*diffuse + .16*gleam + .44*illumination + .55*catchLight + pulse;
          ice = tint * core * (.28 + .72*smoothstep(0.,4.,point.y))
              + vec3(.06,.12,.16)*abs(facet.z) + vec3(.42,.69,.82)*pow(abs(facet.y),4.);
        }
        vec3 fog = mix(horizon,vec3(.009,.005,.038),cave*(1.-smoothstep(36.,100.,depth)));
        vec3 light = ice;
        // Reconstruction follows the mesh. Each triangle sheds its fill at a
        // slightly different distance, while the shared edges stay connected.
        float threshold = .24 + .52*faceSeed;
        float exposed = smoothstep(threshold-.23,threshold+.23,gridWeight);
        float peel = 0.;
        vec3 space = vec3(.001,.002,.008);
        if (rupture > 0.) {
          float arrival = (max(0.,-viewOffset.z) + 5.*faceSeed) / 52.;
          peel = rupture * smoothstep(arrival-.2,arrival+.23,surge);
          vec3 direction = normalize(viewOffset * mat3(viewMatrix));
          space += stars(direction,1.,rupture) * peel * mix(.72,.4,cave);
        }
        if (gridWeight > 0. || peel > 0.) {
          float edge = min(pixels.x,min(pixels.y,pixels.z));
          float line = 1.-smoothstep(.12,1.15,edge) + .26*exp(-edge*.52);
          float hue = .5 + .5*sin(point.z*(52.*6.2831853/${lap}.) + point.y*.54 + skyTime*chroma);
          vec3 neon = mix(vec3(.02,.78,1.),vec3(.76,.04,1.),hue);
          float activeGrid = max(gridWeight,peel);
          float falloff = 1.-smoothstep(24.,96.,depth);
          // Open each face from its center toward its edges on the passing wave.
          float interior = min(bary.x,min(bary.y,bary.z));
          float opening = smoothstep(.28,.98,peel + .76*interior);
          light = mix(light*(1.-.42*gridWeight),space,max(exposed,opening));
          vec3 filament = mix(neon,beam,.7*pulse) * line;
          float intensity = .53+.32*chroma+illumination+1.15*peel+pulse;
          light += falloff * activeGrid * filament * intensity;
          light += falloff * peel * (marks*1.6 + beam*veins*(.7+2.*pulse));
        }
        // Blend the far end of both materials into the same camera-local sky.
        fog = mix(fog,vec3(.004,.009,.024),max(wire,rupture));
        gl_FragColor = outputLight(mix(light,fog,smoothstep(20.,104.,depth)));
        #include <colorspace_fragment>
      }`,
  }));
  const next = ice.clone();
  next.position.z = -lap;
  scene.add(ice, next, sky);
  return {
    scene, sky, uniforms,
    updateVisibility(distance: number) {
      uniforms.wire.value = exposureAt(distance);
      const age = uniforms.surge.value;
      uniforms.rupture.value = THREE.MathUtils.smoothstep(age, 0, .65)
        * (1 - THREE.MathUtils.smoothstep(age, 1.65, 3));
      ice.visible = distance < lap + 24;
      next.visible = distance > lap - 200;
    },
    dispose() {
      uniforms.cracks.value.dispose();
      uniforms.inscriptions.value.dispose();
      for (const mesh of [sky, ice]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
