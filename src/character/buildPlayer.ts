import * as THREE from 'three';
import { makeOutlineGeometry, PALETTE, type PlayerMaterials } from './materials';
import type { Rig } from './rig';

const OUTLINE = 0.0042;
const FINE_OUTLINE = 0.0032;

interface AddOptions {
  /** Outline thickness in metres, or false to skip the outline. */
  outline?: number | false;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smooth01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/** Capsule of the given total length whose pivot sits at the top end, pointing down -Y. */
function limb(radius: number, length: number, radial = 12): THREE.CapsuleGeometry {
  const g = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 5, radial);
  g.translate(0, -length / 2, 0);
  return g;
}

/** Ellipsoid with the given half-extents. */
function ball(rx: number, ry: number, rz: number, widthSegments = 16, heightSegments = 12): THREE.SphereGeometry {
  const g = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  g.scale(rx, ry, rz);
  return g;
}

/** Deform a unit-sphere point into the anime head radii (cheeks + small chin). */
function deformUnitPoint(x0: number, y0: number, z0: number, scale: number): [number, number, number] {
  let width = 1 + 0.07 * Math.exp(-(((y0 + 0.18) / 0.34) ** 2));
  const jawT = smooth01((-y0 - 0.05) / 0.95);
  width *= 1 - 0.24 * jawT ** 1.3;
  let depth = 1 + 0.03 * Math.exp(-(((y0 + 0.05) / 0.4) ** 2));
  depth *= 1 - 0.16 * smooth01((-y0 - 0.25) / 0.75);
  const chinT = smooth01((-y0 - 0.45) / 0.55);
  const y = y0 * (1 + 0.03 * chinT);
  return [x0 * width * 0.112 * scale, y * 0.109 * scale, z0 * depth * 0.102 * scale];
}

function deformHeadGeometry(geometry: THREE.BufferGeometry, scale: number): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  if (position) {
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = deformUnitPoint(position.getX(i), position.getY(i), position.getZ(i), scale);
      position.setXYZ(i, x, y, z);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  return geometry;
}

/** Anime head: a sphere pushed into a soft face — plump cheeks, a gently tapered jaw and a small chin. */
function makeHeadGeometry(): THREE.BufferGeometry {
  return deformHeadGeometry(new THREE.SphereGeometry(1, 48, 36), 1);
}

/** Point on the (deformed) head surface. phi is azimuth around Y (front = PI/2), theta from the top pole. */
function headSurfacePoint(phi: number, theta: number, scale: number): [number, number, number] {
  const sinTheta = Math.sin(theta);
  return deformUnitPoint(-Math.cos(phi) * sinTheta, Math.cos(theta), Math.sin(phi) * sinTheta, scale);
}

/**
 * Bangs as a surface patch hugging the forehead, with a zigzag lower edge:
 * the bottom boundary dips into points between notches that expose the forehead skin.
 */
function makeBangsGeometry(): THREE.BufferGeometry {
  const cols = 72;
  const rows = 16;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= cols; i++) {
    const a = -1.15 + (i / cols) * 2.3;
    const phi = Math.PI / 2 + a;
    const edge = Math.abs(a) / 1.15;
    const thetaTop = 0.3 + 0.42 * edge * edge;
    const tip = Math.abs(Math.sin(a * 7.5));
    const thetaBottom = 0.94 + 0.15 * Math.pow(tip, 0.8) + 0.08 * edge * edge;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const theta = thetaTop + (thetaBottom - thetaTop) * t;
      positions.push(...headSurfacePoint(phi, theta, 1.035));
    }
  }
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const a0 = i * (rows + 1) + j;
      const b0 = (i + 1) * (rows + 1) + j;
      indices.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Side lock as a surface patch tapering to a point at jaw level. side: +1 character left (+X), -1 right. */
function makeSideLockGeometry(side: 1 | -1): THREE.BufferGeometry {
  const cols = 20;
  const rows = 24;
  const positions: number[] = [];
  const indices: number[] = [];
  const centerA = side * 1.38;
  const thetaTop = 0.85;
  for (let i = 0; i <= cols; i++) {
    const u = -1 + (i / cols) * 2;
    const thetaBottom = 1.95 - 0.7 * Math.pow(Math.abs(u), 1.2);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const halfAngle = 0.11 * (1 - 0.72 * t);
      const phi = Math.PI / 2 + centerA + u * halfAngle;
      const theta = thetaTop + (thetaBottom - thetaTop) * t;
      positions.push(...headSurfacePoint(phi, theta, 1.05));
    }
  }
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const a0 = i * (rows + 1) + j;
      const b0 = (i + 1) * (rows + 1) + j;
      indices.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Illustrated anime face drawn onto a transparent canvas and mapped onto a
 * head-conforming patch: gradient irises with pupils and highlights, lashes,
 * brows, nose, open smile and blush. Coordinates are tuned to the patch mapping
 * (phi: PI/2-1.05 .. PI/2+1.05, theta: 0.55 .. 2.90 on the unit sphere).
 */
function makeFaceTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    return new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  }
  const W = 1024;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const CX = 512;
  const eyeCY = 470;
  const eyeDX = 178;

  const eyePath = (s: number): void => {
    ctx.beginPath();
    ctx.moveTo(-s * 112, 6);
    ctx.quadraticCurveTo(-s * 52, -108, s * 34, -116);
    ctx.quadraticCurveTo(s * 96, -112, s * 118, -20);
    ctx.quadraticCurveTo(s * 96, 72, s * 38, 104);
    ctx.quadraticCurveTo(-s * 30, 122, -s * 84, 84);
    ctx.quadraticCurveTo(-s * 116, 48, -s * 112, 6);
    ctx.closePath();
  };

  const drawEye = (cx: number, s: number): void => {
    ctx.save();
    ctx.translate(cx, eyeCY);
    ctx.scale(0.85, 0.85);
    // Iris clipped into the eye shape.
    ctx.save();
    eyePath(s);
    ctx.clip();
    const gradient = ctx.createLinearGradient(0, -132, 0, 132);
    gradient.addColorStop(0, '#241208');
    gradient.addColorStop(0.42, '#4a2a18');
    gradient.addColorStop(0.72, '#7a4a26');
    gradient.addColorStop(1, '#b0824f');
    ctx.fillStyle = gradient;
    ctx.fillRect(-140, -140, 280, 280);
    const glow = ctx.createRadialGradient(0, 42, 8, 0, 42, 130);
    glow.addColorStop(0, 'rgba(224, 174, 112, 0.5)');
    glow.addColorStop(1, 'rgba(224, 174, 112, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-140, -140, 280, 280);
    const topShade = ctx.createLinearGradient(0, -132, 0, -10);
    topShade.addColorStop(0, 'rgba(8, 6, 26, 0.55)');
    topShade.addColorStop(1, 'rgba(8, 6, 26, 0)');
    ctx.fillStyle = topShade;
    ctx.fillRect(-140, -140, 280, 150);
    // Pupil.
    ctx.fillStyle = '#0c091d';
    ctx.beginPath();
    ctx.ellipse(0, 14, 34, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    // Bottom light crescent.
    ctx.fillStyle = 'rgba(255, 214, 160, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 104, 56, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    // Highlights.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-24, -36, 24, 32, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(28, 54, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(-6, 88, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
    // Thick upper lash along the top edge.
    ctx.strokeStyle = '#1d1626';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(-s * 112, 6);
    ctx.quadraticCurveTo(-s * 44, -110, s * 36, -117);
    ctx.quadraticCurveTo(s * 98, -110, s * 118, -18);
    ctx.stroke();
    // Outer lash spikes.
    ctx.lineWidth = 9;
    const spikes: Array<[number, number, number, number]> = [
      [s * 74, -98, s * 104, -126],
      [s * 100, -64, s * 134, -82],
      [s * 116, -26, s * 146, -36],
    ];
    for (const [x0, y0, x1, y1] of spikes) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    // Lower lash (soft).
    ctx.strokeStyle = 'rgba(101, 54, 66, 0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-s * 68, 78);
    ctx.quadraticCurveTo(0, 104, s * 76, 60);
    ctx.stroke();
    // Double-eyelid line.
    ctx.strokeStyle = 'rgba(146, 90, 80, 0.4)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-s * 84, -124);
    ctx.quadraticCurveTo(0, -152, s * 84, -118);
    ctx.stroke();
    // Inner-corner warmth.
    ctx.fillStyle = 'rgba(244, 150, 140, 0.8)';
    ctx.beginPath();
    ctx.ellipse(-s * 108, 10, 10, 6, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawBrow = (cx: number, s: number): void => {
    ctx.strokeStyle = 'rgba(74, 52, 64, 0.75)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(cx - s * 102, 348);
    ctx.quadraticCurveTo(cx, 326, cx + s * 108, 344);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx + s * 30, 338);
    ctx.quadraticCurveTo(cx + s * 66, 334, cx + s * 108, 344);
    ctx.stroke();
  };

  // Right eye (canvas left, character right): outer side faces -x.
  drawEye(CX - eyeDX, -1);
  drawEye(CX + eyeDX, 1);
  drawBrow(CX - eyeDX, -1);
  drawBrow(CX + eyeDX, 1);

  // Nose: one soft stroke and a faint shadow under the tip.
  ctx.strokeStyle = 'rgba(178, 116, 92, 0.8)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(CX - 11, 562);
  ctx.quadraticCurveTo(CX, 592, CX + 15, 578);
  ctx.stroke();
  ctx.fillStyle = 'rgba(190, 120, 95, 0.35)';
  ctx.beginPath();
  ctx.ellipse(CX + 2, 590, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Blush: soft radial wash with three hatch strokes, below each eye.
  for (const s of [-1, 1]) {
    const bx = CX + s * 212;
    const by = 622;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1, 0.55);
    const blushGradient = ctx.createRadialGradient(0, 0, 10, 0, 0, 96);
    blushGradient.addColorStop(0, 'rgba(244, 130, 115, 0.65)');
    blushGradient.addColorStop(0.6, 'rgba(244, 130, 115, 0.3)');
    blushGradient.addColorStop(1, 'rgba(244, 130, 115, 0)');
    ctx.fillStyle = blushGradient;
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(238, 110, 100, 0.32)';
    ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      const y0 = by - 18 + i * 18;
      ctx.beginPath();
      ctx.moveTo(bx - 52, y0 + 12);
      ctx.lineTo(bx + 52, y0 - 10);
      ctx.stroke();
    }
  }

  // Open smile with teeth strip and tongue.
  ctx.save();
  ctx.translate(CX, 668);
  ctx.scale(1.25, 1.25);
  const mouthPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(-44, -6);
    ctx.quadraticCurveTo(0, 36, 44, -6);
    ctx.quadraticCurveTo(0, 10, -44, -6);
    ctx.closePath();
  };
  mouthPath();
  ctx.fillStyle = '#84313e';
  ctx.fill();
  ctx.save();
  mouthPath();
  ctx.clip();
  ctx.fillStyle = '#fff6ee';
  ctx.beginPath();
  ctx.moveTo(-44, -10);
  ctx.lineTo(44, -10);
  ctx.lineTo(44, 0);
  ctx.quadraticCurveTo(0, 13, -44, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e88a92';
  ctx.beginPath();
  ctx.ellipse(0, 20, 25, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  mouthPath();
  ctx.strokeStyle = '#9a4753';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Ribbon tail with a swallowtail notch. Hangs down -Y from the origin. */
function makeRibbonTailGeometry(width: number, length: number): THREE.ExtrudeGeometry {
  const w = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-w, 0);
  shape.lineTo(w, 0);
  shape.lineTo(w * 1.08, -length);
  shape.lineTo(w * 0.45, -length * 0.93);
  shape.lineTo(0, -length * 0.88);
  shape.lineTo(-w * 0.45, -length * 0.93);
  shape.lineTo(-w * 1.08, -length);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.007,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -0.0035);
  return geometry;
}

export function buildPlayer(rig: Rig, materials: PlayerMaterials): void {
  const { toon, flat, outline: outlineMaterial } = materials;
  const J = rig.joints;

  const add = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    options: AddOptions = {},
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    parent.add(mesh);
    if (options.outline !== false) {
      const thickness = typeof options.outline === 'number' ? options.outline : OUTLINE;
      const outline = new THREE.Mesh(makeOutlineGeometry(geometry, thickness), outlineMaterial);
      outline.castShadow = false;
      outline.receiveShadow = false;
      mesh.add(outline);
    }
    return mesh;
  };

  const skin = toon(PALETTE.skin);
  const hair = toon(PALETTE.hair);
  const hairShine = flat(PALETTE.hairShine, { transparent: true, opacity: 0.12, depthWrite: false });
  const navy = toon(PALETTE.navy);
  const navyDark = toon(PALETTE.navyDark);
  const skirtMat = toon(PALETTE.skirt, { side: THREE.DoubleSide });
  const cloth = toon(PALETTE.cloth, { side: THREE.DoubleSide });
  const clothFront = toon(PALETTE.cloth);
  const scarf = toon(PALETTE.scarf);
  const scarfTwoSided = toon(PALETTE.scarf, { side: THREE.DoubleSide });
  const ribbon = toon(PALETTE.ribbon);
  const ribbonDark = toon(PALETTE.ribbonDark);

  // ---------------------------------------------------------------- hips & pleated skirt
  add(J.hips, ball(0.118, 0.1, 0.094), navyDark, { outline: FINE_OUTLINE }).position.set(0, -0.02, 0);

  const skirtGroup = new THREE.Group();
  skirtGroup.name = 'skirt';
  J.hips.add(skirtGroup);

  const skirtGeometry = new THREE.CylinderGeometry(0.122, 0.232, 0.28, 72, 1, true);
  {
    const position = skirtGeometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const angle = Math.atan2(z, x);
      const bottomWeight = clamp01((0.14 - y) / 0.28);
      const fold = Math.sin(angle * 14);
      const scale = 1 + fold * 0.04 * bottomWeight;
      let newY = y;
      if (y < -0.139) newY += Math.abs(fold) * 0.005;
      position.setXYZ(i, x * scale, newY, z * scale);
    }
    skirtGeometry.computeVertexNormals();
  }
  skirtGeometry.translate(0, -0.065, 0);
  add(skirtGroup, skirtGeometry, skirtMat);

  const hemGeometry = new THREE.CylinderGeometry(0.226, 0.236, 0.022, 72, 1, true);
  {
    const position = hemGeometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const angle = Math.atan2(z, x);
      const scale = 1 + Math.sin(angle * 14) * 0.04;
      position.setX(i, x * scale);
      position.setZ(i, z * scale);
    }
    hemGeometry.computeVertexNormals();
  }
  hemGeometry.translate(0, -0.194, 0);
  add(skirtGroup, hemGeometry, toon(PALETTE.navyDark, { side: THREE.DoubleSide }), { outline: false });

  const waistGeometry = new THREE.CylinderGeometry(0.125, 0.128, 0.052, 18);
  waistGeometry.translate(0, 0.052, 0);
  add(J.hips, waistGeometry, navyDark, { outline: FINE_OUTLINE });

  // ---------------------------------------------------------------- torso: sailor blouse under an open white gi
  const blouseGeometry = new THREE.CylinderGeometry(0.118, 0.092, 0.3, 18);
  blouseGeometry.translate(0, 0.015, 0);
  add(J.chest, blouseGeometry, navy);
  add(J.chest, ball(0.118, 0.054, 0.09), navy).position.set(0, 0.152, 0);

  // Sailor collar back flap with twin white lines (peeks over the gi at the back).
  const flap = add(J.chest, new THREE.BoxGeometry(0.15, 0.085, 0.013), navyDark, { outline: FINE_OUTLINE });
  flap.position.set(0, 0.162, -0.152);
  flap.rotation.x = 0.4;
  for (const dy of [0.018, -0.005]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.146, 0.009, 0.004), flat(PALETTE.scarf));
    stripe.position.set(0, dy, -0.011);
    flap.add(stripe);
  }

  // White gi worn open at the front (gap centred on +Z, the character's front).
  const giOpening = 1.2;
  const giGeometry = new THREE.CylinderGeometry(0.142, 0.158, 0.315, 22, 1, true, giOpening / 2, Math.PI * 2 - giOpening);
  giGeometry.translate(0, -0.02, 0);
  add(J.chest, giGeometry, cloth);
  add(J.chest, ball(0.136, 0.03, 0.103), cloth).position.set(0, 0.133, -0.012);

  // Gi lapels along the opening edges, with a navy edge stripe on each.
  for (const side of [-1, 1]) {
    const lapel = add(J.chest, new THREE.BoxGeometry(0.034, 0.315, 0.024), clothFront, { outline: FINE_OUTLINE });
    lapel.position.set(side * 0.085, -0.02, 0.125);
    lapel.rotation.set(-0.031, side * 0.24, side * 0.022);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.315, 0.006), toon(PALETTE.navyDark));
    edge.position.set(side * 0.014, 0, 0.014);
    lapel.add(edge);
  }

  // Gi hem band + stitch line at the bottom of the jacket.
  const hemBandGeometry = new THREE.CylinderGeometry(0.159, 0.16, 0.024, 22, 1, true, giOpening / 2, Math.PI * 2 - giOpening);
  hemBandGeometry.translate(0, -0.166, 0);
  add(J.chest, hemBandGeometry, clothFront, { outline: false });
  const stitchGeometry = new THREE.CylinderGeometry(0.1605, 0.1605, 0.004, 22, 1, true, giOpening / 2, Math.PI * 2 - giOpening);
  stitchGeometry.translate(0, -0.15, 0);
  add(J.chest, stitchGeometry, flat(0xcbbfa8), { outline: false });

  // Sailor scarf bow: knot, loops and swallowtail tails.
  const knot = add(J.chest, ball(0.024, 0.02, 0.016), scarf, { outline: FINE_OUTLINE });
  knot.position.set(0, 0.09, 0.14);
  for (const side of [-1, 1]) {
    const tail = add(J.chest, makeRibbonTailGeometry(0.036, 0.085), scarfTwoSided, { outline: false });
    tail.position.set(side * 0.022, 0.084, 0.139);
    tail.rotation.set(-0.06, side * 0.16, side * 0.26);
  }

  // ---------------------------------------------------------------- neck & head
  const neckGeometry = new THREE.CylinderGeometry(0.033, 0.038, 0.1, 12);
  neckGeometry.translate(0, 0.035, 0);
  add(J.neck, neckGeometry, skin, { outline: FINE_OUTLINE });
  // Sculpted anime head (cheeks + small chin).
  add(J.head, makeHeadGeometry(), skin).position.set(0, 0.115, 0);

  // Ears with inner-ear detail.
  for (const side of [-1, 1]) {
    const ear = add(J.head, ball(0.013, 0.027, 0.02, 12, 10), skin, { outline: false });
    ear.position.set(side * 0.109, 0.112, -0.004);
    ear.rotation.y = side * 0.25;
    const innerEar = new THREE.Mesh(ball(0.006, 0.015, 0.011, 10, 8), toon(0xe9a58d));
    innerEar.position.set(side * 0.12, 0.112, 0.002);
    innerEar.rotation.y = side * 0.6;
    J.head.add(innerEar);
  }

  // ---------------------------------------------------------------- hair
  // Cap covering crown and back of the head.
  add(J.head, ball(0.128, 0.12, 0.117, 32, 24), hair, { outline: 0.0046 }).position.set(0, 0.13, -0.032);
  // Back hair mass falling to the nape behind the neck.
  const backHair = add(J.head, ball(0.104, 0.108, 0.064, 24, 18), hair, { outline: FINE_OUTLINE });
  backHair.position.set(0, 0.052, -0.092);
  backHair.rotation.x = 0.1;
  // Bangs: forehead-hugging patch with a zigzag lower edge.
  const bangs = new THREE.Mesh(makeBangsGeometry(), toon(PALETTE.hair, { side: THREE.DoubleSide }));
  bangs.position.set(0, 0.115, 0);
  bangs.castShadow = true;
  J.head.add(bangs);

  // Side locks hugging the sides of the head, tapering to jaw level.
  for (const side of [-1, 1] as const) {
    const lock = new THREE.Mesh(makeSideLockGeometry(side), toon(PALETTE.hair, { side: THREE.DoubleSide }));
    lock.position.set(0, 0.115, 0);
    lock.castShadow = true;
    J.head.add(lock);
  }

  // Hair shine bands on the crown.
  const shineSpots: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: [number, number, number] }> = [
    { pos: [-0.018, 0.216, 0.052], rot: [-0.5, -0.2, -0.42], scale: [0.068, 0.01, 0.014] },
  ];
  for (const shine of shineSpots) {
    const band = new THREE.Mesh(ball(1, 1, 1, 16, 10), hairShine);
    band.scale.set(...shine.scale);
    band.position.set(...shine.pos);
    band.rotation.set(...shine.rot);
    band.castShadow = false;
    J.head.add(band);
  }

  // Ahoge (cowlick) with a rounded tip.
  const ahogeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.012, 0.24, 0.03),
    new THREE.Vector3(0.017, 0.253, 0.025),
    new THREE.Vector3(0.034, 0.259, 0.014),
    new THREE.Vector3(0.05, 0.253, 0.004),
  ]);
  add(J.head, new THREE.TubeGeometry(ahogeCurve, 20, 0.0028, 7), hair, { outline: false });
  const ahogeTip = new THREE.Mesh(ball(0.0036, 0.0036, 0.0036, 10, 8), hair);
  ahogeTip.position.set(0.05, 0.253, 0.004);
  J.head.add(ahogeTip);

  // Ponytail segments with joint overlap spheres and a shine streak.
  add(rig.pony[0], limb(0.051, 0.14), hair);
  add(rig.pony[1], ball(0.046, 0.046, 0.046, 16, 12), hair);
  add(rig.pony[1], limb(0.042, 0.15), hair);
  add(rig.pony[2], ball(0.036, 0.036, 0.036, 14, 10), hair);
  add(rig.pony[2], limb(0.032, 0.135), hair);
  const ponyTip = add(rig.pony[2], limb(0.024, 0.1), hair);
  ponyTip.position.set(0, -0.128, 0);
  for (const [joint, y, sx, sy] of [
    [rig.pony[0], -0.072, 0.017, 0.062],
    [rig.pony[1], -0.075, 0.014, 0.055],
  ] as Array<[THREE.Object3D, number, number, number]>) {
    const shine = new THREE.Mesh(ball(1, 1, 1, 14, 10), hairShine);
    shine.scale.set(sx * 0.8, sy, 0.008);
    shine.position.set(-0.013, y, -0.036);
    shine.rotation.z = 0.16;
    shine.castShadow = false;
    joint.add(shine);
  }

  // Crimson ribbon bow at the ponytail base (over a slim scrunchie band).
  const bandGeometry = new THREE.TorusGeometry(0.044, 0.011, 8, 20);
  bandGeometry.rotateX(Math.PI / 2);
  const band = add(rig.pony[0], bandGeometry, ribbonDark, { outline: FINE_OUTLINE });
  band.position.set(0, -0.03, 0);
  const bowKnot = add(rig.pony[0], ball(0.017, 0.015, 0.014, 12, 10), ribbon, { outline: FINE_OUTLINE });
  bowKnot.position.set(0, -0.022, -0.048);
  for (const side of [-1, 1]) {
    const bowLoop = add(rig.pony[0], new THREE.TorusGeometry(0.024, 0.0105, 8, 18), ribbon, { outline: FINE_OUTLINE });
    bowLoop.scale.set(1.3, 0.72, 0.55);
    bowLoop.position.set(side * 0.034, -0.018, -0.052);
    bowLoop.rotation.set(0.2, side * 0.3, side * -0.6);
    const bowTail = add(rig.pony[0], makeRibbonTailGeometry(0.026, 0.075), ribbon, { outline: FINE_OUTLINE });
    bowTail.position.set(side * 0.02, -0.032, -0.05);
    bowTail.rotation.set(0.25, side * 0.2, side * 0.3);
  }

  // ---------------------------------------------------------------- face (illustrated patch on the head surface)
  const facePatchGeometry = deformHeadGeometry(
    new THREE.SphereGeometry(1, 64, 48, Math.PI / 2 - 1.05, 2.1, 0.55, 2.35),
    1.02,
  );
  const facePatch = new THREE.Mesh(
    facePatchGeometry,
    new THREE.MeshBasicMaterial({ map: makeFaceTexture(), transparent: true, depthWrite: false }),
  );
  facePatch.position.set(0, 0.115, 0);
  facePatch.renderOrder = 3;
  facePatch.castShadow = false;
  J.head.add(facePatch);

  // ---------------------------------------------------------------- arms
  const armJoints = [
    { arm: J.armR, forearm: J.forearmR, hand: J.handR, sign: -1 },
    { arm: J.armL, forearm: J.forearmL, hand: J.handL, sign: 1 },
  ];
  for (const { arm, forearm, hand, sign } of armJoints) {
    // White gi sleeve: soft shoulder cap + open elbow-length sleeve with a navy cuff.
    add(arm, ball(0.056, 0.052, 0.058), clothFront).position.set(0, -0.014, 0);
    const sleeveGeometry = new THREE.CylinderGeometry(0.058, 0.077, 0.195, 14, 1, true);
    sleeveGeometry.translate(0, -0.1, 0);
    add(arm, sleeveGeometry, cloth);
    const cuffGeometry = new THREE.CylinderGeometry(0.079, 0.083, 0.028, 14, 1, true);
    cuffGeometry.translate(0, -0.19, 0);
    add(arm, cuffGeometry, navy, { outline: false });

    add(arm, limb(0.036, 0.255), skin);
    add(forearm, ball(0.036, 0.036, 0.036, 12, 8), skin);
    add(forearm, limb(0.031, 0.235), skin);
    const fist = add(hand, ball(0.039, 0.043, 0.043), skin);
    fist.position.set(0, -0.03, 0.004);
    // Knuckle bumps across the front of the fist, plus the thumb.
    for (const offset of [-0.027, -0.009, 0.009, 0.027]) {
      const knuckle = new THREE.Mesh(ball(0.0115, 0.0115, 0.0115, 10, 8), skin);
      knuckle.position.set(offset, -0.056, 0.03);
      knuckle.castShadow = false;
      hand.add(knuckle);
    }
    const thumb = new THREE.Mesh(ball(0.013, 0.021, 0.013, 10, 8), skin);
    thumb.position.set(sign * 0.033, -0.04, 0.024);
    thumb.rotation.z = sign * -0.5;
    thumb.castShadow = false;
    hand.add(thumb);
  }

  // ---------------------------------------------------------------- legs & feet
  const footGeometry = new THREE.CapsuleGeometry(0.041, 0.092, 4, 10);
  footGeometry.rotateX(Math.PI / 2);
  footGeometry.translate(0, -0.03, 0.068);

  const legJoints = [
    { leg: J.legR, shin: J.shinR, foot: J.footR, medial: 1 },
    { leg: J.legL, shin: J.shinL, foot: J.footL, medial: -1 },
  ];
  for (const { leg, shin, foot, medial } of legJoints) {
    add(leg, limb(0.064, 0.41), skin);
    add(shin, ball(0.051, 0.054, 0.051, 14, 10), skin);
    add(shin, limb(0.047, 0.39), skin);
    add(foot, footGeometry.clone(), skin);
    // Heel rounding the back of the foot.
    const heel = new THREE.Mesh(ball(0.03, 0.028, 0.03, 12, 10), skin);
    heel.position.set(0, -0.037, -0.016);
    heel.castShadow = false;
    foot.add(heel);
    // Toes: big toe on the medial side, shrinking toward the outside.
    const toeOffsets = [0.028, 0.01, -0.008, -0.024];
    const toeRadii = [0.0135, 0.0115, 0.0105, 0.0085];
    toeOffsets.forEach((offset, index) => {
      const radius = toeRadii[index] ?? 0.009;
      const toe = new THREE.Mesh(ball(radius, radius * 0.82, radius * 1.05, 10, 8), skin);
      toe.position.set(medial * offset, -0.041, 0.148 - Math.abs(offset) * 0.35);
      toe.castShadow = false;
      foot.add(toe);
    });
    // White ankle sock band above the bare foot.
    const sockGeometry = new THREE.CylinderGeometry(0.0485, 0.0505, 0.02, 14);
    sockGeometry.translate(0, 0.007, 0);
    add(foot, sockGeometry, toon(0xeee6d8), { outline: false });
  }
}
