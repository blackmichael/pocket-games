<script lang="ts">
  import { onMount } from 'svelte';
  import GameHelp from '#lib/platform/GameHelp.svelte';
  import ResultDialog from '#lib/platform/ResultDialog.svelte';
  import { loadSave, saveSave } from '#lib/platform/storage.js';
  import { puzzleKey, puzzleUrl, type PuzzleIdentity } from '#lib/platform/types.js';
  import { shareResult, supportsNativeShare } from '#lib/platform/share.js';
  import { faces, generate, reveal, status, validateSave } from './engine.js';
  import { createBallView, type BallFaceState, type BallView } from './model.js';
  import ResultBall from './ResultBall.svelte';
  import ExplodingMine from './ExplodingMine.svelte';
  import BuckyballHelp from './BuckyballHelp.svelte';

  let { identity }: { identity: PuzzleIdentity } = $props();
  let openingFace = $state<number | null>(null);
  const puzzle = $derived(generate(identity.seed, openingFace));
  const safeCount = $derived(faces.length - puzzle.mines.length);
  let opened = $state<number[]>([]);
  let flagged = $state<number[]>([]);
  let ready = $state(false);
  let selected = $state(0);
  let elapsedMs = $state<number | null>(0);
  let accumulatedMs = 0;
  let startedAt = 0;
  let clockStarted = false;
  let hasPlayed = false;
  let pageSuspended = false;
  let timerHandle: number | undefined;
  const elapsedText = $derived(elapsedMs === null ? 'Not recorded' : formatElapsed(elapsedMs));
  type Rotation = readonly [number, number, number, number];
  let orientation = $state<Rotation>([0, 0, 0, 1]);
  let warning = $state<string | null>(null);
  let message = $state('Reveal a face to begin. Your first reveal is safe.');
  let resultOpen = $state(false);
  let nativeShare = $state(false);
  let sharing = $state(false);
  let manual = $state('');
  let shareMessage = $state('');
  let copied = $state(false);
  let globe = $state<HTMLDivElement | null>(null);
  let canvas: HTMLCanvasElement;
  let labelLayer: HTMLDivElement;
  let modelView: BallView | null = null;
  let renderWarning = $state<string | null>(null);
  let dragging = $state(false);
  let reducedMotion = false;
  let gesture: {
    pointerId: number; x: number; y: number; lastX: number; lastY: number;
    lastTime: number; radiansPerPixel: number; face: number | null; moved: boolean;
    pointerX: number; pointerY: number;
  } | null = null;
  let animationFrame: number | undefined;
  let previousFrame = 0;
  let pendingX = 0;
  let pendingY = 0;
  let velocityX = 0;
  let velocityY = 0;
  let coasting = false;
  let holdTimer: number | undefined;
  let touchContext = false;
  const outcome = $derived(status(puzzle, opened));
  const neighbors = $derived(faces[selected].neighbors);
  function formatElapsed(milliseconds: number): string {
    const seconds = Math.floor(milliseconds / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }
  function updateElapsed() {
    if (!clockStarted || pageSuspended || elapsedMs === null) return;
    elapsedMs = Math.min(Number.MAX_SAFE_INTEGER, Math.floor(accumulatedMs + Math.max(0, performance.now() - startedAt)));
  }
  function startClock() {
    hasPlayed = true;
    if (clockStarted || pageSuspended || elapsedMs === null) return;
    accumulatedMs = elapsedMs;
    startedAt = performance.now();
    clockStarted = true;
    timerHandle = window.setInterval(updateElapsed, 250);
  }
  function stopClock() {
    if (timerHandle !== undefined) window.clearInterval(timerHandle);
    timerHandle = undefined;
  }
  function turn(horizontal: number, vertical: number) {
    const angle = Math.hypot(horizontal, vertical);
    if (!angle) return;
    // Compose in camera space so dragging right stays right even at the poles.
    const scale = Math.sin(angle / 2) / angle;
    const ix = vertical * scale, iy = horizontal * scale, iw = Math.cos(angle / 2);
    const [x, y, z, w] = orientation;
    const next: Rotation = [iw * x + ix * w + iy * z, iw * y - ix * z + iy * w, iw * z + ix * y - iy * x, iw * w - ix * x - iy * y];
    const length = Math.hypot(...next);
    orientation = [next[0] / length, next[1] / length, next[2] / length, next[3] / length];
    modelView?.setOrientation(orientation);
  }
  function selectFace(id: number, front = false) {
    cancelGesture();
    selected = id;
    if (front) {
      const center = faces[id].center;
      const radius = Math.hypot(...center);
      const x = center[0] / radius, y = center[1] / radius, z = center[2] / radius;
      const length = Math.hypot(y, -x, 1 + z);
      orientation = length < 1e-8 ? [1, 0, 0, 0] : [y / length, -x / length, 0, (1 + z) / length];
      modelView?.setOrientation(orientation);
    }
  }
  function flushMotion() {
    turn(pendingX, pendingY);
    pendingX = 0; pendingY = 0;
  }
  function stopMotion() {
    if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame);
    animationFrame = undefined;
    flushMotion();
    velocityX = 0; velocityY = 0; previousFrame = 0; coasting = false;
  }
  function requestMotion() {
    if (animationFrame === undefined) animationFrame = window.requestAnimationFrame(animate);
  }
  function animate(now: number) {
    animationFrame = undefined;
    const elapsed = previousFrame ? Math.min(32, Math.max(0, now - previousFrame)) : 16;
    previousFrame = now;
    flushMotion();
    if (!coasting || gesture) return;
    const decay = Math.exp(-elapsed / 180);
    // Integrate the decay, rather than making momentum depend on frame rate.
    turn(velocityX * 180 * (1 - decay), velocityY * 180 * (1 - decay));
    velocityX *= decay; velocityY *= decay;
    if (Math.hypot(velocityX, velocityY) < 0.00004) { coasting = false; previousFrame = 0; }
    else requestMotion();
  }
  function faceAt(clientX: number, clientY: number): number | null {
    return modelView?.pick(clientX, clientY) ?? null;
  }
  function frontFace(): number | null {
    if (!globe) return null;
    const bounds = globe.getBoundingClientRect();
    return faceAt(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
  }
  function clearHold() {
    if (holdTimer !== undefined) window.clearTimeout(holdTimer);
    holdTimer = undefined;
  }
  function cancelGesture() {
    clearHold();
    const pointerId = gesture?.pointerId;
    gesture = null;
    dragging = false;
    stopMotion();
    if (pointerId !== undefined && globe?.hasPointerCapture(pointerId)) globe.releasePointerCapture(pointerId);
  }
  function beginGesture(event: PointerEvent) {
    touchContext = event.pointerType === 'touch' || event.pointerType === 'pen';
    // A second finger belongs to native pinch zoom, not another rotation.
    if (!event.isPrimary) { cancelGesture(); return; }
    if (!ready || !globe || event.ctrlKey || event.metaKey || event.altKey || gesture) return;
    if (event.button === 2) { stopMotion(); return; }
    if (event.button !== 0) return;
    const width = globe.getBoundingClientRect().width;
    if (!width) return;
    stopMotion();
    gesture = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      lastX: event.clientX, lastY: event.clientY, lastTime: event.timeStamp,
      radiansPerPixel: Math.PI / width, face: faceAt(event.clientX, event.clientY), moved: false,
      pointerX: event.clientX, pointerY: event.clientY
    };
    globe.setPointerCapture(event.pointerId);
    const press = gesture;
    if (outcome === 'playing' && press.face !== null && !opened.includes(press.face)) {
      holdTimer = window.setTimeout(() => {
        holdTimer = undefined;
        if (gesture !== press || press.moved || press.face === null || faceAt(press.pointerX, press.pointerY) !== press.face) return;
        selectFace(press.face);
        flagFace();
      }, 450);
    }
  }
  function moveGesture(event: PointerEvent) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    gesture.pointerX = event.clientX; gesture.pointerY = event.clientY;
    const samples = event.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length ? samples : [event]) {
      if (Math.hypot(sample.clientX - gesture.x, sample.clientY - gesture.y) > 5) gesture.moved = true;
      if (gesture.moved) clearHold();
      if (!gesture.moved) continue;
      const dx = (sample.clientX - gesture.lastX) * gesture.radiansPerPixel;
      const dy = (sample.clientY - gesture.lastY) * gesture.radiansPerPixel;
      if (!dx && !dy) continue;
      const elapsed = Math.max(1, sample.timeStamp - gesture.lastTime);
      const blend = 1 - Math.exp(-elapsed / 35);
      velocityX += (Math.max(-0.012, Math.min(0.012, dx / elapsed)) - velocityX) * blend;
      velocityY += (Math.max(-0.012, Math.min(0.012, dy / elapsed)) - velocityY) * blend;
      pendingX += dx; pendingY += dy;
      gesture.lastX = sample.clientX; gesture.lastY = sample.clientY; gesture.lastTime = sample.timeStamp;
      dragging = true;
      requestMotion();
    }
  }
  function endGesture(event: PointerEvent) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    clearHold();
    moveGesture(event);
    const finished = gesture;
    const face = faceAt(event.clientX, event.clientY);
    gesture = null;
    dragging = false;
    if (globe?.hasPointerCapture(event.pointerId)) globe.releasePointerCapture(event.pointerId);
    // A drag, even away and back, must never select or open a face.
    if (!finished.moved) {
      stopMotion();
      if (finished.face !== null && finished.face === face) {
        selectFace(face);
        openFace();
      }
    } else if (!reducedMotion && event.timeStamp - finished.lastTime < 80 && Math.hypot(velocityX, velocityY) >= 0.00004) {
      coasting = true;
      previousFrame = 0;
      requestMotion();
    } else stopMotion();
  }
  function contextFlag(event: MouseEvent) {
    if (!ready || outcome !== 'playing' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const face = faceAt(event.clientX, event.clientY);
    if (face === null) return;
    event.preventDefault();
    // Touch callouts can follow a completed hold. Never toggle its flag twice,
    // or turn a right-click during an active drag into a board move.
    if (touchContext || gesture || event.button !== 2) return;
    cancelGesture();
    selectFace(face);
    flagFace();
  }
  function label(id: number) {
    const state = opened.includes(id) ? (puzzle.mines.includes(id) ? 'mine' : `${puzzle.clues[id]} neighboring mine${puzzle.clues[id] === 1 ? '' : 's'}`) : flagged.includes(id) ? 'flagged' : outcome === 'lost' && puzzle.mines.includes(id) ? 'mine' : 'covered';
    return `Face ${id + 1}, ${faces[id].vertices.length === 5 ? 'pentagon' : 'hexagon'}, ${state}`;
  }
  onMount(() => {
    openingFace = identity.openingFace ?? null;
    const restored = loadSave(puzzleKey(identity), (value) => {
      const save = validateSave(value, identity.seed);
      return save && (identity.openingFace === undefined || save.openingFace === identity.openingFace) ? save : null;
    });
    if (restored.value) openingFace = restored.value.openingFace;
    opened = restored.value?.opened ?? [];
    flagged = restored.value?.flagged ?? [];
    warning = restored.warning;
    elapsedMs = restored.value ? restored.value.elapsedMs ?? null : 0;
    hasPlayed = restored.value !== null;
    message = opened.length > 0 ? 'Your saved game is ready.' : identity.openingFace === undefined
      ? 'Reveal a face to begin. Your first reveal is safe.'
      : 'The original safe opening faces you. Other faces may contain mines.';
    nativeShare = supportsNativeShare();
    try {
      modelView = createBallView(canvas, labelLayer, {
        onContextLost() {
          cancelGesture();
          renderWarning = 'The 3D view was interrupted. Play will resume when it recovers. Your progress is preserved.';
        },
        onContextRestored() {
          renderWarning = null;
          modelView?.setOrientation(orientation);
        }
      });
    } catch {
      renderWarning = 'The 3D view is unavailable. Enable WebGL and reload, or try a WebGL-capable browser. Your saved progress is unchanged.';
    }
    selectFace(openingFace ?? 0, true);
    ready = true;
    if (hasPlayed && outcome === 'playing' && elapsedMs !== null) startClock();
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => {
      reducedMotion = motionPreference.matches;
      if (reducedMotion) stopMotion();
    };
    updateMotion();
    motionPreference.addEventListener('change', updateMotion);
    const onHidden = () => { if (document.visibilityState === 'hidden') persist(); };
    const onPageHide = () => {
      cancelGesture();
      if (pageSuspended) return;
      persist();
      accumulatedMs = elapsedMs ?? 0;
      pageSuspended = true;
      stopClock();
    };
    const onPageShow = () => {
      if (!pageSuspended) return;
      pageSuspended = false;
      startedAt = performance.now();
      if (clockStarted && elapsedMs !== null) timerHandle = window.setInterval(updateElapsed, 250);
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('blur', cancelGesture);
    return () => {
      if (!pageSuspended) persist();
      ready = false;
      stopClock();
      cancelGesture();
      modelView?.dispose();
      modelView = null;
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('blur', cancelGesture);
      motionPreference.removeEventListener('change', updateMotion);
    };
  });
  $effect(() => {
    if (!ready) return;
    const states: BallFaceState[] = faces.map((_, id) =>
      outcome === 'lost' && puzzle.mines.includes(id) ? 'mine' :
      opened.includes(id) ? puzzle.clues[id] :
      flagged.includes(id) ? 'flagged' : 'covered'
    );
    modelView?.setFaces(states);
  });
  $effect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => { copied = false; }, 4000);
    return () => window.clearTimeout(timer);
  });
  function persist() {
    if (!ready || !hasPlayed) return;
    updateElapsed();
    warning = saveSave(puzzleKey(identity), { version: 1, openingFace, opened, flagged, elapsedMs });
  }
  function openFace() {
    cancelGesture();
    if (!ready || outcome !== 'playing') return;
    if (flagged.includes(selected)) { message = 'Remove this flag before revealing the face.'; return; }
    if (opened.includes(selected)) { message = 'That face is already open.'; return; }
    startClock();
    updateElapsed();
    if (openingFace === null) openingFace = selected;
    opened = reveal(puzzle, opened, flagged, selected);
    const next = status(puzzle, opened);
    message = next === 'won' ? `All ${safeCount} safe faces revealed.` : next === 'lost' ? 'You found a mine.' : '';
    if (next !== 'playing') {
      stopClock();
      clockStarted = false;
      resultOpen = true;
    }
    persist();
  }
  function flagFace() {
    cancelGesture();
    if (!ready || outcome !== 'playing') return;
    if (opened.includes(selected)) { message = 'An open face cannot be flagged.'; return; }
    if (!flagged.includes(selected) && flagged.length >= puzzle.mines.length) { message = `All ${puzzle.mines.length} flags are placed. Remove a flag to move it.`; return; }
    startClock();
    flagged = flagged.includes(selected) ? flagged.filter((id) => id !== selected) : [...flagged, selected];
    message = identity.openingFace !== undefined && opened.length === 0
      ? 'The original safe opening faces you. Other faces may contain mines.' : '';
    persist();
  }
  function boardKey(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (!['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'pageup', 'pagedown', 'enter', ' ', 'f'].includes(key)) return;
    event.preventDefault();
    if (event.repeat && ['enter', ' ', 'f'].includes(key)) return;
    cancelGesture();
    if (key === 'pageup' || key === 'pagedown') {
      selectFace((selected + (key === 'pagedown' ? 1 : faces.length - 1)) % faces.length, true);
      return;
    }
    if (event.key === 'ArrowLeft') turn(-Math.PI / 8, 0);
    else if (event.key === 'ArrowRight') turn(Math.PI / 8, 0);
    else if (event.key === 'ArrowUp') turn(0, -Math.PI / 8);
    else if (event.key === 'ArrowDown') turn(0, Math.PI / 8);
    const face = frontFace();
    if (face !== null) {
      selectFace(face);
      if (key === 'f') flagFace();
      else if (key === 'enter' || key === ' ') openFace();
    }
  }
  function activateModel(event: MouseEvent) {
    // Pointer gestures already act on release. This is activation from assistive
    // technology; never replay a compatibility click after dragging or holding.
    if (event.detail !== 0 || (event instanceof PointerEvent && event.pointerType)) return;
    cancelGesture();
    const face = frontFace();
    if (face !== null) { selectFace(face); openFace(); }
  }
  async function share() {
    sharing = true; copied = false; manual = ''; shareMessage = '';
    const text = `Buckyball — ${outcome === 'won' ? 'cleared' : 'mine found'}\nTime: ${elapsedText}\n${identity.mode === 'daily' ? identity.date : 'Seeded puzzle'}`;
    const url = puzzleUrl({ ...identity, ...(openingFace === null ? {} : { openingFace }) }, location.origin);
    try { copied = await shareResult({ title: 'Buckyball — Pocket Games', text, url }) === 'copied'; }
    catch { manual = `${text}\n\n${url}`; shareMessage = 'Clipboard access is unavailable. Select and copy the result below.'; }
    finally { sharing = false; }
  }
</script>

<section class="buckyball" aria-label="Buckyball game">
  {#if warning}<p class="notice" role="status">{warning}</p>{/if}
  <div class="game-meta">
    <div class="game-status" role="status" aria-live="polite" aria-atomic="true">
      {#if outcome !== 'playing'}
        <button class="text-link result-trigger" type="button" onclick={() => resultOpen = true} aria-haspopup="dialog" aria-controls="buckyball-result">View result</button>
      {:else}
        <span>{opened.length}/{safeCount} safe</span>
        <span>{flagged.length}/{puzzle.mines.length} flags</span>
      {/if}
    </div>
    <GameHelp game="Buckyball">
      <BuckyballHelp {safeCount} mineCount={puzzle.mines.length} shared={identity.openingFace !== undefined} />
    </GameHelp>
    <span class="timer" role="timer" aria-label="Elapsed time" aria-live="off">Time {#if elapsedMs === null}<span aria-label="Not recorded">—</span>{:else}<time datetime="PT{Math.floor(elapsedMs / 1000)}S">{elapsedText}</time>{/if}</span>
  </div>
  {#if renderWarning}<p class="notice" role="status">{renderWarning}</p>{/if}
  <div class="globe" role="group" aria-label="Drag to rotate the buckyball" class:dragging class:unavailable={renderWarning !== null} bind:this={globe} onpointerdown={beginGesture} onpointermove={moveGesture} onpointerup={endGesture} onpointercancel={cancelGesture} onlostpointercapture={(event) => { if (event.pointerId === gesture?.pointerId) cancelGesture(); }}>
    <canvas bind:this={canvas} role="button" tabindex="0" aria-describedby="buckyball-face" aria-label="Buckyball model. Drag to rotate; tap to reveal; hold or right-click to flag. Arrow keys rotate; Page Up and Page Down inspect cells; Enter reveals; F flags." onclick={activateModel} onkeydown={boardKey} onblur={cancelGesture} oncontextmenu={contextFlag}>WebGL is required to play the 3D model.</canvas>
    <div class="model-labels" bind:this={labelLayer} aria-hidden="true"></div>
  </div>
  {#if !renderWarning}<p class="gesture-help">Tap: reveal · Hold: flag · Drag: rotate</p>{/if}
  <div id="buckyball-face" class="selection sr-only" aria-live="polite">
    <strong>{label(selected)}</strong>
    <span>Edge neighbors: {neighbors.map((id) => id + 1).join(', ')}</span>
  </div>
  <p class="feedback" class:sr-only={outcome !== 'playing'} role="status">{message}</p>
  {#if outcome !== 'playing'}
    <ResultDialog id="buckyball-result" headingId="buckyball-result-heading" bind:open={resultOpen}>
      <div class="result-symbol" aria-hidden="true">
        {#if outcome === 'won'}
          <ResultBall {puzzle} />
        {:else}
          <ExplodingMine />
        {/if}
      </div>
      <h2 id="buckyball-result-heading">{outcome === 'won' ? 'Buckyball cleared!' : 'You found a mine'}</h2>
      <p>{outcome === 'won' ? `All ${safeCount} safe faces are open.` : 'The mines are now visible. Choose New seed for another puzzle.'}</p>
      <p>Time: <strong>{elapsedText}</strong></p>
      <button class="button" onclick={share} disabled={sharing}>{nativeShare ? 'Share' : 'Copy'}</button>
      <p role="status">{shareMessage}</p>
      {#if manual}<label for="buckyball-share">Your shareable result</label><textarea id="buckyball-share" readonly rows="5" value={manual} onclick={(event) => event.currentTarget.select()}></textarea>{/if}
      <div class="copy-toast" role="status">{copied ? 'Result copied.' : ''}</div>
    </ResultDialog>
  {/if}
</section>

<style>
  .game-meta { display:grid; grid-template-columns:minmax(0, 1fr) auto minmax(0, 1fr); align-items:center; gap:8px; margin-bottom:12px; font-size:.85rem; font-weight:650; text-align:left; }
  .game-status { display:flex; flex-direction:column; align-items:flex-start; gap:2px; min-width:0; }
  .game-status > span { white-space:nowrap; }
  .timer { display:flex; justify-self:end; gap:4px; color:var(--muted); white-space:nowrap; }
  time { color:var(--ink); font-variant-numeric:tabular-nums; min-width:4ch; }
  .globe { position:relative; max-width:380px; margin:4px auto 0; touch-action:pinch-zoom; user-select:none; -webkit-user-select:none; cursor:grab; }
  .globe.dragging { cursor:grabbing; }
  .globe.unavailable { display:none; }
  canvas { display:block; width:100%; height:auto; aspect-ratio:1; cursor:inherit; -webkit-touch-callout:none; }
  .model-labels { position:absolute; inset:0; pointer-events:none; color:var(--ink); font-size:var(--ball-label-size); font-weight:750; line-height:1; }
  .gesture-help { text-align:center; color:var(--muted); font-size:.8rem; margin:0 0 16px; }
  .feedback { font-size:.85rem; line-height:1.5; margin:10px 0; }
  .feedback:empty { margin:0; }
  textarea { width:100%; font-size:16px; margin-top:8px; }
  .result-symbol { width:80px; height:80px; margin:4px auto 12px; color:var(--accent); }
  .copy-toast { min-height:24px; margin-top:8px; font-size:.85rem; }
  .result-trigger { margin:0; }
</style>
