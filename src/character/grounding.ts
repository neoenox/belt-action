import * as THREE from 'three';
import type { Rig } from './rig';

/**
 * Two-bone analytic IK that keeps the feet out of the floor.
 *
 * applyPose() writes pure FK rotations, so authored keys can fold a leg
 * through the ground (e.g. the getup roll). After the pose is applied this
 * pass measures each foot's sole and, only when it dips below the clearance,
 * re-aims the thigh/shin chain so the ankle reaches a lifted target. The knee
 * pole reuses the authored knee position so the bend direction is preserved,
 * and the foot joint keeps its authored world orientation.
 *
 * The correction blends in/out through a per-rig weight (hysteresis band +
 * exponential approach) so engaging or releasing never pops the pose.
 */

type Side = 'R' | 'L';
const SIDES: Side[] = ['R', 'L'];

/** Foot-local probe points approximating the sole envelope (ankle joint space).
 * Matches the synthetic foot capsule used by tests/feet.test.ts: bottom at
 * about -0.072 below the joint, spanning z -0.02 (heel) to ~0.17 (toe cap). */
const SOLE_PROBES: ReadonlyArray<readonly [number, number, number]> = [
  [0, -0.072, -0.02], // heel
  [0, -0.072, 0.06], // arch
  [0, -0.072, 0.13], // ball
  [0, -0.04, 0.17], // toe cap
  [0.045, -0.055, 0.07], // outer edge (rolled-foot underside)
  [-0.045, -0.055, 0.07],
];

/** Sole clearance above the ground plane, metres. */
const CLEARANCE = 0.012;
/** Hysteresis: engage below this, release above CLEARANCE + this. */
const HYSTERESIS = 0.008;
/** Weight approach rates (per second): fast in, gentle out. */
const RATE_IN = 30;
const RATE_OUT = 10;

const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _ankle = new THREE.Vector3();
const _target = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _thighDir = new THREE.Vector3();
const _shinDir = new THREE.Vector3();
const _end = new THREE.Vector3();
const _kneePos = new THREE.Vector3();
const _restDir = new THREE.Vector3(0, -1, 0);
const _curDir = new THREE.Vector3();
const _qSwing = new THREE.Quaternion();

function soleY(ankle: THREE.Object3D, groundY: number): number {
  let min = Infinity;
  for (const p of SOLE_PROBES) {
    _dir.set(p[0], p[1], p[2]).applyMatrix4(ankle.matrixWorld);
    if (_dir.y < min) min = _dir.y;
  }
  return min - groundY;
}

interface SideState {
  /** 0 = authored pose, 1 = full IK correction. */
  w: number;
}

interface IkSolution {
  thigh: THREE.Quaternion;
  shin: THREE.Quaternion;
  foot: THREE.Quaternion;
}

function solveSide(rig: Rig, side: Side, clearance: number): IkSolution | null {
  const hip = rig.joints[`leg${side}`];
  const knee = rig.joints[`shin${side}`];
  const ankle = rig.joints[`foot${side}`];

  // Capture every world transform BEFORE writing any quaternion:
  // getWorldQuaternion()/getWorldPosition() refresh matrixWorld, so reading
  // after a write would return post-IK values instead of the authored pose.
  hip.getWorldPosition(_hip);
  knee.getWorldPosition(_knee);
  ankle.getWorldPosition(_ankle);
  const qThighAuthored = hip.getWorldQuaternion(new THREE.Quaternion());
  const qShinAuthored = knee.getWorldQuaternion(new THREE.Quaternion());
  const qFootAuthored = ankle.getWorldQuaternion(new THREE.Quaternion());
  const qHipParent = hip.parent!.getWorldQuaternion(new THREE.Quaternion());

  // Raise the ankle target by the penetration depth; x/z stay authored.
  // Never push the foot below its authored height (negative lift would fight
  // a nearly-straight leg into the reach clamp and pop the foot upward).
  _target.copy(_ankle);
  _target.y += Math.max(0, CLEARANCE - clearance);

  // World segment lengths: the rig root may be scaled (enemies are 1.06x/1.12x),
  // so local rest offsets would make the cosine law disagree with the world target.
  const l1 = _hip.distanceTo(_knee); // thigh segment (hip -> knee)
  const l2 = _knee.distanceTo(_ankle); // shin segment (knee -> ankle)
  // Tight margins: with zero lift the target IS the authored ankle, so the
  // solve must reproduce the authored pose almost exactly (a wide margin
  // would bend a straight leg and lift the foot off the floor).
  const minD = Math.abs(l1 - l2) + 0.004;
  const maxD = l1 + l2 - 0.004;

  _dir.copy(_target).sub(_hip);
  const dist = THREE.MathUtils.clamp(_dir.length(), minD, maxD);
  if (_dir.lengthSq() < 1e-10) return null;
  _dir.normalize();
  // Point on the hip->target line at the reachable distance.
  _end.copy(_hip).addScaledVector(_dir, dist);

  // Bend direction: authored knee position projected perpendicular to the reach line.
  _pole.copy(_knee).sub(_hip);
  const along = _pole.dot(_dir);
  _bend.copy(_pole).addScaledVector(_dir, -along);
  if (_bend.lengthSq() < 1e-8) {
    // Fallback: knee forward (+Z), the natural standing bend.
    _bend.set(0, 0, 1).addScaledVector(_dir, -_dir.z);
    if (_bend.lengthSq() < 1e-8) _bend.set(1, 0, 0);
  }
  _bend.normalize();

  const cosA = THREE.MathUtils.clamp(
    (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist),
    -1,
    1,
  );
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _thighDir.copy(_dir).multiplyScalar(cosA).addScaledVector(_bend, sinA).normalize();
  _kneePos.copy(_hip).addScaledVector(_thighDir, l1);
  _shinDir.copy(_end).sub(_kneePos);
  if (_shinDir.lengthSq() < 1e-10) return null;
  _shinDir.normalize();

  // Thigh: shortest-arc swing from its authored world direction to the solved one.
  _curDir.copy(_restDir).applyQuaternion(qThighAuthored);
  _qSwing.setFromUnitVectors(_curDir, _thighDir);
  const qThighWorld = _qSwing.clone().multiply(qThighAuthored);
  const qThighLocal = qHipParent.clone().invert().multiply(qThighWorld);

  // Shin: same swing from its authored world orientation.
  _curDir.copy(_restDir).applyQuaternion(qShinAuthored);
  _qSwing.setFromUnitVectors(_curDir, _shinDir);
  const qShinWorld = _qSwing.clone().multiply(qShinAuthored);
  const qShinLocal = qThighWorld.clone().invert().multiply(qShinWorld);

  // Keep the foot's world orientation exactly as authored: re-aim its local
  // rotation through the solved shin so the sole probes (and toe style)
  // survive the leg correction instead of rotating with the shin swing.
  const qFootLocal = qShinWorld.clone().invert().multiply(qFootAuthored);

  return { thigh: qThighLocal, shin: qShinLocal, foot: qFootLocal };
}

/** Lift any foot whose sole is below `groundY + CLEARANCE`. Safe to call every frame. */
export function groundFeet(rig: Rig, groundY = 0, dt = 1 / 60): void {
  const state = (rig.root.userData.groundFeet ??= { R: { w: 0 }, L: { w: 0 } }) as Record<Side, SideState>;
  rig.root.updateMatrixWorld(true);

  for (const side of SIDES) {
    const hip = rig.joints[`leg${side}`];
    const knee = rig.joints[`shin${side}`];
    const ankle = rig.joints[`foot${side}`];
    const st = state[side];

    const clearance = soleY(ankle, groundY);
    // Continuous demand: full correction once the sole is at the clearance, fading
    // linearly to zero at the top of the hysteresis band. Crossing zero penetration
    // never steps the target, which the exponential approach then smooths further.
    const target = Math.min(1, Math.max(0, (CLEARANCE + HYSTERESIS - clearance) / HYSTERESIS));
    const rate = target > st.w ? RATE_IN : RATE_OUT;
    st.w += (target - st.w) * (1 - Math.exp(-rate * dt));
    // Never let the blend lag a real penetration: weight enough to keep the
    // sole at/above the floor immediately (deep stabs snap, they don't clip).
    if (clearance < 0) {
      const wReq = Math.min(1, -clearance / (CLEARANCE - clearance) + 0.15);
      if (wReq > st.w) st.w = wReq;
    }
    st.w = THREE.MathUtils.clamp(st.w, 0, 1);
    if (st.w <= 0.001) continue;

    // Authored locals are whatever applyPose just wrote.
    const qThighAuthored = hip.quaternion.clone();
    const qShinAuthored = knee.quaternion.clone();
    const qFootAuthored = ankle.quaternion.clone();

    const sol = solveSide(rig, side, clearance);
    if (!sol) continue;

    const w = st.w;
    hip.quaternion.copy(qThighAuthored).slerp(sol.thigh, w);
    knee.quaternion.copy(qShinAuthored).slerp(sol.shin, w);
    ankle.quaternion.copy(qFootAuthored).slerp(sol.foot, w);
  }
}
