<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { games } from '#lib/catalog.js';
  import { dailyIdentity, localDate, resolvePuzzle } from '#lib/platform/daily.js';
  import GameHeader, { type GameInstance, type GameView } from '#lib/platform/GameHeader.svelte';
  import { rememberPuzzle } from '#lib/platform/lastPuzzle.js';
  import { puzzleKey, puzzleUrl, type PuzzleIdentity } from '#lib/platform/types.js';
  import { loadGame } from './loadGame.js';

  let { gameId, description, noScript }: {
    gameId: (typeof games)[number]['id'];
    description?: string;
    noScript: string;
  } = $props();
  const game = $derived(games.find(entry => entry.id === gameId)!);
  let Game = $state.raw<GameView | null>(null);
  let instance = $state.raw<GameInstance>();
  let identity = $state<PuzzleIdentity | null>(null);
  let error = $state<string | null>(null);
  let loadError = $state(false);
  let showLoading = $state(false);
  let today = $state('');
  let newDay = $state(false);

  $effect(() => {
    const resolved = resolvePuzzle(gameId, new URL(page.url.href));
    identity = resolved.identity;
    error = resolved.error;
    newDay = false;
    if (resolved.identity) rememberPuzzle(resolved.identity, location.origin);
  });

  onMount(() => {
    let alive = true;
    const loadingTimer = window.setTimeout(() => { showLoading = true; }, 150);
    // Direct visits start here; catalog navigation has already started this import.
    loadGame(gameId).then(view => {
      if (!alive) return;
      clearTimeout(loadingTimer);
      Game = view;
      loadError = !view;
    });

    today = localDate();
    const refreshDate = () => {
      const current = localDate();
      if (current !== today) { today = current; newDay = true; }
    };
    const onVisibility = () => { if (document.visibilityState === 'visible') refreshDate(); };
    const interval = window.setInterval(refreshDate, 30_000);
    window.addEventListener('focus', refreshDate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      clearTimeout(loadingTimer);
      clearInterval(interval);
      window.removeEventListener('focus', refreshDate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });
</script>

<svelte:head>
  <title>{game.title} — Pocket Games</title>
  <meta name="description" content={description ?? game.description} />
</svelte:head>

<main id="main" class="game-page" tabindex="-1">
  <div class="game-column">
    <GameHeader {game} {identity} children={instance?.instructions} />
    {#if newDay}
      <div class="notice" role="status">
        A new daily is available. Your current board stays here.
        <a href={puzzleUrl(dailyIdentity(gameId, today), location.origin)}>Play the new daily</a>
      </div>
    {/if}
    {#if error}
      <div class="notice" role="alert">{error} <a href={game.href}>Open today’s puzzle</a></div>
    {:else if loadError}
      <div class="notice" role="alert">
        The game could not be downloaded. Check your connection, then
        <button class="text-link" onclick={() => location.reload()}>reload the page</button>.
      </div>
    {:else if identity && Game}
      <!-- Keep the outgoing game's save target fixed through its unmount cleanup. -->
      {#each [identity] as puzzle (puzzleKey(puzzle))}
        <Game bind:this={instance} identity={puzzle} />
      {/each}
    {:else if showLoading}
      <p class="loading" role="status">Loading…</p>
    {/if}
    <noscript><p class="notice">{noScript}</p></noscript>
  </div>
</main>
