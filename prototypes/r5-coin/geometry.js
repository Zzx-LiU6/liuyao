import { BufferGeometry, Float32BufferAttribute } from './vendor/three.module.min.js';

export const COIN_DIAMETER = 2;
export const COIN_THICKNESS = 0.076;
export const FACE = Object.freeze({ front: { yin: true, value: 2 }, back: { yin: false, value: 3 } });

const SEGMENTS = 128;
const HALF_THICKNESS = COIN_THICKNESS / 2;

// Counterclockwise around the cross-section, starting at the front hole mouth.
// Normal components are radial and axial. Negative radial faces the square opening.
const profile = [
  { square: true, size: .227, z: .038, radial: 0, axial: 1 },
  { square: false, size: .982, z: .038, radial: 0, axial: 1 },
  { square: false, size: .995, z: .032, radial: .7, axial: .7 },
  { square: false, size: 1, z: .020, radial: 1, axial: 0 },
  { square: false, size: 1, z: -.020, radial: 1, axial: 0 },
  { square: false, size: .995, z: -.032, radial: .7, axial: -.7 },
  { square: false, size: .982, z: -.038, radial: 0, axial: -1 },
  { square: true, size: .227, z: -.038, radial: 0, axial: -1 },
  { square: true, size: .202, z: -.030, radial: -.65, axial: -.75 },
  { square: true, size: .194, z: -.017, radial: -1, axial: 0 },
  { square: true, size: .194, z: .017, radial: -1, axial: 0 },
  { square: true, size: .202, z: .030, radial: -.65, axial: .75 },
];

export function createCoinGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indicesByMaterial = [[], [], []];
  const geometry = new BufferGeometry();

  function vertex(ring, angle, middleAngle, face) {
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const radius = ring.square ? ring.size / Math.max(Math.abs(x), Math.abs(y)) : ring.size;
    let nx = x;
    let ny = y;
    if (ring.square) {
      // Duplicate the square corners so the four machined walls stay planar.
      const mx = Math.cos(middleAngle);
      const my = Math.sin(middleAngle);
      const useX = Math.abs(mx) > Math.abs(my);
      nx = useX ? Math.sign(mx) : 0;
      ny = useX ? 0 : Math.sign(my);
    }
    const normalLength = Math.hypot(ring.radial, ring.axial);
    positions.push(radius * x, radius * y, ring.z);
    normals.push(nx * ring.radial / normalLength, ny * ring.radial / normalLength, ring.axial / normalLength);
    // Turning the coin around Y shows each texture upright when viewed from its own side.
    const textureX = face === 1 ? -radius * x : radius * x;
    uvs.push(.5 + textureX / COIN_DIAMETER, .5 + radius * y / COIN_DIAMETER);
  }

  for (let band = 0; band < profile.length; band++) {
    const face = band === 0 ? 0 : band === 6 ? 1 : 2;
    const indices = indicesByMaterial[face];
    const a = profile[band];
    const b = profile[(band + 1) % profile.length];
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const first = Math.PI / 4 + segment * 2 * Math.PI / SEGMENTS;
      const last = first + 2 * Math.PI / SEGMENTS;
      const middle = (first + last) / 2;
      const base = positions.length / 3;
      vertex(a, first, middle, face);
      vertex(b, first, middle, face);
      vertex(b, last, middle, face);
      vertex(a, last, middle, face);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  // One draw per side and one for the full rim and bore.
  let start = 0;
  for (const [material, indices] of indicesByMaterial.entries()) {
    geometry.addGroup(start, indices.length, material);
    start += indices.length;
  }
  geometry.setIndex(indicesByMaterial.flat());
  return geometry;
}

export const CONTACT_HEIGHT = HALF_THICKNESS;
