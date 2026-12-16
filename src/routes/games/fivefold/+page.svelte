<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { localDate, dailyIdentity, resolvePuzzle } from '#lib/platform/daily.js';
  import { puzzleKey, puzzleUrl, type PuzzleIdentity } from '#lib/platform/types.js';
  import GameHeader, { type GameInstance, type GameView } from '#lib/platform/GameHeader.svelte';
  import { rememberPuzzle } from '#lib/platform/lastPuzzle.js';
  import { games } from '#lib/catalog.js';

  const game = games.find((game) => game.id === 'fivefold')!;

  let Game = $state<GameView | null>(null);
  let instance = $state.raw<GameInstance>();
  let identity = $state<PuzzleIdentity | null>(null);
  let ready = $state(false);
  let error = $state<string | null>(null);
  let loadError = $state(false);
  let today = $state('');
  let newDay = $state(false);

  $effect(() => {
    const url = page.url;
    if (!ready) return;
    const resolved = resolvePuzzle('fivefold', new URL(url.href));
    identity = resolved.identity;
    error = resolved.error;
    newDay = false;
    if (resolved.identity) {
      rememberPuzzle(resolved.identity, location.origin);
    }
  });

  onMount(() => {
    let alive = true;
    today = localDate();
    ready = true;
    import('#lib/games/fivefold/Fivefold.svelte')
      .then((module) => { if (alive) Game = module.default; })
      .catch(() => { if (alive) loadError = true; });
    const refreshDate = () => {
      const current = localDate();
      if (current !== today) { today = current; newDay = true; }
    };
    const interval = window.setInterval(refreshDate, 30_000);
    window.addEventListener('focus', refreshDate);
    const onVisibility = () => { if (document.visibilityState === 'visible') refreshDate(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false; clearInterval(interval); window.removeEventListener('focus', refreshDate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });

</script>

<svelte:head>
  <title>Fivefold — Pocket Games</title>
  <meta name="description" content="Guess the five-letter word in six tries. Daily and seeded puzzles." />
</svelte:head>

<main id="main" class="game-page" tabindex="-1">
  <div class="game-column">
    <GameHeader {game} {identity} children={instance?.instructions} />
    {#if newDay}
      <div class="notice rollover" role="status">
        A new daily is available. Your current board stays here.
        <a href={puzzleUrl(dailyIdentity('fivefold', today), location.origin)}>Play the new daily</a>
      </div>
    {/if}
    {#if error}
      <div class="notice" role="alert">{error} <a href="/games/fivefold/">Open today’s puzzle</a></div>
    {:else if loadError}
      <div class="notice" role="alert">
        The game could not be downloaded. Check your connection, then
        <button class="text-link" onclick={() => location.reload()}>reload the page</button>.
      </div>
    {:else if identity && Game}
      {#key puzzleKey(identity)}<Game bind:this={instance} {identity} />{/key}
    {:else}
      <p class="loading" role="status">Loading…</p>
    {/if}
    <noscript><p class="notice">Find the five-letter word in six guesses. Clues show letters in the right spot, the wrong spot, or with no match. Enable JavaScript to generate and play the puzzle.</p></noscript>
  </div>

</main>
