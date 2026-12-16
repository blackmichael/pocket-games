<script module lang="ts">
  import type { Component, Snippet } from 'svelte';
  import type { PuzzleIdentity } from './types.js';

  export type GameInstance = { instructions: Snippet };
  export type GameView = Component<{ identity: PuzzleIdentity }, GameInstance>;
</script>

<script lang="ts">
  import type { games } from '#lib/catalog.js';
  import { displayDate } from './daily.js';
  import GameHelp from './GameHelp.svelte';
  import PuzzlePicker from './PuzzlePicker.svelte';

  let { identity, game, children }: {
    identity: PuzzleIdentity | null;
    game: (typeof games)[number];
    children?: Snippet;
  } = $props();
</script>

<header>
  <div class="row">
    <h1>{game.title}</h1>
    {#if children}<GameHelp game={game.title}>{@render children()}</GameHelp>{/if}
  </div>
  <p>{game.description}</p>
  <div class="row puzzle">
    {#if identity?.mode === 'daily'}
      <span>Daily · <time datetime={identity.date}>{displayDate(identity.date!)}</time></span>
    {:else if identity}
      <span class="seed" title={identity.seed}>Practice · <bdi>{identity.seed || '(empty)'}</bdi></span>
    {:else}
      <span>Choose a puzzle</span>
    {/if}
    <PuzzlePicker gameId={game.id} {identity} />
  </div>
</header>

<style>
  header { text-align: left; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px; }
  h1 { margin: 0; font-size: 1.5rem; line-height: 1.2; letter-spacing: -.025em; }
  p, .puzzle { color: var(--muted); font-size: .875rem; line-height: 1.45; }
  p { margin: 0; text-wrap: pretty; }
  .puzzle { margin-top: 8px; padding-inline: 12px; border-radius: 8px; background: var(--accent-soft); }
  @media (max-width: 360px) {
    .puzzle { padding-inline: 8px; gap: 6px; font-size: .8125rem; }
  }
  .seed { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  bdi { white-space: pre; }
</style>
