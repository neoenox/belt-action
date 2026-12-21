import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PALETTE, type PlayerMaterials } from '../character/materials';

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  resize(): void;
  resetCamera(): void;
  /** Stop controls and release the WebGL context (real unload only). */
  dispose(): void;
}

const CAMERA_POSITION = new THREE.Vector3(-3.55, 1.32, 2.5);
const CAMERA_TARGET = new THREE.Vector3(0, 0.86, 0);

export function createStage(canvas: HTMLCanvasElement, materials: PlayerMaterials): Stage {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.copy(CAMERA_POSITION);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(CAMERA_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.5;
  controls.maxDistance = 6;
  controls.minPolarAngle = 0.45;
  controls.maxPolarAngle = 1.52;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.7;
  controls.update();

  // ------------------------------------------------------------------ lighting
  const hemi = new THREE.HemisphereLight(0xfff3e5, 0x8d8299, 0.55);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff3e0, 3.0);
  key.position.set(2.4, 4.2, 3.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -2.2;
  key.shadow.camera.right = 2.2;
  key.shadow.camera.top = 2.2;
  key.shadow.camera.bottom = -2.0;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  key.target.position.set(0, 0.9, 0);
  scene.add(key, key.target);

  const rim = new THREE.DirectionalLight(0xaec8ff, 1.5);
  rim.position.set(-2.6, 2.6, -3.2);
  scene.add(rim);

  const fill = new THREE.DirectionalLight(0xffe2c4, 0.55);
  fill.position.set(-2.2, 1.2, 2.6);
  scene.add(fill);

  // ------------------------------------------------------------------ dojo floor
  const floorGeometry = new THREE.CylinderGeometry(2.45, 2.54, 0.16, 64);
  floorGeometry.translate(0, -0.08, 0);
  const floor = new THREE.Mesh(floorGeometry, materials.toon(PALETTE.floor));
  floor.receiveShadow = true;
  scene.add(floor);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.03, 2.07, 96),
    materials.toon(PALETTE.floorInlay),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.003;
  ring.receiveShadow = true;
  scene.add(ring);

  // Thin centre line: a quiet nod to the single-lane belt-scroller the game will become.
  const laneLine = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.03), materials.toon(PALETTE.floorLine));
  laneLine.rotation.x = -Math.PI / 2;
  laneLine.position.y = 0.002;
  laneLine.receiveShadow = true;
  scene.add(laneLine);

  function resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function resetCamera(): void {
    camera.position.copy(CAMERA_POSITION);
    controls.target.copy(CAMERA_TARGET);
    controls.update();
  }

  resize();

  function dispose(): void {
    controls.dispose();
    renderer.dispose();
  }

  return { scene, camera, renderer, controls, resize, resetCamera, dispose };
}
