/// <reference types="vite/client" />
import type { games } from '#lib/catalog.js';
import type { GameView } from '#lib/platform/GameHeader.svelte';

type GameId = (typeof games)[number]['id'];

// Keep game CSS out of SvelteKit's prerendered stylesheet dependencies.
const loaders = import.meta.env.SSR ? null : {
  buckyball: () => import('#lib/games/buckyball/Buckyball.svelte'),
  fivefold: () => import('#lib/games/fivefold/Fivefold.svelte'),
  kings: () => import('#lib/games/kings/Kings.svelte'),
  sunmoon: () => import('#lib/games/catdog/Catdog.svelte'),
  wordladder: () => import('#lib/games/wordladder/WordLadder.svelte'),
  thread: () => import('#lib/games/ribbon/Ribbon.svelte')
} satisfies Record<GameId, () => Promise<{ default: GameView }>>;

// Navigation and mount must observe the same download, including CSS preload failures.
const downloads: Partial<Record<GameId, Promise<GameView | null>>> = {};

export function loadGame(id: GameId): Promise<GameView | null> {
  if (!loaders) throw new Error('Game downloads require a browser');
  return downloads[id] ??= loaders[id]().then(module => module.default, () => null);
}
