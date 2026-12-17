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
  jacket: number;
  jacketShade: number;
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
    jacket: 0x282e48,
    jacketShade: 0x1e2338,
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
    jacket: 0x2c2239,
    jacketShade: 0x211a2c,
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
  const jacketDouble = toon(palette.jacket, { side: THREE.DoubleSide });
  const collarMat = toon(palette.collar, { side: THREE.DoubleSide });
  const pants = toon(palette.pants);
  const shoe = toon(palette.shoe);
  const soleMat = toon(palette.sole);
  const skin = toon(palette.skin);
  const skinShade = toon(palette.skinShade);
  const hair = toon(palette.hair);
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
      18,
    ),
    pants,
    { outline: FINE_OUTLINE },
  );

  if (boss) {
    const coatSkirt = new THREE.CylinderGeometry(0.132, 0.22, 0.44, 18, 1, true);
    coatSkirt.translate(0, -0.18, 0);
    add(J.hips, coatSkirt, jacketDouble);
    const coatHem = new THREE.CylinderGeometry(0.222, 0.224, 0.03, 18, 1, true);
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
      22,
    ),
    jacket,
  );

  // Front placket and button row.
  const placket = add(J.chest, new THREE.BoxGeometry(0.03, 0.36, 0.014), jacketShade, { outline: false });
  placket.position.set(0, -0.015, 0.157);
  placket.castShadow = false;
  const buttonGeometry = ball(0.0135, 0.0135, 0.0075, 10, 8);
  for (let i = 0; i < 5; i++) {
    const y = 0.118 - i * 0.062;
    const z = 0.166 - i * 0.0015;
    const button = new THREE.Mesh(buttonGeometry, i === 0 ? gold : toon(palette.button));
    button.position.set(0, y, z);
    button.castShadow = false;
    J.chest.add(button);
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
        [0.05, 0.242],
        [0.066, 0.236],
        [0.068, 0.204],
        [0.062, 0.18],
      ],
      18,
    ),
    collarMat,
    { outline: FINE_OUTLINE },
  );
  add(
    J.chest,
    lathe(
      [
        [0.0, 0.283],
        [0.03, 0.28],
        [0.049, 0.272],
        [0.052, 0.262],
        [0.044, 0.252],
        [0.0, 0.25],
      ],
      18,
    ),
    white,
    { outline: false },
  );
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.01), gold);
  hook.position.set(-0.03, 0.232, 0.056);
  hook.rotation.z = 0.3;
  J.chest.add(hook);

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
      14,
    ),
    skin,
    { outline: FINE_OUTLINE },
  );

  const head = add(J.head, ball(0.104, 0.112, 0.102, 24, 18), skin);
  head.position.set(0, 0.115, 0);
  // Jaw block squares off the chin so the head is not a plain sphere.
  add(J.head, ball(0.076, 0.058, 0.082, 16, 12), skin).position.set(0, 0.058, 0.012);
  for (const side of [-1, 1]) {
    const ear = add(J.head, ball(0.011, 0.026, 0.018, 10, 8), skin, { outline: false });
    ear.position.set(side * 0.101, 0.112, -0.006);
    ear.rotation.y = side * 0.35;
  }

  // Hair: cap, back mass, sculpted pompadour, fringe row and sideburns.
  add(J.head, ball(0.115, 0.113, 0.112, 24, 18), hair, { outline: 0.0046 }).position.set(0, 0.125, -0.028);
  add(J.head, ball(0.09, 0.078, 0.06, 16, 12), hair, { outline: false }).position.set(0, 0.1, -0.075);

  const pompadour = add(
    J.head,
    ball(boss ? 0.098 : 0.088, boss ? 0.068 : 0.06, boss ? 0.094 : 0.086, 20, 14),
    hair,
  );
  pompadour.position.set(0, boss ? 0.25 : 0.242, 0.026);
  pompadour.rotation.x = -0.38;
  for (const side of [-1, 1]) {
    const lobe = add(J.head, ball(0.042, 0.034, 0.05, 14, 10), hair, { outline: FINE_OUTLINE });
    lobe.position.set(side * 0.062, 0.215, 0.034);
    lobe.rotation.set(-0.3, side * 0.35, side * 0.2);
  }
  const frontWave = add(J.head, ball(boss ? 0.078 : 0.07, 0.032, 0.042, 16, 10), hair, { outline: FINE_OUTLINE });
  frontWave.position.set(0, 0.204, 0.092);
  frontWave.rotation.x = 0.42;
  for (let i = -1; i <= 1; i++) {
    const fringe = add(J.head, ball(0.026, 0.02, 0.02, 12, 8), hair, { outline: false });
    fringe.position.set(i * 0.042, 0.18, 0.088 - Math.abs(i) * 0.008);
    fringe.rotation.set(0.25, i * 0.2, i * 0.3);
  }
  for (const side of [-1, 1]) {
    const sideburn = add(J.head, ball(0.012, 0.04, 0.022, 10, 8), hair, { outline: false });
    sideburn.position.set(side * 0.096, 0.108, 0.024);
    sideburn.rotation.z = side * 0.08;
  }

  // Face.
  for (const side of [-1, 1]) {
    if (boss) {
      // Sunglasses.
      const lens = new THREE.Mesh(ball(0.032, 0.019, 0.01, 14, 10), dark);
      lens.position.set(side * 0.037, 0.122, 0.0935);
      lens.rotation.y = side * 0.36;
      J.head.add(lens);
    } else {
      const sclera = new THREE.Mesh(ball(0.0215, 0.0145, 0.006), white);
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
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.006, 0.008), hair);
      lid.position.set(side * 0.036, 0.13, 0.0905);
      lid.rotation.set(0, side * 0.36, side * 0.12);
      J.head.add(lid);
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
  }

  const nose = add(J.head, ball(0.0085, 0.0105, 0.0115, 10, 8), skinShade, { outline: false });
  nose.castShadow = false;
  nose.position.set(0, 0.088, 0.0995);

  const mouth = new THREE.Mesh(ball(0.024, 0.0048, 0.005), mouthMat);
  mouth.position.set(0, 0.055, 0.0895);
  mouth.rotation.set(0.15, 0, boss ? -0.1 : 0.06);
  J.head.add(mouth);
  // Scowl crease under the mouth.
  const chinLine = new THREE.Mesh(ball(0.014, 0.003, 0.004, 10, 6), skinShade);
  chinLine.position.set(0, 0.036, 0.086);
  J.head.add(chinLine);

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
        18,
      ),
      jacket,
    );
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
        16,
      ),
      jacket,
    );
    const fist = add(hand, ball(0.042, 0.05, 0.046, 16, 12), skin);
    fist.position.set(0, -0.036, 0.004);
    const thumb = add(hand, ball(0.013, 0.024, 0.015, 10, 8), skin, { outline: false });
    thumb.position.set(0, -0.03, 0.04);
    thumb.rotation.x = 0.5;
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
        18,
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
        16,
      ),
      pants,
    );

    // Shoe: rounded body, sole slab, toe cap and a lace patch.
    const shoeBody = new THREE.CapsuleGeometry(0.045, 0.1, 4, 12);
    shoeBody.rotateX(Math.PI / 2);
    shoeBody.translate(0, -0.028, 0.07);
    add(foot, shoeBody, shoe, { outline: FINE_OUTLINE });
    const sole = new THREE.CapsuleGeometry(0.043, 0.12, 3, 10);
    sole.rotateX(Math.PI / 2);
    sole.scale(1.06, 0.3, 1.0);
    sole.translate(0, -0.064, 0.075);
    add(foot, sole, soleMat, { outline: false });
    const toe = new THREE.CapsuleGeometry(0.04, 0.02, 3, 10);
    toe.rotateX(Math.PI / 2);
    toe.scale(1.05, 0.9, 1.0);
    toe.translate(0, -0.036, 0.152);
    add(foot, toe, shoe, { outline: false });
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.007, 0.03), soleMat);
    lace.position.set(0, -0.008, 0.088);
    lace.rotation.x = 0.35;
    foot.add(lace);
  }
}
