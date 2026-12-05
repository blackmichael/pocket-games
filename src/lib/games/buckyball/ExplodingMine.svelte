<script lang="ts">
  import { MINE_CAP, MINE_LEFT, MINE_RIGHT } from './mine-art.js';
</script>

<svg class="exploding-mine" viewBox="0 0 80 80" fill="none" aria-hidden="true" focusable="false">
  <path class="mine-blast" d="m39 47-22-22 16 6-4-25 15 22 11-16-2 23 23-7-15 18 13 9H54l-7 19-10-18-22 5 13-14Z" fill="#ed8b3b" stroke="#a34825" stroke-width="2" stroke-linejoin="miter" />
  <path class="mine-flash" d="m39 31 5 10 10-4-6 12 3 8-10-5-7 9 1-13-8-7 11 1Z" fill="#fff4d6" />
  <g class="mine-piece mine-left"><path d={MINE_LEFT} transform="translate(12 16) scale(2.333333)" fill="var(--ink)" /></g>
  <g class="mine-piece mine-right"><path d={MINE_RIGHT} transform="translate(12 16) scale(2.333333)" fill="var(--ink)" /></g>
  <g class="mine-piece mine-cap"><path d={MINE_CAP} transform="translate(12 16) scale(2.333333)" fill="var(--ink)" /></g>
  <path class="mine-debris" d="m10 16 5 2-2 5-4-3Zm58-3 4 4-5 3-2-4ZM65 65l5 2-2 5-4-4Z" fill="var(--ink)" />
</svg>

<style>
  svg { display:block; width:100%; height:100%; overflow:visible; }
  .mine-blast, .mine-flash, .mine-piece, .mine-debris { transform-origin:40px 44px; }
  .mine-blast, .mine-flash { animation:mine-burst 10s cubic-bezier(.2,.8,.2,1) infinite; }
  .mine-left { transform:translate(-5px,2px) rotate(-11deg); animation:mine-left 10s ease-out infinite; }
  .mine-right { transform:translate(5px,3px) rotate(10deg); animation:mine-right 10s ease-out infinite; }
  .mine-cap { transform:translate(-1px,-6px) rotate(-10deg); animation:mine-cap 10s ease-out infinite; }
  .mine-debris { animation:mine-debris 10s ease-out infinite; }
  @keyframes mine-burst {
    0%, 0.8% { transform:scale(.2); opacity:0; }
    2.2% { transform:scale(1.08); opacity:1; }
    5.5%, 100% { transform:scale(1); opacity:1; }
  }
  @keyframes mine-left {
    0%, 0.8% { transform:translate(0,0) rotate(0); }
    4.3% { transform:translate(-6px,2px) rotate(-13deg); }
    5.5%, 100% { transform:translate(-5px,2px) rotate(-11deg); }
  }
  @keyframes mine-right {
    0%, 0.8% { transform:translate(0,0) rotate(0); }
    4.3% { transform:translate(6px,3px) rotate(12deg); }
    5.5%, 100% { transform:translate(5px,3px) rotate(10deg); }
  }
  @keyframes mine-cap {
    0%, 0.8% { transform:translate(0,0) rotate(0); }
    4.3% { transform:translate(-1px,-7px) rotate(-12deg); }
    5.5%, 100% { transform:translate(-1px,-6px) rotate(-10deg); }
  }
  @keyframes mine-debris {
    0%, 0.8% { transform:scale(.45); opacity:0; }
    2.2% { opacity:1; }
    5.5%, 100% { transform:scale(1); opacity:1; }
  }
  @media(prefers-reduced-motion:reduce) {
    .mine-blast, .mine-flash, .mine-piece, .mine-debris { animation:none; }
  }
</style>
