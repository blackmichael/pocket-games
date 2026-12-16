<script lang="ts">
  import { onMount } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import { localDate, dailyIdentity, resolvePuzzle } from '#lib/platform/daily.js';
  import { puzzleKey, puzzleUrl, type PuzzleIdentity } from '#lib/platform/types.js';
  import GameHeader, { type GameInstance, type GameView } from '#lib/platform/GameHeader.svelte';
  import { rememberPuzzle } from '#lib/platform/lastPuzzle.js';
  import { games } from '#lib/catalog.js';

  const game = games.find((game) => game.id === 'thread')!;
  let Game = $state<GameView | null>(null);
  let instance = $state.raw<GameInstance>();
  let identity = $state<PuzzleIdentity | null>(null);
  let error = $state<string | null>(null);
  let loadError = $state(false);
  let today = $state('');
  let newDay = $state(false);
  function syncPuzzle(url: URL) {
    const resolved = resolvePuzzle('thread', url);
    identity = resolved.identity; error = resolved.error; newDay = false;
    if (resolved.identity) {
      rememberPuzzle(resolved.identity, location.origin);
    }
  }
  afterNavigate(({ to }) => { if (to) syncPuzzle(new URL(to.url.href)); });
  onMount(() => {
    let alive = true;
    today = localDate(); syncPuzzle(new URL(location.href));
    import('#lib/games/ribbon/Ribbon.svelte').then((module) => { if (alive) Game = module.default; }).catch(() => { if (alive) loadError = true; });
    const refresh = () => { const current = localDate(); if (current !== today) { today = current; newDay = true; } };
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { alive = false; clearInterval(interval); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', onVisibility); };
  });
</script>

<svelte:head><title>Ribbon — Pocket Games</title><meta name="description" content="Connect numbered checkpoints in order, avoid barriers, and cover every square with one continuous path in this daily logic puzzle." /></svelte:head>
<main id="main" class="game-page" tabindex="-1">
  <div class="game-column">
    <GameHeader {game} {identity} children={instance?.instructions} />
    {#if newDay}<p class="notice">A new daily is available. Your board stays here. <a href={puzzleUrl(dailyIdentity('thread', today), location.origin)}>Play the new daily</a></p>{/if}
    {#if error}<p class="notice" role="alert">{error} <a href="/games/ribbon/">Open today’s puzzle</a></p>{:else if loadError}<p class="notice" role="alert">The game could not be downloaded. <button class="text-link" onclick={() => location.reload()}>Reload</button>.</p>{:else if identity && Game}{#key puzzleKey(identity)}<Game bind:this={instance} {identity} />{/key}{:else}<p role="status">Loading…</p>{/if}
    <noscript><p class="notice">Start at 1, connect checkpoints in order, and fill every square with one continuous path. Move up, down, left, or right without revisiting a square or crossing a thick wall. Enable JavaScript to play.</p></noscript>
  </div>
</main>
