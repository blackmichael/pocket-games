import { afterAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { faces } from './engine.js';
import { createBallGeometry, faceAtSpherePoint } from './geometry.js';

const model = createBallGeometry();
afterAll(() => model.geometry.dispose());

describe('spherical buckyball geometry', () => {
  it('places the entire panel surface on a sphere with continuous radial normals', () => {
    const position = model.geometry.getAttribute('position');
    const normal = model.geometry.getAttribute('normal');
    let radialError = 0;
    let normalError = 0;
    for (let index = 0; index < position.count; index++) {
      const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
      radialError = Math.max(radialError, Math.abs(Math.hypot(x, y, z) - 1));
      normalError = Math.max(normalError, Math.abs(x - normal.getX(index)), Math.abs(y - normal.getY(index)), Math.abs(z - normal.getZ(index)));
    }
    expect(radialError).toBeLessThan(1e-6);
    expect(normalError).toBeLessThan(1e-6);
  });

  it('has outward-facing nondegenerate triangles clear of the recessed seam sphere', () => {
    const positions = model.geometry.getAttribute('position');
    const indices = model.geometry.getIndex()!;
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    const edge = new Vector3(), normal = new Vector3(), center = new Vector3();
    let winding = Infinity;
    let clearance = Infinity;
    for (let index = 0; index < indices.count; index += 3) {
      a.fromBufferAttribute(positions, indices.getX(index));
      b.fromBufferAttribute(positions, indices.getX(index + 1));
      c.fromBufferAttribute(positions, indices.getX(index + 2));
      center.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      normal.copy(b).sub(a).cross(edge.copy(c).sub(a));
      winding = Math.min(winding, normal.dot(center));
      clearance = Math.min(clearance, center.length());
    }
    expect(winding).toBeGreaterThan(0);
    expect(clearance).toBeGreaterThan(0.998);
  });

  it('preserves all 92 cell domains for picking and color updates', () => {
    const positions = model.geometry.getAttribute('position');
    const point = new Vector3();
    faces.forEach((face, id) => {
      expect(faceAtSpherePoint(new Vector3(...face.center).normalize())).toBe(id);
      const range = model.ranges[id];
      const cells = new Set<number | null>();
      for (let index = range.start; index < range.start + range.count; index++) {
        cells.add(faceAtSpherePoint(point.fromBufferAttribute(positions, index)));
      }
      expect([...cells]).toEqual([id]);
    });
  });

  it('assigns narrow seams and poles to a real cell instead of making dead touch zones', () => {
    for (let latitude = -90; latitude <= 90; latitude += 10) for (let longitude = 0; longitude < 360; longitude += 15) {
      const phi = latitude * Math.PI / 180, theta = longitude * Math.PI / 180;
      const id = faceAtSpherePoint(new Vector3(Math.cos(phi) * Math.cos(theta), Math.sin(phi), Math.cos(phi) * Math.sin(theta)));
      expect(id).not.toBeNull();
    }
    faces.forEach((face, id) => face.vertices.forEach((vertex, index) => {
      const midpoint = new Vector3(...vertex).add(new Vector3(...face.vertices[(index + 1) % face.vertices.length])).normalize();
      expect([id, ...face.neighbors]).toContain(faceAtSpherePoint(midpoint));
    }));
  });
});
