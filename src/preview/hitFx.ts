import * as THREE from 'three';

/** Visual flavour of a hit, matching the game view's spark categories. */
export type HitKind = 'light' | 'heavy' | 'enemy';

interface Shard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  spin: number;
}

interface Spark {
  group: THREE.Group;
  mats: THREE.MeshBasicMaterial[];
  shards: Shard[];
  age: number;
  life: number;
  spin: number;
  scale: number;
}

interface SlashFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  spin: number;
  scale: number;
  rot: number;
}

export interface HitFx {
  /** Spawn a spark at a world position (billboarded toward the camera). `size` scales the whole burst (default 1). */
  spawn(x: number, y: number, z: number, kind: HitKind, size?: number): void;
  /** Spawn a crescent attack arc (billboarded toward the camera). */
  slash(x: number, y: number, z: number, kind: HitKind): void;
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
 * Hit effects for the motion viewer: layered star burst + double shock ring +
 * bright core + flying shards, billboarded because the viewer camera orbits.
 */
export function createHitFx(scene: THREE.Scene, camera: THREE.Camera, rng: () => number = Math.random): HitFx {
  const sparks: Spark[] = [];
  const group = new THREE.Group();
  scene.add(group);
  const starGeo = starGeometry(5, 1, 0.4);
  const ringGeo = new THREE.RingGeometry(0.34, 0.46, 28);
  const shockGeo = new THREE.RingGeometry(0.5, 0.545, 32);
  const coreGeo = new THREE.CircleGeometry(0.24, 20);
  const shardGeo = new THREE.PlaneGeometry(0.05, 0.18);
  shardGeo.translate(0, 0.09, 0);
  const slashGeo = new THREE.RingGeometry(0.6, 0.92, 30, 1, -0.95, 1.9);
  const slashes: SlashFx[] = [];
  const spinQuat = new THREE.Quaternion();
  const spinAxis = new THREE.Vector3(0, 0, 1);

  function disposeSpark(spark: Spark): void {
    group.remove(spark.group);
    for (const mat of spark.mats) mat.dispose();
  }

  function disposeSlash(slash: SlashFx): void {
    group.remove(slash.mesh);
    slash.mat.dispose();
  }

  function reset(): void {
    for (const spark of sparks) disposeSpark(spark);
    sparks.length = 0;
    for (const slash of slashes) disposeSlash(slash);
    slashes.length = 0;
  }

  return {
    spawn(x, y, z, kind, size = 1): void {
      if (!Number.isFinite(size) || size <= 0) throw new Error(`Invalid hit FX size: ${size}`);
      const palette =
        kind === 'enemy'
          ? { star: 0xffc0b0, ring: 0xff5f5f, core: 0xffffff }
          : kind === 'heavy'
            ? { star: 0xfff0b0, ring: 0xff8b3d, core: 0xffffff }
            : { star: 0xfff4cf, ring: 0xffc25e, core: 0xffffff };
      const mats: THREE.MeshBasicMaterial[] = [];
      const mk = (color: number, opacity = 1): THREE.MeshBasicMaterial => {
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        mat.userData.base = opacity;
        mats.push(mat);
        return mat;
      };
      const node = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, mat: THREE.MeshBasicMaterial, rot = 0, order = 20): THREE.Mesh => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.z = rot;
        mesh.renderOrder = order;
        node.add(mesh);
        return mesh;
      };
      add(coreGeo, mk(palette.core, 0.9), 0, 19);
      add(ringGeo, mk(palette.ring, 0.95), 0, 20);
      add(shockGeo, mk(palette.star, 0.8), 0, 19);
      add(starGeo, mk(palette.star), 0, 22);
      add(starGeo, mk(palette.core, 0.85), Math.PI / 5, 21);
      const big = kind === 'heavy';
      const count = big ? 13 : kind === 'enemy' ? 9 : 7;
      const shards: Shard[] = [];
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.5;
        const speed = (big ? 2.7 : 1.9) * (0.55 + rng() * 0.75);
        const mesh = add(shardGeo, mk(i % 3 === 0 ? palette.ring : palette.star, 0.95), angle - Math.PI / 2, 23);
        mesh.scale.setScalar(0.7 + rng() * 0.8);
        shards.push({
          mesh,
          vx: Math.cos(angle) * speed * 0.55,
          vy: Math.sin(angle) * speed * 0.55,
          spin: (rng() - 0.5) * 14,
        });
      }
      node.position.set(x, y, z);
      group.add(node);
      sparks.push({
        group: node,
        mats,
        shards,
        age: 0,
        life: big ? 0.42 : kind === 'enemy' ? 0.34 : 0.32,
        spin: (rng() - 0.5) * 1.8,
        scale: (big ? 0.42 : kind === 'enemy' ? 0.28 : 0.3) * size,
      });
    },
    slash(x, y, z, kind): void {
      const color = kind === 'enemy' ? 0xff6a5a : kind === 'heavy' ? 0xffc24a : 0xffe9a8;
      const copies = kind === 'heavy' ? 2 : 1;
      for (let k = 0; k < copies; k++) {
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.8,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        });
        const mesh = new THREE.Mesh(slashGeo, mat);
        mesh.position.set(x, y, z + k * 0.02);
        mesh.renderOrder = 18;
        group.add(mesh);
        slashes.push({
          mesh,
          mat,
          age: 0,
          life: (kind === 'heavy' ? 0.26 : 0.2) * (1 - k * 0.15),
          spin: (k ? -0.6 : 1) * (0.7 + rng() * 0.5),
          scale: (kind === 'heavy' ? 0.85 : 0.68) * (1 - k * 0.25),
          rot: k * 0.5 - 0.2,
        });
      }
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
        const pop = 1 - (1 - Math.min(1, t * 2.4)) ** 3;
        spark.group.scale.setScalar(spark.scale * (0.6 + 0.95 * pop));
        spinQuat.setFromAxisAngle(spinAxis, spark.spin + t * 0.9);
        spark.group.quaternion.copy(camera.quaternion).multiply(spinQuat);
        const fade = (1 - t) * (1 - t);
        for (const mat of spark.mats) mat.opacity = (mat.userData.base as number) * fade;
        for (const shard of spark.shards) {
          shard.vy -= 3.2 * dt;
          shard.mesh.position.x += shard.vx * dt;
          shard.mesh.position.y += shard.vy * dt;
          shard.mesh.rotation.z += shard.spin * dt;
          shard.mesh.scale.setScalar(1 - t * 0.6);
        }
      }
      for (let i = slashes.length - 1; i >= 0; i--) {
        const slash = slashes[i]!;
        slash.age += dt;
        const t = Math.min(1, slash.age / slash.life);
        if (t >= 1) {
          disposeSlash(slash);
          slashes.splice(i, 1);
          continue;
        }
        const grow = 1 - (1 - t) ** 2;
        const scale = slash.scale * (0.62 + 0.55 * grow);
        slash.mesh.scale.setScalar(scale);
        spinQuat.setFromAxisAngle(spinAxis, slash.rot + slash.spin * t);
        slash.mesh.quaternion.copy(camera.quaternion).multiply(spinQuat);
        slash.mat.opacity = (1 - t) * 0.8;
      }
    },
    reset,
    dispose(): void {
      reset();
      starGeo.dispose();
      ringGeo.dispose();
      shockGeo.dispose();
      coreGeo.dispose();
      shardGeo.dispose();
      slashGeo.dispose();
      scene.remove(group);
    },
  };
}
