import { describe, expect, it } from 'vitest';
import { faces, generate, reveal, status, validateSave, type Puzzle, type Vec3 } from './engine.js';

function fixture(mines: number[]): Puzzle {
  return { mines, clues: faces.map((face) => face.neighbors.filter((id) => mines.includes(id)).length), initial: [] };
}
function pointKey(point: Vec3): string {
  return point.map((coordinate) => coordinate.toFixed(10)).join(',');
}

// Independent BigInt arithmetic pins the first draw, including UTF-16 byte order.
function expectedMines(seed: string, opening: number | null): number[] {
  const mask = 0xffffffffn;
  let state = 2166136261n;
  for (let index = 0; index < seed.length; index++) {
    const unit = seed.charCodeAt(index);
    for (const byte of [unit & 255, unit >>> 8]) state = ((state ^ BigInt(byte)) * 16777619n) & mask;
  }
  state = ((state ^ BigInt((opening ?? -1) + 2)) * 16777619n) & mask;
  if (state === 0n) state = 0x9e3779b9n;
  const pool = Array.from({ length: 92 }, (_, id) => id).filter((id) => id !== opening);
  for (let index = 0; index < 16; index++) {
    state = (state ^ (state << 13n)) & mask;
    state ^= state >> 17n;
    state = (state ^ (state << 5n)) & mask;
    const selected = index + Number(state % BigInt(pool.length - index));
    [pool[index], pool[selected]] = [pool[selected], pool[index]];
  }
  return pool.slice(0, 16).sort((a, b) => a - b);
}

describe('92-cell spherical topology', () => {
  it('has twelve pentagons, eighty hexagons, and a closed Euler-two surface', () => {
    const vertices = new Map<string, number>();
    const edges = new Map<string, number[]>();
    expect(faces).toHaveLength(92);
    expect(faces.filter((face) => face.vertices.length === 5)).toHaveLength(12);
    expect(faces.filter((face) => face.vertices.length === 6)).toHaveLength(80);
    faces.forEach((face, id) => face.vertices.forEach((point, index) => {
      const key = pointKey(point);
      vertices.set(key, (vertices.get(key) ?? 0) + 1);
      const edge = [key, pointKey(face.vertices[(index + 1) % face.vertices.length])].sort().join('|');
      edges.set(edge, [...(edges.get(edge) ?? []), id]);
      expect(Math.hypot(...point)).toBeCloseTo(1, 13);
    }));
    expect(vertices.size).toBe(180);
    expect(edges.size).toBe(270);
    expect(vertices.size - edges.size + faces.length).toBe(2);
    for (const count of vertices.values()) expect(count).toBe(3);
    for (const incident of edges.values()) {
      expect(incident).toHaveLength(2);
      expect(faces[incident[0]].neighbors).toContain(incident[1]);
      expect(faces[incident[1]].neighbors).toContain(incident[0]);
    }
  });

  it('uses connected, symmetric edge adjacency and outward-wound polygons', () => {
    faces.forEach((face, id) => {
      expect(face.neighbors).toHaveLength(face.vertices.length);
      expect(face.neighbors).toEqual([...new Set(face.neighbors)].sort((a, b) => a - b));
      expect(face.neighbors).not.toContain(id);
      expect(Math.hypot(...face.center)).toBeCloseTo(1, 13);
      for (const neighbor of face.neighbors) expect(faces[neighbor].neighbors).toContain(id);
      face.vertices.forEach((a, index) => {
        const b = face.vertices[(index + 1) % face.vertices.length];
        const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        expect(cross.reduce((sum, value, axis) => sum + value * face.center[axis], 0)).toBeGreaterThan(0);
      });
    });
    const reached = new Set([0]);
    for (const id of reached) for (const neighbor of faces[id].neighbors) reached.add(neighbor);
    expect(reached.size).toBe(92);
  });

  it('pins the frequency-three version-one face ordering', () => {
    const phi = (1 + Math.sqrt(5)) / 2;
    const a = [-1, phi, 0], b = [0, 1, phi], c = [1, phi, 0];
    const weights = [[3, 0, 0], [2, 0, 1], [1, 0, 2], [0, 0, 3], [2, 1, 0], [1, 1, 1], [0, 1, 2], [1, 2, 0], [0, 2, 1], [0, 3, 0]];
    weights.forEach(([wa, wb, wc], id) => {
      const point = a.map((value, axis) => value * wa + b[axis] * wb + c[axis] * wc);
      const radius = Math.hypot(...point);
      point.forEach((value, axis) => expect(faces[id].center[axis]).toBeCloseTo(value / radius, 13));
    });
    expect(faces[0].neighbors).toEqual([1, 4, 10, 16, 22]);
  });
});

describe('classic seeded generation', () => {
  it.each(['', 'buckyball', 'é', 'e\u0301', '🪐', '\ud800'])('starts covered and preserves the exact seed %j', (seed) => {
    for (const opening of [null, 0, 33, 91]) {
      const puzzle = generate(seed, opening);
      expect(puzzle.initial).toEqual([]);
      expect(puzzle.mines).toEqual(expectedMines(seed, opening));
      expect(new Set(puzzle.mines).size).toBe(16);
      expect(puzzle.clues).toEqual(faces.map((face) => face.neighbors.filter((id) => puzzle.mines.includes(id)).length));
      if (opening !== null) expect(puzzle.mines).not.toContain(opening);
      expect(generate(seed, opening)).toEqual(puzzle);
    }
  });

  it('guarantees a safe first reveal at every face without pre-opening a region', () => {
    for (let opening = 0; opening < 92; opening++) {
      const puzzle = generate('every-opening', opening);
      expect(puzzle.initial).toEqual([]);
      const opened = reveal(puzzle, [], [], opening);
      expect(opened[0]).toBe(opening);
      expect(opened.some((id) => puzzle.mines.includes(id))).toBe(false);
    }
  });

  it('provides genuinely different layouts rather than rotations of a fixed template', () => {
    const layouts = new Set<string>(), signatures = new Set<string>();
    for (let index = 0; index < 64; index++) {
      const puzzle = generate(`classic/${index}`, 0);
      layouts.add(puzzle.mines.join(','));
      const distances: string[] = [];
      for (let i = 0; i < 16; i++) for (let j = 0; j < i; j++) {
        const a = faces[puzzle.mines[i]].center, b = faces[puzzle.mines[j]].center;
        distances.push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]).toFixed(6));
      }
      signatures.add(distances.sort().join(','));
    }
    expect(layouts.size).toBe(64);
    expect(signatures.size).toBeGreaterThan(56);
  });

  it('does not share mutable arrays between puzzles or conflate seed strings', () => {
    const original = generate('stable', 7);
    const changed = generate('stable', 7);
    changed.mines.fill(0); changed.clues.fill(99); changed.initial.push(91);
    expect(generate('stable', 7)).toEqual(original);
    expect(generate('é', 0).mines).not.toEqual(generate('e\u0301', 0).mines);
    expect(generate('A', 0).mines).not.toEqual(generate('a', 0).mines);
    expect(generate('stable', 0).mines).not.toEqual(generate('stable', 91).mines);
  });

  it.each([-1, 92, 0.5, NaN, Infinity])('rejects invalid opening %s', (opening) => {
    expect(() => generate('seed', opening)).toThrow(RangeError);
  });
});

describe('reveals and terminal transitions beyond 32 cells', () => {
  it('floods zeros, respects flags, and preserves caller arrays and chronological prefixes', () => {
    const puzzle = fixture([0]);
    const zeroes = puzzle.clues.map((clue, id) => clue === 0 && id !== 0 ? id : -1).filter((id) => id >= 0);
    const flagged = [zeroes[0]], opened: number[] = [];
    const result = reveal(puzzle, opened, flagged, zeroes[1]);
    expect(opened).toEqual([]);
    expect(flagged).toEqual([zeroes[0]]);
    expect(result[0]).toBe(zeroes[1]);
    expect(new Set(result)).toEqual(new Set(faces.map((_, id) => id).filter((id) => id !== 0 && id !== zeroes[0])));
    expect(status(puzzle, result)).toBe('playing');
    const won = reveal(puzzle, result, [], zeroes[0]);
    expect(won.slice(0, result.length)).toEqual(result);
    expect(won).toHaveLength(91);
    expect(status(puzzle, won)).toBe('won');
    expect(reveal(puzzle, won, [], 0)).toEqual(won);
  });
  it('never aliases faces 0, 32, and 64 through 32-bit masks', () => {
    const puzzle = fixture([0]);
    expect(status(puzzle, [32])).toBe('playing');
    const opened = reveal(puzzle, [], [], 64);
    expect(opened).toContain(64);
    expect(opened).not.toContain(0);
    expect(status(puzzle, opened)).toBe('won');
  });
  it('rejects flags and already-open faces and freezes after the first mine', () => {
    const puzzle = fixture([0]);
    expect(reveal(puzzle, [], [32], 32)).toEqual([]);
    expect(reveal(puzzle, [32], [], 32)).toEqual([32]);
    const lost = reveal(puzzle, [], [], 0);
    expect(lost).toEqual([0]);
    expect(status(puzzle, lost)).toBe('lost');
    expect(reveal(puzzle, lost, [], 64)).toEqual(lost);
  });
  it.each([-1, 92, 1.5, NaN, Infinity])('ignores invalid reveal %s', (id) => {
    expect(reveal(fixture([0]), [], [], id)).toEqual([]);
  });
});

describe('seed-aware saves', () => {
  const seed = 'save-classic', openingFace = 0;
  const puzzle = generate(seed, openingFace);
  const opened = reveal(puzzle, [], [], openingFace);
  const initial = { version: 1, openingFace, opened, flagged: [] as number[], elapsedMs: 1234 };
  it('restores exact opening layouts, pre-reveal flags, wins, and a final-mine loss', () => {
    expect(validateSave(initial, seed)).toEqual(initial);
    const fresh = { ...initial, openingFace: null, opened: [], flagged: [0] };
    expect(validateSave(fresh, seed)).toEqual(fresh);
    const linked = { ...initial, opened: [], flagged: [0] };
    expect(validateSave(linked, seed)).toEqual(linked);
    const safe = faces.map((_, id) => id).filter((id) => !puzzle.mines.includes(id));
    expect(validateSave({ ...initial, opened: safe }, seed)?.opened).toEqual(safe);
    expect(validateSave({ ...initial, opened: [...opened, puzzle.mines[0]] }, seed)).not.toBeNull();
    expect(validateSave({ ...initial, opened: [puzzle.mines[0]] }, seed)).not.toBeNull();
  });
  it('rejects old development saves and missing or invalid opening identities', () => {
    expect(validateSave({ version: 1, opened: [], flagged: [] }, seed)).toBeNull();
    for (const openingFace of [-1, 92, 0.5, NaN, '0', undefined]) expect(validateSave({ ...initial, openingFace }, seed)).toBeNull();
    expect(validateSave({ ...initial, openingFace: null }, seed)).toBeNull();
  });
  it('rejects malformed, duplicate, overlapping, sparse, and excessive cells', () => {
    for (const value of [null, [], 1, 'save', {}, { ...initial, version: 2 }]) expect(validateSave(value, seed)).toBeNull();
    expect(validateSave({ ...initial, opened: [...opened, opened[0]] }, seed)).toBeNull();
    expect(validateSave({ ...initial, flagged: [opened[0]] }, seed)).toBeNull();
    expect(validateSave({ ...initial, flagged: [91, 91] }, seed)).toBeNull();
    expect(validateSave({ ...initial, flagged: Array.from({ length: 17 }, (_, id) => id) }, seed)).toBeNull();
    expect(validateSave({ ...initial, opened: new Array(1) }, seed)).toBeNull();
    expect(validateSave({ ...initial, flagged: new Array(1) }, seed)).toBeNull();
    for (const invalid of [-1, 92, 0.5, NaN, Infinity, '2', null, undefined]) {
      expect(validateSave({ ...initial, opened: [...opened, invalid] }, seed)).toBeNull();
      expect(validateSave({ ...initial, flagged: [invalid] }, seed)).toBeNull();
    }
  });
  it('rejects post-loss moves, multiple mines, and a mine clicked after victory', () => {
    const safe = faces.findIndex((_, id) => !puzzle.mines.includes(id));
    expect(validateSave({ ...initial, opened: [puzzle.mines[0], safe] }, seed)).toBeNull();
    expect(validateSave({ ...initial, opened: puzzle.mines.slice(0, 2) }, seed)).toBeNull();
    const won = faces.map((_, id) => id).filter((id) => !puzzle.mines.includes(id));
    expect(validateSave({ ...initial, opened: [...won, puzzle.mines[0]] }, seed)).toBeNull();
  });
  it('validates elapsed duration without fabricating time for untimed saves', () => {
    for (const elapsedMs of [0, 12345, Number.MAX_SAFE_INTEGER, null, undefined]) expect(validateSave({ ...initial, elapsedMs }, seed)).not.toBeNull();
    for (const elapsedMs of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '123']) expect(validateSave({ ...initial, elapsedMs }, seed)).toBeNull();
  });
});
