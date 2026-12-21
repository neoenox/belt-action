import * as THREE from 'three';
import type { PlayerMaterials } from '../character/materials';

export interface GameStage {
  /** Static world: path, grass, embankment, river, guardrail, poles and wires. */
  root: THREE.Group;
  /** Distant scenery (sun, hills, skyline) that slides with the camera like an infinite backdrop. */
  backdrop: THREE.Group;
  /** Call every frame with the camera X and viewport aspect. */
  followCamera(cameraX: number, aspect: number): void;
}

/** Map a logical stop offset onto the canvas gradient parameter.
 * The vertical gradient runs from the canvas bottom (t=0) to its top (t=1),
 * so fromBottom=true must keep the offset unchanged. */
export function gradientStopPosition(offset: number, fromBottom: boolean, horizontal = false): number {
  if (horizontal) return offset;
  return fromBottom ? offset : 1 - offset;
}

function makeGradientTexture(stops: Array<[number, string]>, fromBottom: boolean, horizontal = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = horizontal ? 256 : 4;
  canvas.height = horizontal ? 4 : 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = horizontal ? ctx.createLinearGradient(0, 0, 256, 0) : ctx.createLinearGradient(0, 256, 0, 0);
    for (const [offset, color] of stops) {
      // fromBottom=true: offset 0 is the bottom of the texture; canvas y runs top-down.
      const pos = gradientStopPosition(offset, fromBottom, horizontal);
      gradient.addColorStop(pos, color);
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Small deterministic PRNG so the scenery is identical on every load. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGameStage(materials: PlayerMaterials): GameStage {
  const root = new THREE.Group();
  root.name = 'riverbank';
  const backdrop = new THREE.Group();
  backdrop.name = 'backdrop';

  const WORLD_LEN = 100;
  const WORLD_CENTER_X = 18;

  // ------------------------------------------------------------------ ground (one straight lane)
  const path = new THREE.Mesh(new THREE.BoxGeometry(WORLD_LEN, 0.2, 3.1), materials.toon(0xb89078));
  path.position.set(WORLD_CENTER_X, -0.1, 0);
  path.receiveShadow = true;
  root.add(path);

  const paint = materials.flat(0xf6ddbd, { transparent: true, opacity: 0.5 });
  for (const z of [-1.38, 1.38]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(WORLD_LEN, 0.006, 0.055), paint);
    edge.position.set(WORLD_CENTER_X, 0.004, z);
    root.add(edge);
  }
  const centerLine = new THREE.Mesh(
    new THREE.BoxGeometry(WORLD_LEN, 0.004, 0.03),
    materials.flat(0x8c6b5a, { transparent: true, opacity: 0.35 }),
  );
  centerLine.position.set(WORLD_CENTER_X, 0.004, 0);
  root.add(centerLine);

  // Near-side grass (camera side).
  const nearGrass = new THREE.Mesh(new THREE.BoxGeometry(WORLD_LEN, 0.14, 6.4), materials.toon(0x55704f));
  nearGrass.position.set(WORLD_CENTER_X, -0.04, 4.75);
  nearGrass.receiveShadow = true;
  root.add(nearGrass);

  // Far-side grass strip, then the embankment sloping down to the river.
  const farGrass = new THREE.Mesh(new THREE.BoxGeometry(WORLD_LEN, 0.14, 1.72), materials.toon(0x4c6a4c));
  farGrass.position.set(WORLD_CENTER_X, -0.04, -2.41);
  farGrass.receiveShadow = true;
  root.add(farGrass);

  const slopeGeometry = new THREE.PlaneGeometry(WORLD_LEN, 6.24);
  slopeGeometry.rotateX(-Math.PI / 2);
  const slope = new THREE.Mesh(slopeGeometry, materials.toon(0x47634c, { side: THREE.DoubleSide }));
  slope.position.set(WORLD_CENTER_X, -0.83, -6.2);
  slope.rotation.x = -0.278;
  slope.receiveShadow = true;
  root.add(slope);

  // River surface: a generated sunset gradient running from the bank toward the horizon.
  const riverTexture = makeGradientTexture(
    [
      [0, '#ffcb7c'],
      [0.18, '#f8a862'],
      [0.42, '#de7276'],
      [0.7, '#96528a'],
      [1, '#4c3c7c'],
    ],
    true,
  );
  const riverGeometry = new THREE.PlaneGeometry(200, 96);
  riverGeometry.rotateX(-Math.PI / 2);
  const river = new THREE.Mesh(riverGeometry, new THREE.MeshBasicMaterial({ map: riverTexture }));
  river.position.set(WORLD_CENTER_X, -1.68, -57.2); // spans z -9.2 .. -105.2
  root.add(river);

  // ------------------------------------------------------------------ guardrail along the river side
  const railMat = materials.toon(0xe3cdb1);
  const postMat = materials.toon(0xb89e86);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(WORLD_LEN, 0.085, 0.05), railMat);
  rail.position.set(WORLD_CENTER_X, 0.56, -1.64);
  root.add(rail);
  const postGeometry = new THREE.BoxGeometry(0.085, 0.62, 0.085);
  for (let x = -28; x <= 64; x += 2.4) {
    const post = new THREE.Mesh(postGeometry, postMat);
    post.position.set(x, 0.31, -1.66);
    root.add(post);
  }

  // ------------------------------------------------------------------ utility poles and sagging wires
  const poleMat = materials.toon(0x584a58);
  const wireMat = new THREE.LineBasicMaterial({ color: 0x332b45, transparent: true, opacity: 0.85 });
  const POLE_Z = -2.95;
  const poleXs: number[] = [];
  for (let x = -3; x <= 58; x += 8) poleXs.push(x);

  const wireHeights = [4.02, 3.46];
  for (const x of poleXs) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.06, 4.6, 8), poleMat);
    pole.position.set(x, 2.3, POLE_Z);
    root.add(pole);
    const armA = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.055, 0.055), poleMat);
    armA.position.set(x, wireHeights[0]!, POLE_Z);
    root.add(armA);
    const armB = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.05), poleMat);
    armB.position.set(x, wireHeights[1]!, POLE_Z);
    root.add(armB);
  }
  for (let i = 0; i < poleXs.length - 1; i++) {
    const x0 = poleXs[i]!;
    const x1 = poleXs[i + 1]!;
    for (const [h, offsets] of [
      [wireHeights[0]!, [-0.55, 0.55]],
      [wireHeights[1]!, [-0.38, 0.38]],
    ] as Array<[number, number[]]>) {
      for (const dz of offsets) {
        const points: THREE.Vector3[] = [];
        const segments = 8;
        for (let s = 0; s <= segments; s++) {
          const t = s / segments;
          const sag = 0.32 * 4 * t * (1 - t);
          points.push(new THREE.Vector3(x0 + (x1 - x0) * t, h - sag, POLE_Z + dz));
        }
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), wireMat);
        root.add(line);
      }
    }
  }

  // ------------------------------------------------------------------ grass tufts
  const rand = mulberry32(20261215);
  const tuftColors = [0x64815a, 0x52704f, 0x738c5c, 0x8c9a60];
  const tuftMats = tuftColors.map((c) => materials.toon(c));
  for (let i = 0; i < 96; i++) {
    const x = -22 + rand() * 80;
    const nearSide = rand() < 0.62;
    const z = nearSide ? 1.85 + rand() * 4.6 : -1.85 - rand() * 1.1;
    const h = 0.14 + rand() * 0.2;
    const r = 0.045 + rand() * 0.04;
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), tuftMats[Math.floor(rand() * tuftMats.length)]!);
    tuft.position.set(x, 0.02 + h / 2, z);
    tuft.rotation.y = rand() * Math.PI;
    root.add(tuft);
  }

  // ------------------------------------------------------------------ backdrop (follows camera X)
  const horizonTex = makeGradientTexture(
    [
      [0, '#e08c63'],
      [0.28, '#f8b06c'],
      [0.42, '#ffd28c'],
      [0.5, '#f29a74'],
      [0.72, '#b05c88'],
      [1, '#7c4a8a'],
    ],
    true,
  );
  const horizonBand = new THREE.Mesh(new THREE.PlaneGeometry(54, 3.5), new THREE.MeshBasicMaterial({ map: horizonTex }));
  horizonBand.position.set(0, 1.55, -27.95);
  backdrop.add(horizonBand);

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const glowCtx = glowCanvas.getContext('2d');
  if (glowCtx) {
    const g = glowCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255, 226, 168, 0.95)');
    g.addColorStop(0.32, 'rgba(255, 190, 120, 0.5)');
    g.addColorStop(0.66, 'rgba(255, 150, 110, 0.16)');
    g.addColorStop(1, 'rgba(255, 140, 110, 0)');
    glowCtx.fillStyle = g;
    glowCtx.fillRect(0, 0, 128, 128);
  }
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(8.4, 8.4),
    new THREE.MeshBasicMaterial({ map: glowTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  halo.position.set(7.2, 3.1, -27.7);
  backdrop.add(halo);

  const sun = new THREE.Mesh(new THREE.CircleGeometry(1.55, 48), new THREE.MeshBasicMaterial({ color: 0xffe3a6 }));
  sun.position.set(7.2, 3.2, -27.45);
  backdrop.add(sun);

  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xf4a48d, transparent: true, opacity: 0.55, depthWrite: false });
  for (const [x, y, rx, ry] of [
    [-6.5, 4.35, 4.4, 0.17],
    [11.5, 4.75, 3.4, 0.14],
    [-13.5, 5.1, 2.6, 0.1],
  ] as Array<[number, number, number, number]>) {
    const cloud = new THREE.Mesh(new THREE.CircleGeometry(1, 24), cloudMat);
    cloud.scale.set(rx, ry, 1);
    cloud.position.set(x, y, -28.25);
    backdrop.add(cloud);
  }

  // Distant hills (flat half-discs).
  const farHillMat = new THREE.MeshBasicMaterial({ color: 0x7d4f8d });
  for (const [x, rx, ry] of [
    [-15, 6.0, 1.15],
    [-6.5, 4.6, 0.8],
    [1.5, 4.0, 0.7],
    [13.0, 5.2, 1.0],
    [22.0, 6.0, 1.25],
  ] as Array<[number, number, number]>) {
    const hill = new THREE.Mesh(new THREE.CircleGeometry(1, 28, 0, Math.PI), farHillMat);
    hill.scale.set(rx, ry, 1);
    hill.position.set(x, 1.84, -27.15);
    backdrop.add(hill);
  }

  // Near skyline: houses, roofs and trees in darker plum silhouettes.
  const skylineMats = [new THREE.MeshBasicMaterial({ color: 0x3f315c }), new THREE.MeshBasicMaterial({ color: 0x493866 })];
  const houses: Array<[number, number, number, number]> = [
    // x, width, height, variant
    [-10.4, 0.8, 0.5, 0],
    [-9.2, 0.62, 0.82, 1],
    [-8.1, 0.56, 0.44, 0],
    [-4.2, 0.72, 0.56, 1],
    [-3.0, 0.5, 0.4, 0],
    [-1.2, 0.85, 0.72, 0],
    [0.1, 0.55, 0.46, 1],
    [3.9, 0.62, 0.5, 0],
    [5.0, 0.92, 0.66, 1],
    [11.6, 0.6, 0.46, 0],
    [12.7, 0.8, 0.78, 1],
    [14.0, 0.52, 0.5, 0],
    [16.2, 0.86, 0.6, 1],
    [19.4, 0.6, 0.72, 0],
  ];
  for (const [x, w, h, variant] of houses) {
    const body = new THREE.Mesh(new THREE.PlaneGeometry(w, h), skylineMats[variant]!);
    body.position.set(x, 1.86 + h / 2, -26.9);
    backdrop.add(body);
    if (variant === 1) {
      const roof = new THREE.Mesh(new THREE.CircleGeometry(w * 0.72, 3), skylineMats[0]!);
      roof.rotation.z = Math.PI / 2;
      roof.scale.set(0.5, 1, 1);
      roof.position.set(x, 1.86 + h + w * 0.2, -26.85);
      backdrop.add(roof);
    }
  }
  for (const [x, r] of [
    [-6.0, 0.42],
    [-1.9, 0.34],
    [2.2, 0.46],
    [6.4, 0.4],
    [10.2, 0.38],
    [15.0, 0.46],
    [18.0, 0.36],
  ] as Array<[number, number]>) {
    const tree = new THREE.Mesh(new THREE.CircleGeometry(r, 18), skylineMats[1]!);
    tree.position.set(x, 1.9 + r * 0.9, -26.8);
    backdrop.add(tree);
  }

  let lastAspect = 16 / 9;
  return {
    root,
    backdrop,
    followCamera(cameraX: number, aspect: number): void {
      lastAspect = aspect;
      backdrop.position.x = cameraX;
      // On narrow (portrait) screens, squeeze the backdrop so the sun stays in frame.
      backdrop.scale.x = Math.min(1, Math.max(0.45, aspect / 1.6));
      void lastAspect;
    },
  };
}
