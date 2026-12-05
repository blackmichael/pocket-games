<script lang="ts">
  import { MINE_CORE, MINE_DIAGONALS } from './mine-art.js';

  let { safeCount, mineCount, shared }: { safeCount: number; mineCount: number; shared: boolean } = $props();
</script>

<div class="buckyball-help">
  <p>Reveal all <strong>{safeCount} safe cells</strong>; avoid {mineCount} mines. Flags are optional notes, not a win condition.</p>

  <figure class="neighbor-example">
    <svg viewBox="0 0 208 148" aria-hidden="true" focusable="false">
      <g class="example-cells">
        <path d="M80 2 104 16V44L80 58 56 44V16Z" />
        <path d="M128 2 152 16V44L128 58 104 44V16Z" />
        <path d="M56 44 80 58V86L56 100 32 86V58Z" />
        <path d="M152 44 176 58V86L152 100 128 86V58Z" />
        <path d="M80 86 104 100V128L80 142 56 128V100Z" />
        <path d="M128 86 152 100V128L128 142 104 128V100Z" />
      </g>
      <path class="revealed-cell" d="M104 44 128 58V86L104 100 80 86V58Z" />
      <path class="counted-edges" d="M80 58 104 44M128 58V86" />
      <g class="mine" transform="translate(69 19) scale(.92)">
        <path d={MINE_CORE} /><path d={MINE_DIAGONALS} />
      </g>
      <g class="mine" transform="translate(141 61) scale(.92)">
        <path d={MINE_CORE} /><path d={MINE_DIAGONALS} />
      </g>
      <text class="clue" x="104" y="81" text-anchor="middle">2</text>
    </svg>
    <figcaption>This <strong>2</strong> counts two mines across <strong>shared edges</strong>, never corners. Illustrations are examples, not your board.</figcaption>
  </figure>

  <figure class="controls-example">
    <svg viewBox="0 0 270 83" aria-hidden="true" focusable="false">
      <path class="covered-cell" d="M39 9 62 22V48L39 61 16 48V22Z" />
      <path class="pointer" d="m42 36 3 32 7-9 10 8 5-6-10-8 10-4Z" />
      <path class="flag-cell" d="M130 9 153 22V48L130 61 107 48V22Z" />
      <path class="flag" d="M125 48V22l18 7-18 7M119 49h13" />
      <g class="rotation-globe">
        <circle cx="222" cy="36" r="24" />
        <ellipse cx="222" cy="36" rx="11" ry="24" />
        <path d="M198 36h48M203 21q19 12 38 0M203 51q19-12 38 0" />
      </g>
      <path class="rotation-arrow" d="M193 60q27 20 56-3m-1 11 2-12-12 1" />
    </svg>
    <figcaption><strong>Tap</strong> to reveal. <strong>Hold or right-click</strong> to flag; unflag before revealing. <strong>Drag</strong> to rotate.</figcaption>
  </figure>

  <p>
    {#if shared}
      This shared board faces its original safe opening. Other first taps may hit mines.
    {:else}
      A fresh board’s first reveal is safe.
    {/if}
    Later guesses may be necessary.
  </p>
  <p class="save-note">Progress saves on this device. Time starts with your first reveal or flag, includes background time, stops at the result, and excludes time with the page closed.</p>

  <details>
    <summary>Keyboard controls</summary>
    <p>Focus the globe. Arrow keys rotate; Page Up/Down inspect cells. Enter/Space reveal; F toggles a flag.</p>
  </details>
</div>

<style>
  .buckyball-help { min-width: 0; font-weight: 400; }
  figure { margin: 0 0 1rem; }
  svg { display: block; width: 100%; margin-inline: auto; overflow: visible; }
  .neighbor-example svg { max-width: 208px; height: 148px; }
  .controls-example svg { max-width: 270px; height: auto; }
  figcaption { line-height: 1.5; }
  .example-cells { fill: var(--accent-soft); stroke: var(--accent-line); stroke-width: 1.5; stroke-linejoin: round; }
  .revealed-cell { fill: var(--paper); stroke: var(--accent-line); stroke-width: 1.5; }
  .counted-edges { fill: none; stroke: var(--ink); stroke-width: 4; stroke-linecap: round; }
  .mine { fill: var(--ink); }
  .clue { fill: #267044; font-size: 28px; font-weight: 750; }
  .covered-cell { fill: var(--accent); stroke: var(--ink); stroke-width: 1.5; }
  .pointer { fill: var(--paper); stroke: var(--ink); stroke-width: 2; stroke-linejoin: round; }
  .flag-cell { fill: var(--accent-soft); stroke: var(--accent-line); stroke-width: 1.5; }
  .flag { fill: var(--accent); stroke: var(--accent); stroke-width: 2.5; stroke-linejoin: round; }
  .rotation-globe { fill: none; stroke: var(--accent-line); stroke-width: 1.5; }
  .rotation-globe circle { fill: var(--accent-soft); stroke: var(--accent); }
  .rotation-arrow { fill: none; stroke: var(--ink); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .save-note { font-size: .85rem; }
  details { font-size: .85rem; }
  summary { display: list-item; width: fit-content; min-height: 44px; align-content: center; color: var(--accent); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  details p { margin-top: .25rem; }
</style>
