export interface PuzzleIdentity {
  gameId: string;
  mode: 'daily' | 'seed';
  seed: string;
  date?: string;
  generatorVersion: 1 | 2;
  /** Buckyball's pinned first-reveal layout; absent on fresh puzzles. */
  openingFace?: number;
}

export function puzzleKey(identity: PuzzleIdentity): string {
  const parts: (string | number | null)[] = [identity.gameId, identity.mode, identity.date ?? null, identity.seed, identity.generatorVersion];
  if (identity.gameId === 'buckyball' && identity.openingFace !== undefined) parts.push(identity.openingFace);
  return JSON.stringify(parts);
}

export function puzzleUrl(identity: PuzzleIdentity, origin: string): string {
  const path = identity.gameId === 'sunmoon' ? '/games/catdog/' :
    identity.gameId === 'thread' ? '/games/ribbon/' : '/games/' + identity.gameId + '/';
  const url = new URL(path, origin);
  if (identity.mode === 'daily') url.searchParams.set('date', identity.date!);
  else url.searchParams.set('seed', identity.seed);
  url.searchParams.set('v', String(identity.generatorVersion));
  if (identity.gameId === 'buckyball' && identity.openingFace !== undefined) url.searchParams.set('opening', String(identity.openingFace));
  return url.href;
}
