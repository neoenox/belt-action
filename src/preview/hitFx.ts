import * as THREE from 'three';

/** Visual flavour of a hit, matching the game view's spark categories. */
export type HitKind = 'light' | 'heavy' | 'enemy';

interface Spark {
  group: THREE.Group;
  starMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  spin: number;
  scale: number;
}

export interface HitFx {
  /** Spawn a spark at a world position (billboarded toward the camera). */
  spawn(x: number, y: number, z: number, kind: HitKind): void;
  update(dt: number): void;
  reset(): void;
  /** Drop every spark and free the shared geometries (call once, on teardown). */
  dispose(): void;
}

function starGeometry(points: number, outer: number, inner: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/**
 * Lightweight hit sparks for the motion viewer. Same language as the game
 * (five-point star + ring, pop and fade) but billboarded because the viewer
 * camera orbits freely.
 */
export function createHitFx(scene: THREE.Scene, camera: THREE.Camera): HitFx {
  const sparks: Spark[] = [];
  const group = new THREE.Group();
  scene.add(group);
  const starGeo = starGeometry(5, 1, 0.4);
  const ringGeo = new THREE.RingGeometry(0.34, 0.46, 28);
  const spinQuat = new THREE.Quaternion();
  const spinAxis = new THREE.Vector3(0, 0, 1);

  function disposeSpark(spark: Spark): void {
    group.remove(spark.group);
    spark.starMat.dispose();
    spark.ringMat.dispose();
  }

  function reset(): void {
    for (const spark of sparks) disposeSpark(spark);
    sparks.length = 0;
  }

  return {
    spawn(x, y, z, kind): void {
      const starMat = new THREE.MeshBasicMaterial({
        color: kind === 'enemy' ? 0xffb3a0 : kind === 'heavy' ? 0xffe08a : 0xfff4cf,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: kind === 'enemy' ? 0xff6060 : kind === 'heavy' ? 0xff8a3d : 0xffb347,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const node = new THREE.Group();
      const star = new THREE.Mesh(starGeo, starMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      node.add(ring, star);
      node.position.set(x, y, z);
      star.renderOrder = 21;
      ring.renderOrder = 20;
      group.add(node);
      sparks.push({
        group: node,
        starMat,
        ringMat,
        age: 0,
        life: kind === 'heavy' ? 0.32 : 0.26,
        spin: (Math.random() - 0.5) * 1.6,
        scale: kind === 'heavy' ? 0.29 : kind === 'enemy' ? 0.19 : 0.22,
      });
    },
    update(dt): void {
      for (let i = sparks.length - 1; i >= 0; i--) {
        const spark = sparks[i]!;
        spark.age += dt;
        const t = Math.min(1, spark.age / spark.life);
        if (t >= 1) {
          disposeSpark(spark);
          sparks.splice(i, 1);
          continue;
        }
        const pop = 1 - (1 - Math.min(1, t * 2.2)) ** 3;
        spark.group.scale.setScalar(spark.scale * (0.65 + 0.85 * pop));
        spinQuat.setFromAxisAngle(spinAxis, spark.spin + t * 0.9);
        spark.group.quaternion.copy(camera.quaternion).multiply(spinQuat);
        spark.starMat.opacity = 1 - t * t;
        spark.ringMat.opacity = (1 - t * t) * 0.9;
      }
    },
    reset,
    dispose(): void {
      reset();
      starGeo.dispose();
      ringGeo.dispose();
      scene.remove(group);
    },
  };
}
