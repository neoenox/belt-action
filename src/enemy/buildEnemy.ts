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

/** Tapered hair spike: base at the origin, tip at +Y. */
function strand(length: number, radius: number, radialSegments = 8): THREE.ConeGeometry {
  const g = new THREE.ConeGeometry(radius, length, radialSegments, 1);
  g.translate(0, length / 2, 0);
  return g;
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
  const mouthMat = flat(0x7d3f3f);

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
        [0.166, 0.105],
        [0.163, 0.03],
        [0.156, -0.05],
        [0.151, -0.13],
        [0.154, -0.19],
        [0.142, -0.212],
        [0.1, -0.224],
        [0.0, -0.227],
      ],
      24,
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
  const buttonDisc = new THREE.CylinderGeometry(0.0125, 0.0125, 0.006, 12);
  buttonDisc.rotateX(Math.PI / 2);
  const buttonRim = new THREE.TorusGeometry(0.0125, 0.0022, 6, 14);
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
  const hemBand = new THREE.CylinderGeometry(0.153, 0.144, 0.03, 24, 1, true);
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
      20,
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
      20,
    ),
    white,
    { outline: false },
  );
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.01), gold);
  hook.position.set(-0.03, 0.232, 0.056);
  hook.rotation.z = 0.3;
  J.chest.add(hook);

  // Student badge pin on the collar.
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 8), gold);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0.034, 0.225, 0.062);
  J.chest.add(badge);

  // Delinquent chain across the chest.
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.0035, 6, 28, Math.PI * 0.8), gold);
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
        [0.03, 0.08],
        [0.036, 0.06],
        [0.04, 0.02],
        [0.042, -0.01],
        [0.0, -0.015],
      ],
      16,
    ),
    skin,
    { outline: FINE_OUTLINE },
  );
  // Chin shadow on the neck.
  const neckShadow = new THREE.Mesh(ball(0.036, 0.02, 0.03, 12, 8), skinShade);
  neckShadow.position.set(0, 0.045, 0.018);
  J.neck.add(neckShadow);

  const head = add(J.head, ball(0.104, 0.112, 0.102, 28, 22), skin);
  head.position.set(0, 0.115, 0);
  // Jaw block squares off the chin so the head is not a plain sphere.
  add(J.head, ball(0.076, 0.058, 0.082, 18, 14), skin).position.set(0, 0.058, 0.012);
  for (const side of [-1, 1]) {
    const ear = add(J.head, ball(0.011, 0.026, 0.018, 12, 10), skin, { outline: false });
    ear.position.set(side * 0.101, 0.112, -0.006);
    ear.rotation.y = side * 0.35;
    const concha = new THREE.Mesh(ball(0.005, 0.014, 0.008, 8, 6), skinShade);
    concha.position.set(side * 0.106, 0.112, -0.002);
    concha.rotation.y = side * 0.35;
    J.head.add(concha);
  }

  // Hair: cap, back mass, sculpted pompadour plus swept-back spikes.
  add(J.head, ball(0.115, 0.113, 0.112, 28, 22), hair, { outline: 0.0046 }).position.set(0, 0.125, -0.028);
  add(J.head, ball(0.09, 0.078, 0.06, 18, 14), hair, { outline: false }).position.set(0, 0.1, -0.075);

  const pompadour = add(
    J.head,
    ball(boss ? 0.098 : 0.088, boss ? 0.068 : 0.06, boss ? 0.094 : 0.086, 22, 16),
    hair,
  );
  pompadour.position.set(0, boss ? 0.25 : 0.242, 0.026);
  pompadour.rotation.x = -0.38;
  // Swept-back spikes: the signature pompadour silhouette.
  const spikes: ReadonlyArray<readonly [x: number, y: number, z: number, len: number, r: number, pitch: number, yaw: number]> = [
    [0.0, 0.245, 0.062, 0.16, 0.045, -1.05, 0],
    [0.05, 0.238, 0.05, 0.13, 0.035, -1.0, 0.35],
    [-0.05, 0.238, 0.05, 0.13, 0.035, -1.0, -0.35],
    [0.082, 0.212, 0.02, 0.11, 0.03, -0.8, 0.7],
    [-0.082, 0.212, 0.02, 0.11, 0.03, -0.8, -0.7],
    [0.03, 0.252, -0.02, 0.12, 0.034, -0.55, 0.2],
    [-0.03, 0.252, -0.02, 0.12, 0.034, -0.55, -0.2],
    [0.0, 0.245, -0.05, 0.11, 0.03, -0.3, 0],
    [0.06, 0.225, -0.06, 0.1, 0.028, -0.15, 0.5],
    [-0.06, 0.225, -0.06, 0.1, 0.028, -0.15, -0.5],
  ];
  for (const [x, y, z, len, r, pitch, yaw] of spikes) {
    const spike = add(J.head, strand(len, r, 7), hair, { outline: FINE_OUTLINE });
    spike.position.set(x, y, z);
    spike.rotation.set(pitch, yaw, 0);
  }
  for (const side of [-1, 1]) {
    const lobe = add(J.head, ball(0.042, 0.034, 0.05, 16, 12), hair, { outline: FINE_OUTLINE });
    lobe.position.set(side * 0.062, 0.215, 0.034);
    lobe.rotation.set(-0.3, side * 0.35, side * 0.2);
  }
  const frontWave = add(J.head, ball(boss ? 0.078 : 0.07, 0.032, 0.042, 18, 12), hair, { outline: FINE_OUTLINE });
  frontWave.position.set(0, 0.204, 0.092);
  frontWave.rotation.x = 0.42;
  for (let i = -1; i <= 1; i++) {
    const fringe = add(J.head, strand(0.06, 0.02, 6), hair, { outline: false });
    fringe.position.set(i * 0.042, 0.196, 0.088 - Math.abs(i) * 0.008);
    fringe.rotation.set(2.4, 0, i * 0.4);
  }
  // Hair sheen.
  const sheen = add(J.head, ball(0.05, 0.012, 0.02, 12, 8), hairLight, { outline: false });
  sheen.position.set(0.02, 0.29, 0.04);
  sheen.rotation.x = -0.5;
  for (const side of [-1, 1]) {
    const sideburn = add(J.head, ball(0.012, 0.04, 0.022, 10, 8), hair, { outline: false });
    sideburn.position.set(side * 0.096, 0.108, 0.024);
    sideburn.rotation.z = side * 0.08;
  }

  // Face.
  for (const side of [-1, 1]) {
    if (boss) {
      // Sunglasses.
      const lens = new THREE.Mesh(ball(0.032, 0.019, 0.01, 16, 12), dark);
      lens.position.set(side * 0.037, 0.122, 0.0935);
      lens.rotation.y = side * 0.36;
      J.head.add(lens);
      const shine = new THREE.Mesh(ball(0.009, 0.005, 0.003, 8, 6), glintMat);
      shine.position.set(side * 0.045, 0.128, 0.101);
      J.head.add(shine);
    } else {
      const sclera = new THREE.Mesh(ball(0.0215, 0.0145, 0.006, 14, 10), white);
      sclera.position.set(side * 0.036, 0.117, 0.0895);
      sclera.rotation.y = side * 0.38;
      J.head.add(sclera);
      const iris = new THREE.Mesh(ball(0.0105, 0.0118, 0.0045, 12, 8), dark);
      iris.position.set(side * 0.033, 0.116, 0.0955);
      iris.rotation.y = side * 0.38;
      J.head.add(iris);
      const glint = new THREE.Mesh(ball(0.0033, 0.0033, 0.0022, 8, 6), glintMat);
      glint.position.set(side * 0.029, 0.121, 0.0995);
      J.head.add(glint);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.007, 0.008), hair);
      lid.position.set(side * 0.036, 0.131, 0.0902);
      lid.rotation.set(0, side * 0.36, side * 0.12);
      J.head.add(lid);
      // Lower lid line.
      const lowerLid = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.004, 0.006), skinShade);
      lowerLid.position.set(side * 0.035, 0.104, 0.0905);
      lowerLid.rotation.set(0, side * 0.36, side * -0.08);
      J.head.add(lowerLid);
    }

    const brow = add(J.head, new THREE.BoxGeometry(boss ? 0.058 : 0.054, boss ? 0.015 : 0.013, 0.011), hair, { outline: false });
    brow.castShadow = false;
    brow.position.set(side * 0.037, boss ? 0.158 : 0.15, 0.086);
    brow.rotation.set(0, side * 0.36, side * 0.4);
  }

  if (boss) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.008), dark);
    bridge.position.set(0, 0.126, 0.096);
    J.head.add(bridge);
  } else {
    // Crossed plaster on the cheek.
    for (const angle of [0.6, -0.6]) {
      const plaster = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.004), toon(0xf3ead6));
      plaster.position.set(-0.062, 0.09, 0.079);
      plaster.rotation.set(0, -0.5, angle);
      J.head.add(plaster);
    }
  }

  const nose = add(J.head, ball(0.0085, 0.0105, 0.0115, 10, 8), skinShade, { outline: false });
  nose.castShadow = false;
  nose.position.set(0, 0.088, 0.0995);

  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0038, 6, 14, Math.PI * 0.55), mouthMat);
  mouth.position.set(0, 0.058, 0.09);
  mouth.rotation.set(0.1, 0, boss ? -0.4 : 0.35);
  J.head.add(mouth);
  const lipShadow = new THREE.Mesh(ball(0.016, 0.003, 0.004, 10, 6), skinShade);
  lipShadow.position.set(0, 0.046, 0.088);
  J.head.add(lipShadow);

  // ---------------------------------------------------------------- arms (long sleeves)
  for (const { arm, forearm, hand } of [
    { arm: J.armR, forearm: J.forearmR, hand: J.handR },
    { arm: J.armL, forearm: J.forearmL, hand: J.handL },
  ]) {
    // Deltoid bulge flowing into a tapered sleeve; the rounded elbow end
    // encloses the forearm's tucked-in top so no joint sphere shows.
    add(
      arm,
      lathe(
        [
          [0.0, 0.072],
          [0.038, 0.062],
          [0.058, 0.042],
          [0.069, 0.015],
          [0.071, -0.02],
          [0.066, -0.075],
          [0.059, -0.145],
          [0.054, -0.2],
          [0.052, -0.236],
          [0.048, -0.251],
          [0.032, -0.258],
          [0.0, -0.26],
        ],
        22,
      ),
      jacket,
    );
    // Shoulder seam.
    const shoulderSeam = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.004, 5, 18), jacketShade);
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
        18,
      ),
      jacket,
    );
    // Sleeve cuff.
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.05, 0.022, 18, 1, true), jacketShade);
    cuff.position.set(0, -0.208, 0);
    forearm.add(cuff);

    const fist = add(hand, ball(0.042, 0.05, 0.046, 18, 14), skin);
    fist.position.set(0, -0.036, 0.004);
    // Fingers wrapped into the fist.
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(ball(0.036, 0.009, 0.011, 10, 6), skinShade);
      finger.position.set(0, -0.052 + i * 0.013, 0.041);
      hand.add(finger);
    }
    const thumb = add(hand, ball(0.013, 0.026, 0.016, 10, 8), skin, { outline: false });
    thumb.position.set(-0.03, -0.036, 0.026);
    thumb.rotation.set(0.4, 0.3, 0.4);
    const knuckle = add(hand, ball(0.038, 0.012, 0.038, 12, 8), skinShade, { outline: false });
    knuckle.position.set(0, -0.005, 0.004);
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
          [0.059, -0.405],
          [0.04, -0.411],
          [0.0, -0.413],
        ],
        20,
      ),
      pants,
    );
    add(
      shin,
      lathe(
        [
          [0.0, 0.028],
          [0.034, 0.022],
          [0.06, 0.006],
          [0.066, -0.03],
          [0.069, -0.1],
          [0.065, -0.17],
          [0.061, -0.24],
          [0.06, -0.3],
          [0.062, -0.345],
          [0.058, -0.365],
          [0.044, -0.375],
          [0.0, -0.378],
        ],
        18,
      ),
      pants,
    );
    // Trouser hem cuff.
    const trouserCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.061, 0.063, 0.024, 18, 1, true), toon(palette.pants));
    trouserCuff.position.set(0, -0.352, 0);
    shin.add(trouserCuff);

    // Shoe: rounded body, sole slab, toe cap, lace patch and a shine.
    const shoeBody = new THREE.CapsuleGeometry(0.045, 0.1, 4, 14);
    shoeBody.rotateX(Math.PI / 2);
    shoeBody.translate(0, -0.028, 0.07);
    add(foot, shoeBody, shoe, { outline: FINE_OUTLINE });
    const sole = new THREE.CapsuleGeometry(0.043, 0.12, 3, 12);
    sole.rotateX(Math.PI / 2);
    sole.scale(1.06, 0.3, 1.0);
    sole.translate(0, -0.058, 0.075);
    add(foot, sole, soleMat, { outline: false });
    const toe = new THREE.CapsuleGeometry(0.04, 0.02, 3, 12);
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
