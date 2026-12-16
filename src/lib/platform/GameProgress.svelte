<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children, elapsedMs, elapsedText, resultId, onResult }: {
    children: Snippet;
    elapsedMs?: number | null;
    elapsedText?: string;
    resultId: string;
    onResult?: () => void;
  } = $props();
</script>

<div class="game-meta">
  <div class="score">{@render children()}</div>
  {#if elapsedMs !== undefined}
    <span role="timer" aria-label="Elapsed time" aria-live="off">
      <span class="sr-only">{'Time '}</span>{#if elapsedMs === null}<span aria-label="Not recorded">—</span>{:else}<time datetime="PT{Math.floor(elapsedMs / 1000)}S">{elapsedText}</time>{/if}
    </span>
  {/if}
  {#if onResult}
    <button class="text-link result-trigger" type="button" onclick={onResult} aria-haspopup="dialog" aria-controls={resultId}>View result</button>
  {/if}
</div>

<style>
  .game-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; min-height: 44px; text-align: left; font-size: 1rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .score { flex: 1 1 auto; }
  [role="timer"] { margin-left: auto; }
  .result-trigger { margin-left: auto; min-height: 44px; font-size: .875rem; white-space: nowrap; }
</style>
