export type Vec3 = readonly [number, number, number];

export interface Puzzle {
  mines: number[];
  clues: number[];
  initial: number[];
}

export interface Save {
  version: 1;
  openingFace: number | null;
  opened: number[];
  flagged: number[];
  /** Missing or null means this attempt began before timing was recorded. */
  elapsedMs?: number | null;
}

const FACE_COUNT = 92;
const MINE_COUNT = 16;
const PHI = (1 + Math.sqrt(5)) / 2;

// Generator v1 geometry: lexicographic icosahedron triangles, frequency-three dual.
const icosahedron: Vec3[] = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]
];

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function subtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function normalize(a: Vec3): Vec3 {
  const radius = Math.hypot(...a);
  return [a[0] / radius, a[1] / radius, a[2] / radius];
}

function buildFaces(): { vertices: Vec3[]; center: Vec3; neighbors: number[] }[] {
  const adjacent = icosahedron.map((a) => icosahedron.map((b) => Math.abs(dot(subtract(a, b), subtract(a, b)) - 4) < 1e-8));
  const points: Vec3[] = [];
  const pointIds = new Map<string, number>();
  const triangles: [number, number, number][] = [];
  const incident: number[][] = [];
  const neighbors: Set<number>[] = [];
  const frequency = 3;
  function point(a: number, b: number, c: number, wa: number, wb: number, wc: number): number {
    const weights = [[a, wa], [b, wb], [c, wc]].filter((entry) => entry[1] > 0).sort((x, y) => x[0] - y[0]);
    const key = weights.map((entry) => entry.join(':')).join('|');
    const existing = pointIds.get(key);
    if (existing !== undefined) return existing;
    const id = points.length;
    points.push(normalize([
      icosahedron[a][0] * wa + icosahedron[b][0] * wb + icosahedron[c][0] * wc,
      icosahedron[a][1] * wa + icosahedron[b][1] * wb + icosahedron[c][1] * wc,
      icosahedron[a][2] * wa + icosahedron[b][2] * wb + icosahedron[c][2] * wc
    ]));
    pointIds.set(key, id);
    incident.push([]);
    neighbors.push(new Set());
    return id;
  }
  function triangle(a: number, b: number, c: number) {
    const id = triangles.length;
    triangles.push([a, b, c]);
    for (const vertex of [a, b, c]) incident[vertex].push(id);
    neighbors[a].add(b).add(c);
    neighbors[b].add(a).add(c);
    neighbors[c].add(a).add(b);
  }
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) {
    if (!adjacent[a][b] || !adjacent[b][c] || !adjacent[c][a]) continue;
    let second = b, third = c;
    if (dot(cross(subtract(icosahedron[b], icosahedron[a]), subtract(icosahedron[c], icosahedron[a])), icosahedron[a]) < 0) {
      second = c; third = b;
    }
    const grid: number[][] = [];
    for (let i = 0; i <= frequency; i++) {
      const row: number[] = [];
      for (let j = 0; j <= frequency - i; j++) row.push(point(a, second, third, frequency - i - j, i, j));
      grid.push(row);
    }
    for (let i = 0; i < frequency; i++) for (let j = 0; j < frequency - i; j++) {
      triangle(grid[i][j], grid[i + 1][j], grid[i][j + 1]);
      if (j < frequency - i - 1) triangle(grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
    }
  }
  const corners = triangles.map(([a, b, c]) => normalize([
    points[a][0] + points[b][0] + points[c][0],
    points[a][1] + points[b][1] + points[c][1],
    points[a][2] + points[b][2] + points[c][2]
  ]));
  return points.map((center, id) => {
    const reference: Vec3 = Math.abs(center[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = normalize(cross(reference, center));
    const v = cross(center, u);
    const polygon = incident[id];
    polygon.sort((a, b) => Math.atan2(dot(corners[a], v), dot(corners[a], u)) - Math.atan2(dot(corners[b], v), dot(corners[b], u)));
    return { vertices: polygon.map((corner) => corners[corner]), center, neighbors: [...neighbors[id]].sort((a, b) => a - b) };
  });
}

/** Outward-wound spherical dual: twelve pentagons and eighty hexagons. */
export const faces = buildFaces();

function isFace(face: number): boolean {
  return Number.isInteger(face) && face >= 0 && face < FACE_COUNT;
}

export function status(puzzle: Puzzle, opened: readonly number[]): 'playing' | 'won' | 'lost' {
  const unique = new Set(opened);
  if (puzzle.mines.some((mine) => unique.has(mine))) return 'lost';
  let safe = 0;
  for (const face of unique) if (isFace(face)) safe++;
  return safe === FACE_COUNT - puzzle.mines.length ? 'won' : 'playing';
}

/** Append a click and its zero flood, preserving the chronological opened prefix. */
export function reveal(puzzle: Puzzle, opened: readonly number[], flagged: readonly number[], face: number): number[] {
  const result = [...opened];
  if (!isFace(face) || opened.includes(face) || flagged.includes(face) || status(puzzle, opened) !== 'playing') return result;
  const visited = new Uint8Array(FACE_COUNT);
  const blocked = new Uint8Array(FACE_COUNT);
  for (const id of opened) visited[id] = 1;
  for (const id of flagged) blocked[id] = 1;
  result.push(face);
  visited[face] = 1;
  if (puzzle.mines.includes(face)) return result;
  for (let cursor = opened.length; cursor < result.length; cursor++) {
    const current = result[cursor];
    if (puzzle.clues[current] !== 0) continue;
    for (const neighbor of faces[current].neighbors) {
      if (visited[neighbor] || blocked[neighbor]) continue;
      visited[neighbor] = 1;
      result.push(neighbor);
    }
  }
  return result;
}

/**
 * Generator v1: UTF-16LE FNV-1a, opening-face salt, nonzero xorshift32,
 * partial Fisher-Yates. Classic random layouts; no deduction filtering.
 * Nothing opens until the player reveals a face. A supplied opening is safe.
 */
export function generate(seed: string, openingFace: number | null = null): Puzzle {
  if (openingFace !== null && !isFace(openingFace)) throw new RangeError('Invalid opening face');
  let state = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    const unit = seed.charCodeAt(index);
    state = Math.imul(state ^ (unit & 255), 16777619) >>> 0;
    state = Math.imul(state ^ (unit >>> 8), 16777619) >>> 0;
  }
  state = Math.imul(state ^ ((openingFace ?? -1) + 2), 16777619) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  const pool: number[] = [];
  for (let id = 0; id < FACE_COUNT; id++) if (id !== openingFace) pool.push(id);
  for (let index = 0; index < MINE_COUNT; index++) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    const selected = index + (state >>> 0) % (pool.length - index);
    [pool[index], pool[selected]] = [pool[selected], pool[index]];
  }
  const mines = pool.slice(0, MINE_COUNT).sort((a, b) => a - b);
  const occupied = new Uint8Array(FACE_COUNT);
  for (const mine of mines) occupied[mine] = 1;
  return {
    mines,
    clues: faces.map((face) => face.neighbors.reduce((sum, neighbor) => sum + occupied[neighbor], 0)),
    initial: []
  };
}

/** Validate the snapshot against its exact seed and saved opening-face layout. */
export function validateSave(value: unknown, seed: string): Save | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.version !== 1 || !Array.isArray(record.opened) || !Array.isArray(record.flagged)) return null;
  const openingFace = record.openingFace;
  if (openingFace !== null && (typeof openingFace !== 'number' || !isFace(openingFace))) return null;
  if (record.elapsedMs !== undefined && record.elapsedMs !== null &&
    (typeof record.elapsedMs !== 'number' || !Number.isSafeInteger(record.elapsedMs) || record.elapsedMs < 0)) return null;
  const opened = record.opened as unknown[];
  const flagged = record.flagged as unknown[];
  if (opened.length > FACE_COUNT || flagged.length > MINE_COUNT || (openingFace === null && opened.length !== 0)) return null;
  for (const face of opened) if (typeof face !== 'number' || !isFace(face)) return null;
  for (const face of flagged) if (typeof face !== 'number' || !isFace(face)) return null;
  const openedFaces = new Set(opened as number[]);
  if (openedFaces.size !== opened.length || new Set(flagged).size !== flagged.length || flagged.some((face) => openedFaces.has(face as number))) return null;
  const puzzle = generate(seed, openingFace);
  const revealedMines = puzzle.mines.filter((mine) => openedFaces.has(mine));
  if (revealedMines.length) {
    if (revealedMines.length !== 1 || opened[opened.length - 1] !== revealedMines[0]) return null;
    if (opened.length - 1 === FACE_COUNT - MINE_COUNT) return null;
  }
  // Flags can block a zero flood and later be removed; flood closure is not required.
  return value as Save;
}
