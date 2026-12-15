import * as THREE from 'three';
import { makeOutlineGeometry, type PlayerMaterials } from '../character/materials';
import type { Rig } from '../character/rig';

export type EnemyVariant = 'grunt' | 'boss';

const OUTLINE = 0.0042;
const FINE_OUTLINE = 0.0032;

interface EnemyPalette {
  skin: number;
  hair: number;
  jacket: number;
  collar: number;
  pants: number;
  shoe: number;
  button: number;
}

const PALETTES: Record<EnemyVariant, EnemyPalette> = {
  grunt: {
    skin: 0xefc39d,
    hair: 0x1f1c27,
    jacket: 0x282e48,
    collar: 0x353d5c,
    pants: 0x20263a,
    shoe: 0x18161f,
    button: 0xd8a544,
  },
  boss: {
    skin: 0xeec09a,
    hair: 0xf0c052,
    jacket: 0x2c2239,
    collar: 0x3b3152,
    pants: 0x211c2f,
    shoe: 0x181520,
    button: 0xf2c14e,
  },
};

function limb(radius: number, length: number, radial = 12): THREE.CapsuleGeometry {
  const g = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 5, radial);
  g.translate(0, -length / 2, 0);
  return g;
}

function ball(rx: number, ry: number, rz: number, widthSegments = 16, heightSegments = 12): THREE.SphereGeometry {
  const g = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  g.scale(rx, ry, rz);
  return g;
}

/**
 * Builds a delinquent in a black gakuran on the shared character rig:
 * stand collar with white rim, gold buttons, pompadour, trousers and black shoes.
 * "boss" gets a long coat (long ran), blond pompadour and sunglasses.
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
  const jacketDouble = toon(palette.jacket, { side: THREE.DoubleSide });
  const collarMat = toon(palette.collar, { side: THREE.DoubleSide });
  const pants = toon(palette.pants);
  const shoe = toon(palette.shoe);
  const skin = toon(palette.skin);
  const hair = toon(palette.hair);
  const gold = toon(palette.button);
  const white = toon(0xf1ece0);
  const dark = flat(0x15131b);

  // ---------------------------------------------------------------- hips / trousers / long coat
  add(J.hips, ball(0.126, 0.102, 0.098), pants, { outline: FINE_OUTLINE }).position.set(0, -0.02, 0);

  if (boss) {
    const coatSkirt = new THREE.CylinderGeometry(0.132, 0.22, 0.44, 18, 1, true);
    coatSkirt.translate(0, -0.18, 0);
    add(J.hips, coatSkirt, jacketDouble);
    const coatHem = new THREE.CylinderGeometry(0.222, 0.224, 0.03, 18, 1, true);
    coatHem.translate(0, -0.395, 0);
    add(J.hips, coatHem, toon(0xe8dcc0, { side: THREE.DoubleSide }), { outline: FINE_OUTLINE });
  }

  // ---------------------------------------------------------------- gakuran jacket torso
  const torsoGeometry = new THREE.CylinderGeometry(0.165, 0.15, 0.37, 18);
  torsoGeometry.translate(0, -0.025, 0); // spans y -0.21 .. +0.16 in chest space
  add(J.chest, torsoGeometry, jacket);
  add(J.chest, ball(0.165, 0.06, 0.106), jacket).position.set(0, 0.152, 0);

  // Stand collar (gakuran no eri) with white inner rim.
  const collarGeometry = new THREE.CylinderGeometry(0.058, 0.066, 0.072, 16, 1, true);
  collarGeometry.translate(0, 0.03, 0);
  add(J.chest, collarGeometry, collarMat, { outline: FINE_OUTLINE }).position.set(0, 0.212, 0);
  const collarRimGeometry = new THREE.CylinderGeometry(0.049, 0.053, 0.024, 16, 1, true);
  collarRimGeometry.translate(0, 0.014, 0);
  add(J.chest, collarRimGeometry, white, { outline: false }).position.set(0, 0.273, 0);

  // Gold buttons down the front.
  const buttonGeometry = ball(0.014, 0.014, 0.008, 10, 8);
  for (let i = 0; i < 5; i++) {
    const y = 0.1 - i * 0.064;
    const radius = 0.165 + (0.15 - 0.165) * ((0.16 - y) / 0.37);
    const button = new THREE.Mesh(buttonGeometry, i === 0 ? gold : toon(palette.button));
    button.position.set(0, y, radius + 0.002);
    button.castShadow = false;
    J.chest.add(button);
  }

  // ---------------------------------------------------------------- neck & head
  const neckGeometry = new THREE.CylinderGeometry(0.036, 0.041, 0.1, 12);
  neckGeometry.translate(0, 0.035, 0);
  add(J.neck, neckGeometry, skin, { outline: FINE_OUTLINE });

  add(J.head, ball(0.104, 0.112, 0.102, 24, 18), skin).position.set(0, 0.115, 0);
  for (const side of [-1, 1]) {
    const ear = add(J.head, ball(0.014, 0.028, 0.021, 10, 8), skin, { outline: false });
    ear.position.set(side * 0.101, 0.112, -0.004);
    ear.rotation.y = side * 0.25;
  }

  // Hair: cap, pompadour wave and sideburns.
  add(J.head, ball(0.115, 0.113, 0.112, 24, 18), hair, { outline: 0.0046 }).position.set(0, 0.125, -0.028);
  add(J.head, ball(0.05, 0.05, 0.04, 14, 10), hair, { outline: FINE_OUTLINE }).position.set(0, 0.075, -0.075);

  const pompadour = add(
    J.head,
    ball(boss ? 0.098 : 0.088, boss ? 0.068 : 0.06, boss ? 0.094 : 0.086, 20, 14),
    hair,
  );
  pompadour.position.set(0, boss ? 0.25 : 0.242, 0.026);
  pompadour.rotation.x = -0.38;

  const frontWave = add(J.head, ball(boss ? 0.078 : 0.07, 0.032, 0.042, 16, 10), hair, { outline: FINE_OUTLINE });
  frontWave.position.set(0, 0.204, 0.092);
  frontWave.rotation.x = 0.42;

  for (const side of [-1, 1]) {
    const sideburn = add(J.head, ball(0.012, 0.04, 0.022, 10, 8), hair, { outline: false });
    sideburn.position.set(side * 0.096, 0.108, 0.024);
    sideburn.rotation.z = side * 0.08;
  }

  // Face.
  for (const side of [-1, 1]) {
    if (boss) {
      // Sunglasses.
      const lens = new THREE.Mesh(ball(0.03, 0.017, 0.01, 14, 10), dark);
      lens.position.set(side * 0.036, 0.122, 0.0925);
      lens.rotation.y = side * 0.36;
      J.head.add(lens);
    } else {
      const eye = new THREE.Mesh(ball(0.019, 0.012, 0.008, 12, 8), dark);
      eye.position.set(side * 0.036, 0.118, 0.091);
      eye.rotation.y = side * 0.38;
      J.head.add(eye);
      const glint = new THREE.Mesh(ball(0.0035, 0.0035, 0.0025, 8, 6), flat(0xffffff));
      glint.position.set(side * 0.029, 0.122, 0.0995);
      J.head.add(glint);
    }

    const brow = add(J.head, new THREE.BoxGeometry(boss ? 0.056 : 0.052, boss ? 0.014 : 0.012, 0.01), hair, { outline: false });
    brow.castShadow = false;
    brow.position.set(side * 0.037, boss ? 0.156 : 0.147, 0.088);
    brow.rotation.set(0, side * 0.36, side * 0.34);
  }

  if (boss) {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.008), dark);
    bridge.position.set(0, 0.126, 0.096);
    J.head.add(bridge);
  }

  const nose = add(J.head, ball(0.0095, 0.011, 0.012, 10, 8), skin, { outline: false });
  nose.castShadow = false;
  nose.position.set(0, 0.09, 0.1);

  const mouth = new THREE.Mesh(ball(0.022, 0.0052, 0.006, 12, 8), flat(0x7d3f3f));
  mouth.position.set(0, 0.058, 0.09);
  mouth.rotation.set(0.15, 0, boss ? -0.08 : 0.05);
  J.head.add(mouth);

  // ---------------------------------------------------------------- arms (long sleeves)
  for (const { arm, forearm, hand } of [
    { arm: J.armR, forearm: J.forearmR, hand: J.handR },
    { arm: J.armL, forearm: J.forearmL, hand: J.handL },
  ]) {
    add(arm, ball(0.07, 0.064, 0.07), jacket).position.set(0, -0.008, 0);
    add(arm, limb(0.056, 0.255), jacket);
    add(forearm, ball(0.054, 0.054, 0.054, 12, 8), jacket);
    add(forearm, limb(0.048, 0.235), jacket);
    const fist = add(hand, ball(0.043, 0.047, 0.047), skin);
    fist.position.set(0, -0.03, 0.004);
  }

  // ---------------------------------------------------------------- legs (trousers + shoes)
  const shoeGeometry = new THREE.CapsuleGeometry(0.046, 0.098, 4, 10);
  shoeGeometry.rotateX(Math.PI / 2);
  shoeGeometry.translate(0, -0.024, 0.07);
  for (const { leg, shin, foot } of [
    { leg: J.legR, shin: J.shinR, foot: J.footR },
    { leg: J.legL, shin: J.shinL, foot: J.footL },
  ]) {
    add(leg, limb(0.08, 0.41), pants);
    add(shin, ball(0.066, 0.07, 0.066, 14, 10), pants);
    add(shin, limb(0.064, 0.39), pants);
    add(foot, shoeGeometry.clone(), shoe);
  }
}
