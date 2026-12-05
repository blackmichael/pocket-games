<script lang="ts">
  import { onMount } from 'svelte';
  import { Quaternion, Vector3 } from 'three';
  import { faces, type Puzzle } from './engine.js';
  import { createBallView, type BallFaceState, type BallView } from './model.js';

  let { puzzle }: { puzzle: Puzzle } = $props();
  const states = $derived.by(() => {
    // Decorative shuffle only; never changes the puzzle or its generator.
    let random = puzzle.mines.reduce((hash, id) => Math.imul(hash ^ id, 16777619) >>> 0, 2166136261) || 1;
    const safe = faces.map((_, id) => id).filter((id) => !puzzle.mines.includes(id));
    const result: BallFaceState[] = faces.map(() => 'open');
    for (let index = 0; index < Math.round(safe.length * 0.38); index++) {
      random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
      const selected = index + (random >>> 0) % (safe.length - index);
      [safe[index], safe[selected]] = [safe[selected], safe[index]];
      result[safe[index]] = 'covered';
    }
    // A few real mine positions are enough to identify an 80px miniature.
    const flagCandidates = [...puzzle.mines];
    for (let index = 0; index < Math.min(5, flagCandidates.length); index++) {
      random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
      const selected = index + (random >>> 0) % (flagCandidates.length - index);
      [flagCandidates[index], flagCandidates[selected]] = [flagCandidates[selected], flagCandidates[index]];
      result[flagCandidates[index]] = 'flagged';
    }
    return result;
  });
  let mounted = $state(false);
  let available = $state(false);
  let canvas: HTMLCanvasElement;
  let labels: HTMLDivElement;

  onMount(() => { mounted = true; });
  $effect(() => {
    if (!mounted) return;
    let view: BallView;
    let frame: number | undefined;
    let previous: number | undefined;
    let elapsed = 0;
    let lost = false;
    const duration = 3200;
    const pause = 10_000 - duration;
    let remainingPause = pause;
    let pauseStarted: number | undefined;
    let repeatTimer: number | undefined;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const axis = new Vector3(0, 1, 0);
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.28);
    const base = new Quaternion().setFromUnitVectors(new Vector3(...faces[states.indexOf('flagged')].center).normalize(), new Vector3(0, 0, 1));
    const turn = new Quaternion();
    const rotation: [number, number, number, number] = [0, 0, 0, 1];
    function draw() {
      const t = elapsed / duration;
      turn.setFromAxisAngle(axis, Math.PI * 2 * t * t * (3 - 2 * t)).premultiply(tilt).multiply(base);
      rotation[0] = turn.x; rotation[1] = turn.y; rotation[2] = turn.z; rotation[3] = turn.w;
      view.setOrientation(rotation);
    }
    function stop() {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if (repeatTimer !== undefined) window.clearTimeout(repeatTimer);
      if (pauseStarted !== undefined) remainingPause = Math.max(0, remainingPause - Math.max(0, performance.now() - pauseStarted));
      repeatTimer = undefined;
      pauseStarted = undefined;
      frame = undefined;
      previous = undefined;
    }
    function schedule() {
      if (lost || motion.matches || document.hidden) return;
      if (elapsed < duration) {
        if (frame === undefined) frame = window.requestAnimationFrame(animate);
      } else if (repeatTimer === undefined) {
        pauseStarted = performance.now();
        repeatTimer = window.setTimeout(() => {
          repeatTimer = undefined;
          pauseStarted = undefined;
          remainingPause = pause;
          elapsed = 0;
          previous = undefined;
          schedule();
        }, remainingPause);
      }
    }
    function animate(now: number) {
      frame = undefined;
      if (previous !== undefined) elapsed = Math.min(duration, elapsed + Math.max(0, now - previous));
      previous = now;
      draw();
      schedule();
    }
    function updateMotion() {
      stop();
      elapsed = motion.matches ? duration : 0;
      remainingPause = pause;
      draw();
      schedule();
    }
    function visibilityChanged() {
      stop();
      schedule();
    }
    try {
      view = createBallView(canvas, labels, {
        onContextLost() { lost = true; available = false; stop(); },
        onContextRestored() { lost = false; available = true; draw(); schedule(); }
      });
    } catch {
      return;
    }
    view.setFaces(states);
    available = true;
    updateMotion();
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      stop();
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', visibilityChanged);
      view.dispose();
      available = false;
    };
  });
</script>

<div class="result-ball" aria-hidden="true">
  {#if !available}
    <svg viewBox="6 6 72 72" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="42" cy="42" r="32" fill="var(--paper)" />
      <path d="m42 25 16 12-6 19H32l-6-19Z" fill="var(--accent-light)" />
      <path d="m42 10 0 15M15 25l11 12M11 51l21 5M29 71l3-15m28 12-8-12m21-15-15-4m2-22-18 10" />
    </svg>
  {/if}
  <canvas bind:this={canvas} class:available></canvas>
  <div class="result-marks" class:available bind:this={labels}></div>
</div>

<style>
  .result-ball { position:relative; width:100%; height:100%; }
  svg, canvas { display:block; width:100%; height:100%; }
  canvas { position:absolute; inset:0; opacity:0; pointer-events:none; }
  .result-marks { position:absolute; inset:0; opacity:0; pointer-events:none; color:var(--ink); font-size:9px; font-weight:750; line-height:1; }
  canvas.available, .result-marks.available { opacity:1; }
</style>
