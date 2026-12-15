import * as THREE from 'three';
import { makeOutlineGeometry, PALETTE, type PlayerMaterials } from './materials';
import type { Rig } from './rig';

const OUTLINE = 0.0042;
const FINE_OUTLINE = 0.0032;

interface AddOptions {
  /** Outline thickness in metres, or false to skip the outline. */
  outline?: number | false;
}

/** Capsule of the given total length whose pivot sits at the top end, pointing down -Y. */
function limb(radius: number, length: number, radial = 12): THREE.CapsuleGeometry {
  const g = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 5, radial);
  g.translate(0, -length / 2, 0);
  return g;
}

/** Cone hanging down from its pivot (base at the pivot, tip at -length). */
function hangingCone(radius: number, length: number, radial = 8): THREE.ConeGeometry {
  const g = new THREE.ConeGeometry(radius, length, radial);
  g.rotateX(Math.PI);
  g.translate(0, -length / 2, 0);
  return g;
}

/** Ellipsoid with the given half-extents. */
function ball(rx: number, ry: number, rz: number, widthSegments = 16, heightSegments = 12): THREE.SphereGeometry {
  const g = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  g.scale(rx, ry, rz);
  return g;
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
  const navy = toon(PALETTE.navy);
  const navyDark = toon(PALETTE.navyDark);
  const skirtMat = toon(PALETTE.skirt, { side: THREE.DoubleSide });
  const cloth = toon(PALETTE.cloth, { side: THREE.DoubleSide });
  const clothFront = toon(PALETTE.cloth);
  const scarf = toon(PALETTE.scarf);
  const scarfTwoSided = toon(PALETTE.scarf, { side: THREE.DoubleSide });

  // ---------------------------------------------------------------- hips & skirt
  add(J.hips, ball(0.118, 0.1, 0.094), navyDark, { outline: FINE_OUTLINE }).position.set(0, -0.02, 0);

  const skirtGeometry = new THREE.CylinderGeometry(0.108, 0.215, 0.28, 18, 1, true);
  skirtGeometry.translate(0, -0.065, 0);
  add(J.hips, skirtGeometry, skirtMat);

  const waistGeometry = new THREE.CylinderGeometry(0.111, 0.114, 0.052, 18);
  waistGeometry.translate(0, 0.052, 0);
  add(J.hips, waistGeometry, navyDark, { outline: FINE_OUTLINE });

  // ---------------------------------------------------------------- torso
  const blouseGeometry = new THREE.CylinderGeometry(0.118, 0.092, 0.3, 18);
  blouseGeometry.translate(0, 0.015, 0);
  add(J.chest, blouseGeometry, navy);
  add(J.chest, ball(0.118, 0.054, 0.09), navy).position.set(0, 0.152, 0);

  // White gi worn open at the front (gap centred on +Z, the character's front).
  const giOpening = 1.2;
  const giGeometry = new THREE.CylinderGeometry(0.142, 0.158, 0.315, 22, 1, true, giOpening / 2, Math.PI * 2 - giOpening);
  giGeometry.translate(0, -0.02, 0);
  add(J.chest, giGeometry, cloth);
  add(J.chest, ball(0.136, 0.03, 0.103), cloth).position.set(0, 0.133, -0.012);

  // Gi lapels along the opening edges.
  for (const side of [-1, 1]) {
    const lapel = add(J.chest, new THREE.BoxGeometry(0.034, 0.315, 0.024), clothFront, { outline: FINE_OUTLINE });
    lapel.position.set(side * 0.085, -0.02, 0.125);
    lapel.rotation.set(-0.031, side * 0.24, side * 0.022);
  }

  // Sailor scarf: knot at the bottom of the V and two short tails.
  const knot = add(J.chest, ball(0.033, 0.029, 0.023), scarf, { outline: FINE_OUTLINE });
  knot.position.set(0, 0.082, 0.134);
  for (const side of [-1, 1]) {
    const tail = add(J.chest, new THREE.BoxGeometry(0.046, 0.135, 0.018), scarfTwoSided, { outline: FINE_OUTLINE });
    tail.position.set(side * 0.034, 0.003, 0.135);
    tail.rotation.set(-0.05, side * 0.25, side * 0.26);
  }

  // ---------------------------------------------------------------- neck & head
  const neckGeometry = new THREE.CylinderGeometry(0.033, 0.038, 0.1, 12);
  neckGeometry.translate(0, 0.035, 0);
  add(J.neck, neckGeometry, skin, { outline: FINE_OUTLINE });

  add(J.head, ball(0.1008, 0.108, 0.0998, 24, 18), skin).position.set(0, 0.115, 0);

  // Ears.
  for (const side of [-1, 1]) {
    const ear = add(J.head, ball(0.013, 0.027, 0.02, 10, 8), skin, { outline: false });
    ear.position.set(side * 0.098, 0.112, -0.004);
    ear.rotation.y = side * 0.25;
  }

  // Hair cap: sits back and up so the face stays clear.
  add(J.head, ball(0.119, 0.116, 0.114, 24, 18), hair, { outline: 0.0046 }).position.set(0, 0.125, -0.033);

  // Bangs and side locks. Each strand pivots at the scalp and hangs down.
  const strands: Array<{ x: number; y: number; z: number; len: number; r: number; rx: number; rz: number }> = [
    { x: 0, y: 0.206, z: 0.055, len: 0.09, r: 0.028, rx: -0.48, rz: 0.02 },
    { x: 0.033, y: 0.205, z: 0.05, len: 0.088, r: 0.027, rx: -0.48, rz: 0.14 },
    { x: -0.033, y: 0.205, z: 0.05, len: 0.088, r: 0.027, rx: -0.48, rz: -0.14 },
    { x: 0.061, y: 0.194, z: 0.044, len: 0.094, r: 0.027, rx: -0.32, rz: 0.3 },
    { x: -0.061, y: 0.194, z: 0.044, len: 0.094, r: 0.027, rx: -0.32, rz: -0.3 },
    { x: 0.087, y: 0.17, z: 0.02, len: 0.17, r: 0.022, rx: 0.04, rz: 0.1 },
    { x: -0.087, y: 0.17, z: 0.02, len: 0.17, r: 0.022, rx: 0.04, rz: -0.1 },
  ];
  // Hairline filler behind the bangs so no forehead skin shows between cap and fringe.
  const hairline = add(J.head, ball(0.092, 0.03, 0.042, 16, 10), hair, { outline: false });
  hairline.position.set(0, 0.194, 0.042);
  for (const s of strands) {
    const strand = add(J.head, hangingCone(s.r, s.len), hair, { outline: 0.0034 });
    strand.position.set(s.x, s.y, s.z);
    strand.rotation.set(s.rx, 0, s.rz);
  }

  // Ponytail: scrunchie + three chained segments (attached to the pony joints).
  const scrunchieGeometry = new THREE.TorusGeometry(0.042, 0.014, 8, 18);
  scrunchieGeometry.rotateX(Math.PI / 2);
  const scrunchie = add(rig.pony[0], scrunchieGeometry, scarfTwoSided, { outline: FINE_OUTLINE });
  scrunchie.position.set(0, -0.028, 0);

  add(rig.pony[0], limb(0.047, 0.14), hair);
  add(rig.pony[1], limb(0.039, 0.15), hair);
  add(rig.pony[2], limb(0.03, 0.135), hair);
  const tip = add(rig.pony[2], hangingCone(0.03, 0.095, 10), hair);
  tip.position.set(0, -0.128, 0);

  // Face: large toon eyes with a highlight, brows, small nose, mouth and blush.
  const eyeMat = flat(PALETTE.eye);
  const glintMat = flat(PALETTE.glint);
  const browMat = flat(PALETTE.hair);
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.037, 0.118, 0.0895);
    eye.rotation.y = side * 0.38;
    J.head.add(eye);

    const iris = new THREE.Mesh(ball(0.0225, 0.033, 0.011, 16, 12), eyeMat);
    iris.castShadow = false;
    eye.add(iris);

    const glintBig = new THREE.Mesh(ball(0.0068, 0.0068, 0.004, 10, 8), glintMat);
    glintBig.position.set(-side * 0.007, 0.011, 0.0095);
    eye.add(glintBig);
    const glintSmall = new THREE.Mesh(ball(0.0032, 0.0032, 0.003, 8, 6), glintMat);
    glintSmall.position.set(side * 0.007, -0.012, 0.0098);
    eye.add(glintSmall);

    const brow = add(J.head, new THREE.BoxGeometry(0.046, 0.007, 0.0075), browMat, { outline: false });
    brow.castShadow = false;
    brow.position.set(side * 0.038, 0.16, 0.085);
    brow.rotation.set(0, side * 0.36, side * 0.2);
  }

  const nose = add(J.head, ball(0.009, 0.01, 0.012, 10, 8), skin, { outline: false });
  nose.castShadow = false;
  nose.position.set(0, 0.09, 0.098);

  const mouth = new THREE.Mesh(ball(0.017, 0.0042, 0.005, 12, 8), flat(PALETTE.mouth));
  mouth.position.set(0, 0.058, 0.0885);
  mouth.rotation.x = 0.15;
  J.head.add(mouth);

  const blushMat = flat(PALETTE.blush, { transparent: true, opacity: 0.42, depthWrite: false });
  for (const side of [-1, 1]) {
    const blush = new THREE.Mesh(ball(0.021, 0.01, 0.003, 12, 8), blushMat);
    blush.position.set(side * 0.06, 0.086, 0.0765);
    blush.rotation.y = side * 0.6;
    J.head.add(blush);
  }

  // ---------------------------------------------------------------- arms
  const armJoints = [
    { arm: J.armR, forearm: J.forearmR, hand: J.handR },
    { arm: J.armL, forearm: J.forearmL, hand: J.handL },
  ];
  for (const { arm, forearm, hand } of armJoints) {
    // White gi sleeve: soft shoulder cap + open elbow-length sleeve.
    add(arm, ball(0.056, 0.052, 0.058), clothFront).position.set(0, -0.014, 0);
    const sleeveGeometry = new THREE.CylinderGeometry(0.058, 0.077, 0.195, 14, 1, true);
    sleeveGeometry.translate(0, -0.1, 0);
    add(arm, sleeveGeometry, cloth);

    add(arm, limb(0.036, 0.255), skin);
    add(forearm, ball(0.036, 0.036, 0.036, 12, 8), skin);
    add(forearm, limb(0.031, 0.235), skin);
    const fist = add(hand, ball(0.039, 0.043, 0.043), skin);
    fist.position.set(0, -0.03, 0.004);
  }

  // ---------------------------------------------------------------- legs
  const footGeometry = new THREE.CapsuleGeometry(0.041, 0.092, 4, 10);
  footGeometry.rotateX(Math.PI / 2);
  footGeometry.translate(0, -0.03, 0.068);

  const legJoints = [
    { leg: J.legR, shin: J.shinR, foot: J.footR },
    { leg: J.legL, shin: J.shinL, foot: J.footL },
  ];
  for (const { leg, shin, foot } of legJoints) {
    add(leg, limb(0.064, 0.41), skin);
    add(shin, ball(0.051, 0.054, 0.051, 14, 10), skin);
    add(shin, limb(0.047, 0.39), skin);
    add(foot, footGeometry.clone(), skin);
  }
}
