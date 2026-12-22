import * as THREE from 'three';
import { sampleMotion } from '../character/animation';
import { applyPose } from '../character/applyPose';
import { groundFeet } from '../character/grounding';
import { createMaterials } from '../character/materials';
import { createRig } from '../character/rig';
import { buildEnemy, type EnemyVariant } from '../enemy/buildEnemy';
import { ENEMY_MOTIONS } from '../enemy/enemyMotions';
import { parseFacing, parseFrames } from './params';
import { shouldDisposeOnPageHide } from './lifecycle';

// Close-up inspection page for the procedural enemy model: big canvas, fixed
// key/rim/fill lighting, front 3/4 camera. Query parameters:
//   ?variant=boss  render the boss variant
//   ?view=full     frame the whole body instead of the head and torso
const params = new URLSearchParams(location.search);
const variant: EnemyVariant = params.get('variant') === 'boss' ? 'boss' : 'grunt';
const fullBody = params.get('view') === 'full';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.setAttribute('aria-label', '不良キャラクターの3Dモデルプレビュー');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd9d2c7);

const camera = new THREE.PerspectiveCamera(28, window.innerWidth / window.innerHeight, 0.01, 50);
if (fullBody) {
  camera.position.set(0.9, 1.15, 2.6);
  camera.lookAt(0, 0.9, 0);
} else {
  camera.position.set(0.45, 1.32, 1.35);
  camera.lookAt(0, 1.18, 0);
}

function resize(): void {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (motionId) {
    // Re-frame the whole filmstrip after an aspect change.
    const stripWidth = frameCount * 0.62 + 0.5;
    const visibleHeight = Math.max(2.1, stripWidth / camera.aspect);
    camera.position.z = visibleHeight / (2 * Math.tan((28 * Math.PI) / 360));
    camera.lookAt(0, 0.85, 0);
  }
  renderer.render(scene, camera);
}
window.addEventListener('resize', resize);
window.addEventListener('pagehide', (event) => {
  // BFCache restores the same page: only a real unload stops rendering/disposes.
  if (!shouldDisposeOnPageHide(event.persisted)) {
    window.removeEventListener('resize', resize);
    renderer.dispose();
  }
});

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a68, 1.5));
const key = new THREE.DirectionalLight(0xfff5e8, 2.2);
key.position.set(1.2, 2.4, 2.2);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = -1;
key.shadow.camera.right = 1;
key.shadow.camera.top = 2;
key.shadow.camera.bottom = -1;
scene.add(key);
const rim = new THREE.DirectionalLight(0xbfd4ff, 1.4);
rim.position.set(-1.6, 1.6, -1.4);
scene.add(rim);
const fill = new THREE.DirectionalLight(0xffe8d0, 0.5);
fill.position.set(-1.2, 0.8, 1.6);
scene.add(fill);

const floor = new THREE.Mesh(new THREE.CircleGeometry(2, 40), new THREE.MeshBasicMaterial({ color: 0xc9bba8 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const motionId = params.get('motion');
const frameCount = parseFrames(params.get('frames'));
const facing = parseFacing(params.get('facing'));

const materials = createMaterials();
if (motionId) {
  // Filmstrip mode: one frozen copy of the enemy per phase of the motion, so a
  // single screenshot shows the whole cycle (?motion=walk&frames=6).
  const motion = ENEMY_MOTIONS.find((m) => m.id === motionId) ?? ENEMY_MOTIONS[0]!;
  const gap = 0.62;
  for (let i = 0; i < frameCount; i++) {
    const stripRig = createRig();
    buildEnemy(stripRig, materials, variant);
    stripRig.root.position.set((i - (frameCount - 1) / 2) * gap, 0, 0);
    stripRig.root.rotation.y = facing;
    scene.add(stripRig.root);
    applyPose(stripRig, sampleMotion(motion, (i / frameCount) * motion.duration));
    for (let k = 0; k < 30; k++) groundFeet(stripRig, 0, 1 / 60);
  }
  const width = frameCount * gap + 0.5;
  const aspect = window.innerWidth / window.innerHeight;
  const visibleHeight = Math.max(2.1, width / aspect);
  const distance = visibleHeight / (2 * Math.tan((28 * Math.PI) / 360));
  camera.position.set(0, 1.05, distance);
  camera.lookAt(0, 0.85, 0);
  renderer.render(scene, camera);
} else {
  const rig = createRig();
  buildEnemy(rig, materials, variant);
  scene.add(rig.root);
  applyPose(rig, sampleMotion(ENEMY_MOTIONS[0], 0));
  for (let i = 0; i < 30; i++) groundFeet(rig, 0, 1 / 60);

  let angle = 0;
  let raf = 0;
  const spin = params.get('spin') !== '0';
  function frame(): void {
    if (spin) {
      angle += 0.004;
      rig.root.rotation.y = angle;
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  frame();
  window.addEventListener('pagehide', (event) => {
    if (!shouldDisposeOnPageHide(event.persisted)) cancelAnimationFrame(raf);
  });
}
