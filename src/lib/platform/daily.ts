import type { PuzzleIdentity } from './types';

export function localDate(now = new Date()): string {
  return String(now.getFullYear()).padStart(4, '0') + '-' +
    String(now.getMonth() + 1).padStart(2, '0') + '-' +
    String(now.getDate()).padStart(2, '0');
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const parsed = new Date(value + 'T12:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function currentVersion(gameId: string): 1 | 2 {
  return gameId === 'sunmoon' || gameId === 'wordladder' ? 2 : 1;
}

export function dailyIdentity(gameId: string, date: string, generatorVersion: 1 | 2 = currentVersion(gameId)): PuzzleIdentity {
  return { gameId, mode: 'daily', date, generatorVersion,
    seed: JSON.stringify(['daily', gameId, date, 'standard', generatorVersion]) };
}

export function seedIdentity(gameId: string, seed: string, generatorVersion: 1 | 2 = currentVersion(gameId)): PuzzleIdentity {
  return { gameId, mode: 'seed', seed, generatorVersion };
}

export function resolvePuzzle(gameId: string, url: URL, now = new Date()): { identity: PuzzleIdentity | null; error: string | null } {
  const params = url.searchParams;
  if (['date', 'seed', 'v', ...(gameId === 'buckyball' ? ['opening'] : [])].some((key) => params.getAll(key).length > 1))
    return { identity: null, error: 'This puzzle link contains repeated parameters. Open Change puzzle to choose a date or seed.' };
  if (params.has('date') && params.has('seed'))
    return { identity: null, error: 'Choose either a daily date or a custom seed, not both.' };
  const version = params.get('v') ?? String(currentVersion(gameId));
  if (version !== '1' && !((gameId === 'sunmoon' || gameId === 'wordladder') && version === '2'))
    return { identity: null, error: 'This generator version is not available for this game.' };
  const generatorVersion = version === '1' ? 1 : 2;
  let openingFace: number | undefined;
  if (gameId === 'buckyball' && params.has('opening')) {
    const opening = params.get('opening')!;
    if (!/^(0|[1-9]\d?)$/.test(opening) || Number(opening) >= 92)
      return { identity: null, error: 'This shared opening is invalid. Open Change puzzle to choose another puzzle.' };
    openingFace = Number(opening);
  }
  let identity: PuzzleIdentity;
  if (params.has('seed')) identity = seedIdentity(gameId, params.get('seed')!, generatorVersion);
  else {
    const date = params.get('date') ?? localDate(now);
    if (!isCalendarDate(date)) return { identity: null, error: 'That date is not valid. Use a calendar date in YYYY-MM-DD format.' };
    identity = dailyIdentity(gameId, date, generatorVersion);
  }
  if (openingFace !== undefined) identity.openingFace = openingFace;
  return { identity, error: null };
}

export function displayDate(date: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(date + 'T12:00:00Z'));
}
