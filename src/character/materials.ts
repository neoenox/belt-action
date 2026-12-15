import * as THREE from 'three';

export const PALETTE = {
  skin: 0xf6cdb0,
  hair: 0x3a3448,
  navy: 0x263761,
  navyDark: 0x1b2949,
  skirt: 0x202e54,
  cloth: 0xf3eee3,
  scarf: 0xfdfaf3,
  outline: 0x2a2233,
  eye: 0x2b2438,
  glint: 0xffffff,
  mouth: 0xc46a6e,
  blush: 0xf29f8b,
  hairShine: 0x7a6ba8,
  ribbon: 0xc23b4e,
  ribbonDark: 0x9e2c3e,
  mouthDark: 0x7c3240,
  tongue: 0xe88a92,
  noseShadow: 0xc08266,
  floor: 0xc9aa88,
  floorInlay: 0x94704f,
  floorLine: 0xb3906c,
} as const;

/** Brightness of the 4 toon bands, from the shaded side to the lit side. */
const GRADIENT_STEPS = [0.48, 0.68, 0.86, 1.0];

function createGradientMap(): THREE.DataTexture {
  const data = new Uint8Array(GRADIENT_STEPS.length * 4);
  GRADIENT_STEPS.forEach((value, i) => {
    const c = Math.round(value * 255);
    data.set([c, c, c, 255], i * 4);
  });
  const texture = new THREE.DataTexture(data, GRADIENT_STEPS.length, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export interface ToonOptions {
  side?: THREE.Side;
}

export interface PlayerMaterials {
  toon(color: number, options?: ToonOptions): THREE.MeshToonMaterial;
  flat(color: number, options?: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial;
  outline: THREE.MeshBasicMaterial;
}

export function createMaterials(): PlayerMaterials {
  const gradientMap = createGradientMap();
  return {
    toon(color, options = {}) {
      return new THREE.MeshToonMaterial({
        color,
        gradientMap,
        side: options.side ?? THREE.FrontSide,
      });
    },
    flat(color, options = {}) {
      return new THREE.MeshBasicMaterial({ color, ...options });
    },
    outline: new THREE.MeshBasicMaterial({ color: PALETTE.outline, side: THREE.BackSide }),
  };
}

/**
 * Inverted-hull outline geometry: pushes every vertex outwards along its normal.
 * Thickness is in local units (metres), so build geometries at real size instead of
 * scaling meshes.
 */
export function makeOutlineGeometry(geometry: THREE.BufferGeometry, thickness: number): THREE.BufferGeometry {
  const outline = geometry.clone();
  const position = outline.getAttribute('position');
  const normal = outline.getAttribute('normal');
  if (!position || !normal) return outline;
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(
      i,
      position.getX(i) + normal.getX(i) * thickness,
      position.getY(i) + normal.getY(i) * thickness,
      position.getZ(i) + normal.getZ(i) * thickness,
    );
  }
  position.needsUpdate = true;
  outline.computeBoundingSphere();
  return outline;
}
