import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { faces } from './engine.js';

export interface FaceRange { start: number; count: number }
export interface BallGeometry {
  geometry: BufferGeometry;
  ranges: FaceRange[];
  centers: Vector3[];
}
const SUBDIVISIONS = 6;
const INSET = 0.012;
const VERTICES_PER_WEDGE = (SUBDIVISIONS + 1) * (SUBDIVISIONS + 2) / 2;
const wedgeCount = faces.reduce((sum, face) => sum + face.vertices.length, 0);
const edgeNormals = faces.map((face) => face.vertices.map((vertex, index) => {
  const a = new Vector3(...vertex);
  const b = new Vector3(...face.vertices[(index + 1) % face.vertices.length]);
  return a.cross(b).normalize();
}));

/** Original cell domains on the unit sphere, including the narrow visible seams. */
export function faceAtSpherePoint(point: Vector3): number | null {
  for (let id = 0; id < edgeNormals.length; id++) {
    if (edgeNormals[id].every((normal) => normal.dot(point) >= -1e-9)) return id;
  }
  return null;
}

/** Curved pentagons/hexagons with radial normals; the engine's topology is unchanged. */
export function createBallGeometry(): BallGeometry {
  const positions = new Float32Array(wedgeCount * VERTICES_PER_WEDGE * 3);
  const colors = new Float32Array(positions.length);
  const indices = new Uint16Array(wedgeCount * SUBDIVISIONS * SUBDIVISIONS * 3);
  const covered = new Color('#705184');
  const ranges: FaceRange[] = [];
  const centers = faces.map((face) => new Vector3(...face.center).normalize());
  let vertex = 0;
  let triangleIndex = 0;
  faces.forEach((face, id) => {
    const start = vertex;
    const center = centers[id];
    const boundary = face.vertices.map((point) => new Vector3(...point).lerp(center, INSET).normalize());
    for (let wedge = 0; wedge < boundary.length; wedge++) {
      const a = boundary[wedge], b = boundary[(wedge + 1) % boundary.length];
      const base = vertex;
      for (let row = 0; row <= SUBDIVISIONS; row++) {
        for (let column = 0; column <= SUBDIVISIONS - row; column++) {
          const u = row / SUBDIVISIONS, v = column / SUBDIVISIONS, w = 1 - u - v;
          const x = center.x * w + a.x * u + b.x * v;
          const y = center.y * w + a.y * u + b.y * v;
          const z = center.z * w + a.z * u + b.z * v;
          const length = Math.hypot(x, y, z);
          const offset = vertex++ * 3;
          positions[offset] = x / length; positions[offset + 1] = y / length; positions[offset + 2] = z / length;
          colors[offset] = covered.r; colors[offset + 1] = covered.g; colors[offset + 2] = covered.b;
        }
      }
      const at = (row: number, column: number) => base + row * (SUBDIVISIONS + 1) - row * (row - 1) / 2 + column;
      for (let row = 0; row < SUBDIVISIONS; row++) {
        for (let column = 0; column < SUBDIVISIONS - row; column++) {
          indices[triangleIndex++] = at(row, column);
          indices[triangleIndex++] = at(row + 1, column);
          indices[triangleIndex++] = at(row, column + 1);
          if (column < SUBDIVISIONS - row - 1) {
            indices[triangleIndex++] = at(row + 1, column);
            indices[triangleIndex++] = at(row + 1, column + 1);
            indices[triangleIndex++] = at(row, column + 1);
          }
        }
      }
    }
    ranges.push({ start, count: vertex - start });
  });
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(positions, 3);
  geometry.setAttribute('position', position);
  // On a unit sphere the position is also the smooth surface normal. Sharing
  // the attribute avoids a duplicate CPU array and GPU buffer.
  geometry.setAttribute('normal', position);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return { geometry, ranges, centers };
}
