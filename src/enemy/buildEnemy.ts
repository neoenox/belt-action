import * as THREE from 'three';
import { makeOutlineGeometry, type PlayerMaterials } from '../character/materials';
import type { Rig } from '../character/rig';

export type EnemyVariant = 'grunt' | 'boss';

const OUTLINE = 0.0042;
const FINE_OUTLINE = 0.0032;

interface EnemyPalette {
  skin: number;
  skinShade: number;
  hair: number;
  hairLight: number;
  jacket: number;
  jacketShade: number;
  jacketLight: number;
  collar: number;
  pants: number;
  shoe: number;
  sole: number;
  button: number;
}

const PALETTES: Record<EnemyVariant, EnemyPalette> = {
  grunt: {
    skin: 0xefc39d,
    skinShade: 0xdfae86,
    hair: 0x1f1c27,
    hairLight: 0x3a3550,
    jacket: 0x282e48,
    jacketShade: 0x1c2133,
    jacketLight: 0x353d5c,
    collar: 0x353d5c,
    pants: 0x20263a,
    shoe: 0x18161f,
    sole: 0x2f2b38,
    button: 0xd8a544,
  },
  boss: {
    skin: 0xeec09a,
    skinShade: 0xddaa80,
    hair: 0xf0c052,
    hairLight: 0xf7d98a,
    jacket: 0x2c2239,
    jacketShade: 0x1f1830,
    jacketLight: 0x3b3152,
    collar: 0x3b3152,
    pants: 0x211c2f,
    shoe: 0x181520,
    sole: 0x322c40,
    button: 0xf2c14e,
  },
};

type Profile = ReadonlyArray<readonly [radius: number, y: number]>;

/** Smooth surface of revolution around +Y from (radius, y) profile points. */
function lathe(points: Profile, segments = 20): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)),
    segments,
  );
}

function ball(rx: number, ry: number, rz: number, widthSegments = 16, heightSegments = 12): THREE.SphereGeometry {
  const g = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  g.scale(rx, ry, rz);
  return g;
}

/**
 * Tapered tube swept along a curve: the workhorse for hair strands and other
 * organic pieces. The radius function controls thickness along the length.
 */
function taperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  radius: (t: number) => number,
  tubularSegments = 14,
  radialSegments = 8,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, point);
    const r = radius(t);
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];
    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(
        point.x + r * (cos * normal.x + sin * binormal.x),
        point.y + r * (cos * normal.y + sin * binormal.y),
        point.z + r * (cos * normal.z + sin * binormal.z),
      );
    }
  }
  for (let i = 1; i <= tubularSegments; i++) {
    for (let j = 1; j <= radialSegments; j++) {
      const a = (radialSegments + 1) * (i - 1) + (j - 1);
      const b = (radialSegments + 1) * i + (j - 1);
      const c = (radialSegments + 1) * i + j;
      const d = (radialSegments + 1) * (i - 1) + j;
      indices.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/**
 * Paints the face (lids, iris, highlights, brows, nose shadow, smirk) onto a
 * canvas mapped over the front of the head. Drawn art reads far better at this
 * size than stacked 3D blobs.
 */
function paintFace(palette: EnemyPalette, boss: boolean): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = css(palette.skin);
  ctx.fillRect(0, 0, W, H);

  // Soft hair shadow across the forehead.
  const shadow = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  shadow.addColorStop(0, 'rgba(90,50,30,0.45)');
  shadow.addColorStop(1, 'rgba(90,50,30,0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, W, H * 0.3);

  const eyeY = H * 0.5;
  const eyeDX = W * 0.245;
  const eyeW = W * 0.225;
  const eyeH = H * 0.135;

  for (const side of [-1, 1]) {
    const cx = W / 2 + side * eyeDX;
    const inner = cx - side * eyeW * 0.5;
    const outer = cx + side * eyeW * 0.5;

    // Sharp, slanted eye opening: inner corner low, outer corner raised.
    ctx.beginPath();
    ctx.moveTo(outer, eyeY - eyeH * 0.08);
    ctx.quadraticCurveTo(cx + side * eyeW * 0.08, eyeY - eyeH * 0.72, inner, eyeY + eyeH * 0.22);
    ctx.quadraticCurveTo(cx, eyeY + eyeH * 0.44, outer, eyeY - eyeH * 0.08);
    ctx.closePath();
    ctx.fillStyle = '#efe6da';
    ctx.fill();

    // Iris, pupil and lid shadow, clipped to the eye opening.
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#241f2e';
    ctx.beginPath();
    ctx.ellipse(cx - side * eyeW * 0.04, eyeY + eyeH * 0.03, eyeW * 0.29, eyeH * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5c527a';
    ctx.beginPath();
    ctx.ellipse(cx - side * eyeW * 0.04, eyeY + eyeH * 0.2, eyeW * 0.19, eyeH * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f0c14';
    ctx.beginPath();
    ctx.ellipse(cx - side * eyeW * 0.04, eyeY + eyeH * 0.02, eyeW * 0.12, eyeH * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    const lidShade = ctx.createLinearGradient(0, eyeY - eyeH * 0.6, 0, eyeY + eyeH * 0.2);
    lidShade.addColorStop(0, 'rgba(35,18,28,0.55)');
    lidShade.addColorStop(1, 'rgba(35,18,28,0)');
    ctx.fillStyle = lidShade;
    ctx.fillRect(cx - eyeW, eyeY - eyeH, eyeW * 2, eyeH * 3);
    ctx.restore();

    // Highlight.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx - side * eyeW * 0.12, eyeY - eyeH * 0.16, eyeW * 0.07, eyeH * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy upper lash with an outer flick.
    ctx.strokeStyle = '#16121d';
    ctx.lineWidth = H * 0.024;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(outer, eyeY - eyeH * 0.08);
    ctx.quadraticCurveTo(cx + side * eyeW * 0.08, eyeY - eyeH * 0.76, inner, eyeY + eyeH * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(outer, eyeY - eyeH * 0.08);
    ctx.lineTo(outer + side * eyeW * 0.14, eyeY - eyeH * 0.34);
    ctx.stroke();

    // Thin lower lid on the outer half only.
    ctx.strokeStyle = 'rgba(70,35,35,0.5)';
    ctx.lineWidth = H * 0.005;
    ctx.beginPath();
    ctx.moveTo(cx + side * eyeW * 0.02, eyeY + eyeH * 0.44);
    ctx.quadraticCurveTo(cx + side * eyeW * 0.28, eyeY + eyeH * 0.3, outer, eyeY - eyeH * 0.04);
    ctx.stroke();

    // Angry brow: thick wedge with the inner end pulled down.
    ctx.fillStyle = '#1b1722';
    ctx.beginPath();
    ctx.moveTo(outer + side * eyeW * 0.12, eyeY - eyeH * 1.2);
    ctx.lineTo(inner - side * eyeW * 0.06, eyeY - eyeH * 0.66);
    ctx.lineTo(inner - side * eyeW * 0.02, eyeY - eyeH * 0.46);
    ctx.lineTo(outer + side * eyeW * 0.14, eyeY - eyeH * 0.96);
    ctx.closePath();
    ctx.fill();

    // Cheekbone shadow.
    ctx.fillStyle = 'rgba(200,125,95,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx + side * eyeW * 0.16, eyeY + eyeH * 1.1, eyeW * 0.3, eyeH * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tired, mean under-eye shadow.
    ctx.fillStyle = 'rgba(95,50,55,0.2)';
    ctx.beginPath();
    ctx.ellipse(cx + side * eyeW * 0.05, eyeY + eyeH * 0.72, eyeW * 0.32, eyeH * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Slit shaved through one brow.
  ctx.strokeStyle = css(palette.skin);
  ctx.lineWidth = H * 0.007;
  ctx.beginPath();
  ctx.moveTo(W / 2 - eyeDX + eyeW * 0.04, eyeY - eyeH * 1.08);
  ctx.lineTo(W / 2 - eyeDX + eyeW * 0.16, eyeY - eyeH * 0.78);
  ctx.stroke();

  // Old stitched scar cutting through the other brow.
  ctx.strokeStyle = 'rgba(222,170,152,0.95)';
  ctx.lineWidth = H * 0.009;
  ctx.beginPath();
  ctx.moveTo(W * 0.695, H * 0.31);
  ctx.lineTo(W * 0.735, H * 0.46);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190,128,112,0.9)';
  ctx.lineWidth = H * 0.004;
  for (let i = 0; i < 4; i++) {
    const t = 0.12 + i * 0.24;
    const x = W * (0.695 + 0.04 * t);
    const y = H * (0.31 + 0.15 * t);
    ctx.beginPath();
    ctx.moveTo(x - W * 0.011, y - H * 0.007);
    ctx.lineTo(x + W * 0.011, y + H * 0.007);
    ctx.stroke();
  }

  // Scowl crease between the brows.
  ctx.strokeStyle = 'rgba(150,85,65,0.75)';
  ctx.lineWidth = H * 0.008;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + side * W * 0.012, H * 0.4);
    ctx.lineTo(W / 2 + side * W * 0.03, H * 0.465);
    ctx.stroke();
  }

  // Nose with nostril shadows.
  ctx.strokeStyle = 'rgba(165,100,78,0.6)';
  ctx.lineWidth = H * 0.009;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.014, H * 0.655);
  ctx.quadraticCurveTo(W / 2, H * 0.69, W / 2 + W * 0.016, H * 0.655);
  ctx.stroke();
  ctx.fillStyle = 'rgba(120,65,55,0.55)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(W / 2 + side * W * 0.022, H * 0.672, W * 0.007, H * 0.004, side * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Snarling mouth: hard asymmetric line, dark opening and a fang.
  ctx.strokeStyle = '#6e3338';
  ctx.lineWidth = H * 0.012;
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.115, H * 0.775);
  ctx.quadraticCurveTo(W / 2 - W * 0.02, H * 0.805, W / 2 + W * 0.115, H * 0.76);
  ctx.stroke();
  ctx.fillStyle = '#40191f';
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.11, H * 0.778);
  ctx.quadraticCurveTo(W / 2 - W * 0.03, H * 0.8, W / 2 + W * 0.03, H * 0.79);
  ctx.lineTo(W / 2 + W * 0.02, H * 0.815);
  ctx.quadraticCurveTo(W / 2 - W * 0.04, H * 0.82, W / 2 - W * 0.1, H * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f7f1e6';
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.055, H * 0.797);
  ctx.lineTo(W / 2 - W * 0.04, H * 0.83);
  ctx.lineTo(W / 2 - W * 0.025, H * 0.8);
  ctx.closePath();
  ctx.fill();
  // Lower lip shadow and chin crease.
  ctx.strokeStyle = 'rgba(160,95,80,0.35)';
  ctx.lineWidth = H * 0.006;
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.06, H * 0.825);
  ctx.quadraticCurveTo(W / 2, H * 0.84, W / 2 + W * 0.07, H * 0.815);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,95,80,0.3)';
  ctx.lineWidth = H * 0.005;
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.03, H * 0.875);
  ctx.quadraticCurveTo(W / 2, H * 0.89, W / 2 + W * 0.03, H * 0.875);
  ctx.stroke();

  if (boss) {
    // Scar through the eyebrow area for the boss.
    ctx.strokeStyle = 'rgba(150,80,70,0.8)';
    ctx.lineWidth = H * 0.008;
    ctx.beginPath();
    ctx.moveTo(W * 0.68, H * 0.3);
    ctx.lineTo(W * 0.72, H * 0.38);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Builds a delinquent in a black gakuran on the shared character rig:
 * stand collar with white rim, gold buttons, pompadour, trousers and black
 * shoes. "boss" gets a long coat, blond pompadour and sunglasses.
 *
 * Joints are deliberately jointless: each limb is a lathed sleeve whose top
 * hides inside the parent segment, so elbows/knees read as cloth folds rather
 * than exposed ball joints.
 */
export function buildEnemy(rig: Rig, materials: PlayerMaterials, variant: EnemyVariant): void {
  const { toon, flat, outline: outlineMaterial } = materials;
  const J = rig.joints;
  const boss = variant === 'boss';
  const palette = PALETTES[variant];

  const add = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    options: { outline?: number | false } = {},
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    parent.add(mesh);
    if (options.outline !== false) {
      const thickness = typeof options.outline === 'number' ? options.outline : OUTLINE;
      const outline = new THREE.Mesh(makeOutlineGeometry(geometry, thickness), outlineMaterial);
      outline.castShadow = false;
      // Child of the mesh so the mesh's own position/rotation carries the outline along.
      mesh.add(outline);
    }
    return mesh;
  };

  const jacket = toon(palette.jacket);
  const jacketShade = toon(palette.jacketShade);
  const jacketLight = toon(palette.jacketLight);
  const jacketDouble = toon(palette.jacket, { side: THREE.DoubleSide });
  const collarMat = toon(palette.collar, { side: THREE.DoubleSide });
  const pants = toon(palette.pants);
  const shoe = toon(palette.shoe);
  const soleMat = toon(palette.sole);
  const skin = toon(palette.skin);
  const skinShade = toon(palette.skinShade);
  const hair = toon(palette.hair);
  const hairLight = toon(palette.hairLight);
  const gold = toon(palette.button);
  const white = toon(0xf1ece0);
  const dark = flat(0x15131b);
  const glintMat = flat(0xffffff);

  // ---------------------------------------------------------------- hips / trousers / long coat
  add(
    J.hips,
    lathe(
      [
        [0.0, 0.075],
        [0.06, 0.07],
        [0.105, 0.05],
        [0.126, 0.01],
        [0.125, -0.05],
        [0.11, -0.09],
        [0.08, -0.105],
        [0.0, -0.108],
      ],
      20,
    ),
    pants,
    { outline: FINE_OUTLINE },
  );

  if (boss) {
    const coatSkirt = new THREE.CylinderGeometry(0.132, 0.22, 0.44, 20, 1, true);
    coatSkirt.translate(0, -0.18, 0);
    add(J.hips, coatSkirt, jacketDouble);
    const coatHem = new THREE.CylinderGeometry(0.222, 0.224, 0.03, 20, 1, true);
    coatHem.translate(0, -0.395, 0);
    add(J.hips, coatHem, toon(0xe8dcc0, { side: THREE.DoubleSide }), { outline: FINE_OUTLINE });
  }

  // ---------------------------------------------------------------- gakuran jacket torso
  add(
    J.chest,
    lathe(
      [
        [0.0, 0.182],
        [0.07, 0.175],
        [0.125, 0.162],
        [0.158, 0.142],
        [0.172, 0.105],
        [0.169, 0.03],
        [0.159, -0.05],
        [0.153, -0.13],
        [0.156, -0.19],
        [0.142, -0.212],
        [0.1, -0.224],
        [0.0, -0.227],
      ],
      28,
    ),
    jacket,
  );

  // Front placket and button row (buttons are rimmed discs, not blobs).
  const placket = add(J.chest, new THREE.BoxGeometry(0.03, 0.34, 0.014), jacketShade, { outline: false });
  placket.position.set(0, -0.02, 0.157);
  placket.castShadow = false;
  const placketEdge = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.34, 0.006), jacketLight);
  placketEdge.position.set(0.013, -0.02, 0.163);
  placketEdge.castShadow = false;
  J.chest.add(placketEdge);
  const buttonDisc = new THREE.CylinderGeometry(0.0125, 0.0125, 0.006, 14);
  buttonDisc.rotateX(Math.PI / 2);
  const buttonRim = new THREE.TorusGeometry(0.0125, 0.0022, 6, 16);
  for (let i = 0; i < 5; i++) {
    const y = 0.118 - i * 0.062;
    const z = 0.166 - i * 0.0015;
    const button = new THREE.Mesh(buttonDisc, i === 0 ? gold : toon(palette.button));
    button.position.set(0, y, z);
    button.castShadow = false;
    J.chest.add(button);
    const rim = new THREE.Mesh(buttonRim, gold);
    rim.position.set(0, y, z + 0.003);
    rim.castShadow = false;
    J.chest.add(rim);
  }

  // Jacket hem band and side seams give the torso a tailored finish.
  const hemBand = new THREE.CylinderGeometry(0.153, 0.144, 0.03, 28, 1, true);
  hemBand.translate(0, -0.207, 0);
  add(J.chest, hemBand, jacketShade, { outline: false });
  for (const side of [-1, 1]) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.34, 0.006), jacketShade);
    seam.position.set(side * 0.158, -0.02, 0.02);
    J.chest.add(seam);
  }

  // Breast welt pocket (left side only, like a worn gakuran).
  const pocket = add(J.chest, new THREE.BoxGeometry(0.062, 0.014, 0.008), jacketShade, { outline: false });
  pocket.position.set(0.072, 0.062, 0.152);
  pocket.rotation.set(0.05, 0.12, 0.32);
  pocket.castShadow = false;

  // Stand collar (gakuran no eri) with white inner rim and a hook tab.
  add(
    J.chest,
    lathe(
      [
        [0.05, 0.246],
        [0.066, 0.24],
        [0.07, 0.212],
        [0.062, 0.18],
      ],
      22,
    ),
    collarMat,
    { outline: FINE_OUTLINE },
  );
  add(
    J.chest,
    lathe(
      [
        [0.0, 0.286],
        [0.03, 0.283],
        [0.049, 0.275],
        [0.052, 0.264],
        [0.044, 0.254],
        [0.0, 0.252],
      ],
      22,
    ),
    white,
    { outline: false },
  );
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.01), gold);
  hook.position.set(-0.03, 0.232, 0.056);
  hook.rotation.z = 0.3;
  J.chest.add(hook);

  // Student badge pin on the collar.
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 10), gold);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0.034, 0.225, 0.062);
  J.chest.add(badge);

  // Delinquent chain across the chest.
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.0035, 6, 32, Math.PI * 0.8), gold);
  chain.position.set(0, 0.14, 0.148);
  chain.rotation.set(0.15, 0, Math.PI * 0.6);
  chain.castShadow = false;
  J.chest.add(chain);

  // ---------------------------------------------------------------- neck & head
  add(
    J.neck,
    lathe(
      [
        [0.0, 0.085],
        [0.034, 0.08],
        [0.041, 0.06],
        [0.045, 0.02],
        [0.047, -0.01],
        [0.0, -0.015],
      ],
      18,
    ),
    skin,
    { outline: FINE_OUTLINE },
  );
  // Chin shadow on the neck.
  const neckShadow = new THREE.Mesh(ball(0.036, 0.02, 0.03, 12, 8), skinShade);
  neckShadow.position.set(0, 0.045, 0.018);
  J.neck.add(neckShadow);

  add(J.head, ball(0.104, 0.112, 0.102, 32, 24), skin).position.set(0, 0.115, 0);
  // Jaw block squares off the chin so the head is not a plain sphere.
  add(J.head, ball(0.08, 0.056, 0.084, 20, 16), skin).position.set(0, 0.055, 0.014);
  for (const side of [-1, 1]) {
    const ear = add(J.head, ball(0.011, 0.026, 0.018, 12, 10), skin, { outline: false });
    ear.position.set(side * 0.101, 0.112, -0.006);
    ear.rotation.y = side * 0.35;
    const concha = new THREE.Mesh(ball(0.005, 0.014, 0.008, 8, 6), skinShade);
    concha.position.set(side * 0.106, 0.112, -0.002);
    concha.rotation.y = side * 0.35;
    J.head.add(concha);
    // Gold hoop in the earlobe.
    const earring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0022, 6, 16), gold);
    earring.position.set(side * 0.103, 0.087, -0.004);
    earring.rotation.y = Math.PI / 2;
    J.head.add(earring);
  }

  // Painted face wrapped over the front of the head.
  const faceGeometry = new THREE.SphereGeometry(1, 40, 28, Math.PI / 2 - 0.7, 1.4, 0.95, 1.35);
  faceGeometry.scale(0.1058, 0.1138, 0.1038);
  faceGeometry.translate(0, 0.115, 0);
  const faceMaterial = toon(0xffffff);
  faceMaterial.map = paintFace(palette, boss);
  add(J.head, faceGeometry, faceMaterial, { outline: false });

  if (boss) {
    // Hair: cap and back mass first, then sculpted strands on top.
    add(J.head, ball(0.115, 0.113, 0.112, 32, 24), hair, { outline: 0.0046 }).position.set(0, 0.125, -0.028);
    add(J.head, ball(0.09, 0.078, 0.06, 20, 16), hair, { outline: false }).position.set(0, 0.1, -0.075);

    const strandSpecs: ReadonlyArray<readonly [points: ReadonlyArray<readonly [number, number, number]>, radius: number]> = [
      // Main pompadour sweep.
      [[[0, 0.19, 0.07], [0, 0.27, 0.1], [0, 0.33, 0.02], [0, 0.32, -0.07], [0, 0.27, -0.12]], 0.042],
      [[[0.05, 0.185, 0.06], [0.06, 0.26, 0.08], [0.07, 0.31, 0.0], [0.08, 0.29, -0.08]], 0.034],
      [[[-0.05, 0.185, 0.06], [-0.06, 0.26, 0.08], [-0.07, 0.31, 0.0], [-0.08, 0.29, -0.08]], 0.034],
      [[[0.085, 0.16, 0.03], [0.1, 0.22, 0.02], [0.105, 0.24, -0.06], [0.09, 0.2, -0.1]], 0.028],
      [[[-0.085, 0.16, 0.03], [-0.1, 0.22, 0.02], [-0.105, 0.24, -0.06], [-0.09, 0.2, -0.1]], 0.028],
      [[[0.02, 0.19, 0.05], [0.03, 0.25, 0.05], [0.04, 0.28, -0.04], [0.04, 0.24, -0.11]], 0.03],
      [[[-0.02, 0.19, 0.05], [-0.03, 0.25, 0.05], [-0.04, 0.28, -0.04], [-0.04, 0.24, -0.11]], 0.03],
      // Side locks falling in front of the ears.
      [[[0.09, 0.15, 0.05], [0.105, 0.11, 0.06], [0.108, 0.06, 0.05]], 0.022],
      [[[-0.09, 0.15, 0.05], [-0.105, 0.11, 0.06], [-0.108, 0.06, 0.05]], 0.022],
      // Back spikes.
      [[[0.04, 0.17, -0.08], [0.05, 0.14, -0.12], [0.04, 0.08, -0.14]], 0.03],
      [[[-0.04, 0.17, -0.08], [-0.05, 0.14, -0.12], [-0.04, 0.08, -0.14]], 0.03],
      [[[0, 0.18, -0.09], [0, 0.15, -0.14], [0, 0.09, -0.15]], 0.032],
    ];
    for (const [points, radius] of strandSpecs) {
      const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      add(
        J.head,
        taperedTube(curve, (t) => radius * Math.pow(1 - t, 0.65) + 0.003),
        hair,
        { outline: FINE_OUTLINE },
      );
    }
    // Front fringe tips over the forehead.
    for (let i = -2; i <= 2; i++) {
      const root = new THREE.Vector3(i * 0.032, 0.185, 0.085 - Math.abs(i) * 0.006);
      const tip = new THREE.Vector3(i * 0.04, 0.145, 0.105 - Math.abs(i) * 0.004);
      const mid = root.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.012, 0.012));
      const curve = new THREE.CatmullRomCurve3([root, mid, tip]);
      add(J.head, taperedTube(curve, (t) => 0.016 * (1 - t) + 0.002, 8, 6), hair, { outline: false });
    }
    // Hair sheen.
    const sheen = add(J.head, ball(0.045, 0.01, 0.018, 12, 8), hairLight, { outline: false });
    sheen.position.set(0.02, 0.295, 0.035);
    sheen.rotation.x = -0.5;
  } else {
    // Shaved head: skin only, with a scar across the crown.
    const scar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.005, 0.008), toon(0xcf8a76));
    scar.position.set(0.028, 0.196, 0.024);
    scar.rotation.set(0.2, 0.45, 0.35);
    J.head.add(scar);
  }

  // Face extras kept in 3D: nose, ears already above, plus plaster for the grunt.
  const nose = add(J.head, ball(0.0085, 0.0105, 0.0115, 10, 8), skinShade, { outline: false });
  nose.castShadow = false;
  nose.position.set(0, 0.088, 0.0995);

  // Sunglasses over the painted eyes: everybody wears shades, the boss's are
  // a touch bigger and darker-framed.
  for (const side of [-1, 1]) {
    const lens = new THREE.Mesh(ball(boss ? 0.033 : 0.031, boss ? 0.02 : 0.017, 0.01, 16, 12), dark);
    lens.position.set(side * 0.037, 0.122, 0.096);
    lens.rotation.y = side * 0.36;
    J.head.add(lens);
    const shine = new THREE.Mesh(ball(0.009, 0.005, 0.003, 8, 6), glintMat);
    shine.position.set(side * 0.045, boss ? 0.129 : 0.126, 0.104);
    J.head.add(shine);
    // Temple arm running back to the ear.
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.005, 0.005), dark);
    temple.position.set(side * 0.075, 0.122, 0.062);
    temple.rotation.y = side * 0.35;
    J.head.add(temple);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.008), dark);
  bridge.position.set(0, 0.126, 0.099);
  J.head.add(bridge);

  if (!boss) {
    // Crossed plaster on the cheek.
    for (const angle of [0.6, -0.6]) {
      const plaster = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.004), toon(0xf3ead6));
      plaster.position.set(-0.062, 0.09, 0.077);
      plaster.rotation.set(0, -0.5, angle);
      J.head.add(plaster);
    }
  }

  // ---------------------------------------------------------------- arms (long sleeves)
  for (const { arm, forearm, hand } of [
    { arm: J.armR, forearm: J.forearmR, hand: J.handR },
    { arm: J.armL, forearm: J.forearmL, hand: J.handL },
  ]) {
    // Sleeve: a soft shoulder slope (no deltoid ball) flowing into a taper.
    // The mouth at the elbow flares slightly so the forearm emerges from a
    // cloth opening instead of a sphere.
    add(
      arm,
      lathe(
        [
          [0.0, 0.058],
          [0.032, 0.052],
          [0.054, 0.038],
          [0.069, 0.014],
          [0.077, -0.02],
          [0.072, -0.08],
          [0.059, -0.15],
          [0.054, -0.2],
          [0.053, -0.235],
          [0.056, -0.252],
          [0.05, -0.258],
          [0.0, -0.26],
        ],
        24,
      ),
      jacket,
    );
    // Shoulder seam.
    const shoulderSeam = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.004, 5, 20), jacketShade);
    shoulderSeam.position.set(0, 0.004, 0);
    shoulderSeam.rotation.x = Math.PI / 2;
    arm.add(shoulderSeam);

    add(
      forearm,
      lathe(
        [
          [0.0, 0.03],
          [0.028, 0.024],
          [0.044, 0.01],
          [0.049, -0.02],
          [0.047, -0.08],
          [0.045, -0.14],
          [0.045, -0.18],
          [0.049, -0.198],
          [0.05, -0.218],
          [0.045, -0.232],
          [0.033, -0.24],
          [0.0, -0.242],
        ],
        20,
      ),
      jacket,
    );
    // Sleeve cuff.
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.05, 0.022, 20, 1, true), jacketShade);
    cuff.position.set(0, -0.208, 0);
    forearm.add(cuff);

    // Fist sculpted as a lathed hand: wrist, palm block, knuckle line.
    const fistGeometry = lathe(
      [
        [0.0, 0.014],
        [0.026, 0.01],
        [0.036, -0.006],
        [0.04, -0.028],
        [0.043, -0.05],
        [0.042, -0.068],
        [0.036, -0.08],
        [0.022, -0.086],
        [0.0, -0.088],
      ],
      18,
    );
    fistGeometry.scale(1.03, 1, 0.96);
    add(hand, fistGeometry, skin);
    // Wrist crease.
    const wristCrease = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 5, 16), skinShade);
    wristCrease.position.set(0, -0.004, 0);
    wristCrease.rotation.x = Math.PI / 2;
    hand.add(wristCrease);
    // Curled fingers across the front of the fist.
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.02, 3, 8), skinShade);
      finger.position.set(-0.026 + i * 0.0175, -0.056, 0.03);
      finger.rotation.set(Math.PI / 2, 0, 0.1);
      hand.add(finger);
    }
    // Thumb folded over the fingers.
    const thumbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.032, -0.018, 0.012),
      new THREE.Vector3(-0.042, -0.048, 0.024),
      new THREE.Vector3(-0.026, -0.072, 0.034),
    ]);
    add(hand, taperedTube(thumbCurve, (t) => 0.013 * (1 - t) + 0.005, 8, 7), skin, { outline: false });
  }

  // ---------------------------------------------------------------- legs (trousers + shoes)
  for (const { leg, shin, foot } of [
    { leg: J.legR, shin: J.shinR, foot: J.footR },
    { leg: J.legL, shin: J.shinL, foot: J.footL },
  ]) {
    add(
      leg,
      lathe(
        [
          [0.0, 0.032],
          [0.045, 0.026],
          [0.072, 0.01],
          [0.083, -0.025],
          [0.082, -0.09],
          [0.077, -0.18],
          [0.072, -0.28],
          [0.068, -0.35],
          [0.066, -0.392],
          [0.062, -0.4],
          [0.052, -0.406],
          [0.03, -0.408],
          [0.0, -0.409],
        ],
        22,
      ),
      pants,
    );
    add(
      shin,
      lathe(
        [
          [0.0, 0.04],
          [0.04, 0.036],
          [0.064, 0.024],
          [0.067, 0.0],
          [0.069, -0.05],
          [0.069, -0.1],
          [0.065, -0.17],
          [0.061, -0.24],
          [0.06, -0.3],
          [0.062, -0.345],
          [0.058, -0.365],
          [0.044, -0.375],
          [0.0, -0.378],
        ],
        20,
      ),
      pants,
    );
    // Trouser hem cuff.
    const trouserCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.061, 0.063, 0.024, 20, 1, true), toon(palette.pants));
    trouserCuff.position.set(0, -0.352, 0);
    shin.add(trouserCuff);

    // Shoe: rounded body, sole slab, toe cap, lace patch and a shine.
    const shoeBody = new THREE.CapsuleGeometry(0.045, 0.1, 4, 16);
    shoeBody.rotateX(Math.PI / 2);
    shoeBody.translate(0, -0.028, 0.07);
    add(foot, shoeBody, shoe, { outline: FINE_OUTLINE });
    const sole = new THREE.CapsuleGeometry(0.043, 0.12, 3, 14);
    sole.rotateX(Math.PI / 2);
    sole.scale(1.06, 0.3, 1.0);
    sole.translate(0, -0.058, 0.075);
    add(foot, sole, soleMat, { outline: false });
    const toe = new THREE.CapsuleGeometry(0.04, 0.02, 3, 14);
    toe.rotateX(Math.PI / 2);
    toe.scale(1.05, 0.9, 1.0);
    toe.translate(0, -0.036, 0.152);
    add(foot, toe, shoe, { outline: false });
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.007, 0.03), soleMat);
    lace.position.set(0, -0.008, 0.088);
    lace.rotation.x = 0.35;
    foot.add(lace);
    for (let i = 0; i < 3; i++) {
      const laceLine = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.0035, 0.005), toon(0x4a4458));
      laceLine.position.set(0, -0.001 + i * 0.006, 0.084 + i * 0.008);
      laceLine.rotation.x = 0.35;
      foot.add(laceLine);
    }
    const shine = new THREE.Mesh(ball(0.02, 0.006, 0.03, 10, 6), flat(0x55506a));
    shine.position.set(-0.014, -0.012, 0.14);
    shine.rotation.x = 0.3;
    foot.add(shine);
  }
}
