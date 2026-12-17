// @vitest-environment happy-dom
import { mount, tick, unmount } from 'svelte';
import { SvelteURL } from 'svelte/reactivity';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Buckyball from './Buckyball.svelte';
import GamePage from '../../../routes/games/GamePage.svelte';
import { faces, generate, reveal } from './engine.js';
import { puzzleKey, type PuzzleIdentity } from '#lib/platform/types.js';
import { Vector3, type Scene } from 'three';
import type * as Three from 'three';

const routeUrl = new SvelteURL('https://example.org/games/buckyball/');
vi.mock('$app/state', () => ({ page: { get url() { return routeUrl; } } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('../../../routes/games/loadGame.js', () => ({ loadGame: async () => Buckyball }));

// Only the GPU context is substituted. Meshes, materials, camera projection,
// sphere picking, and the game/gesture logic all use their real implementations.
const gpu = vi.hoisted(() => ({ scene: null as Scene | null, fail: false, renders: 0, disposed: 0 }));
vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof Three>();
  return { ...three, WebGLRenderer: class {
    outputColorSpace = '';
    constructor() { if (gpu.fail) throw new Error('WebGL unavailable'); }
    setClearColor() {}
    setPixelRatio() {}
    setSize() {}
    render(scene: Scene) { gpu.scene = scene; gpu.renders++; scene.updateMatrixWorld(true); }
    dispose() { gpu.disposed++; }
    forceContextLoss() {}
  } };
});

const identity: PuzzleIdentity = { gameId: 'buckyball', mode: 'seed', seed: 'catalog-preview', generatorVersion: 1 };
const puzzle = generate(identity.seed, 0);
const key = 'puzzle-room:save:1:' + puzzleKey(identity);
let component: ReturnType<typeof Buckyball> | undefined;
let target: HTMLElement;
let clock: number;
let frameId: number;
let frames: Map<number, FrameRequestCallback>;
beforeEach(() => {
  gpu.scene = null; gpu.fail = false; gpu.renders = 0; gpu.disposed = 0;
  localStorage.clear();
  target = document.createElement('main'); document.body.append(target);
  clock = 0; frameId = 0; frames = new Map();
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { frames.set(++frameId, callback); return frameId; });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => { frames.delete(id); });
});
afterEach(async () => {
  if (component) await unmount(component);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  target.remove(); localStorage.clear(); vi.restoreAllMocks();
});
async function render(puzzleIdentity: PuzzleIdentity = identity) {
  component = mount(Buckyball, { target, props: { identity: puzzleIdentity } });
  await tick();
  dragSurface();
}
async function select(id: number) {
  const canvas = target.querySelector('canvas')!;
  const current = Number(target.querySelector('.selection strong')!.textContent!.match(/Face (\d+)/)![1]) - 1;
  const distance = (id - current + faces.length) % faces.length;
  if (!distance) {
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
  } else {
    const key = distance <= faces.length / 2 ? 'PageDown' : 'PageUp';
    const steps = Math.min(distance, faces.length - distance);
    for (let step = 0; step < steps; step++) canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }
  await tick();
}
async function action(key: 'f' | 'Enter') {
  target.querySelector('canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  await tick();
}

it('keeps reveals with their original seed when switching puzzles without a page reload', async () => {
  routeUrl.search = '?seed=catalog-preview&v=1';
  const route = mount(GamePage, { target, props: { gameId: 'buckyball', noScript: '' } });
  try {
    await vi.waitFor(() => expect(target.querySelector('canvas')).not.toBeNull());
    dragSurface();
    await select(0);
    await action('Enter');
    const progress = () => target.querySelector('.buckyball [aria-live="polite"]')!.textContent!.trim();
    const original = progress();
    expect(original).toMatch(/^[1-9]/);

    routeUrl.search = '?seed=another-puzzle&v=1';
    await tick();
    expect(progress()).toMatch(/^0\//);
    expect(target.querySelector('.notice')).toBeNull();

    routeUrl.search = '?seed=catalog-preview&v=1';
    await tick();
    expect(progress()).toBe(original);
  } finally {
    await unmount(route);
  }
});

function pointer(type: string, x: number, y: number, options: PointerEventInit = {}) {
  const event = new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, ...options });
  clock += 16;
  Object.defineProperty(event, 'timeStamp', { value: clock });
  return event;
}
function dragSurface() {
  const globe = target.querySelector<HTMLDivElement>('.globe')!;
  const capture = new Set<number>();
  globe.setPointerCapture = (id) => { capture.add(id); };
  globe.hasPointerCapture = (id) => capture.has(id);
  globe.releasePointerCapture = (id) => { capture.delete(id); };
  vi.spyOn(globe, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 300));
  const face = target.querySelector<HTMLCanvasElement>('canvas')!;
  vi.spyOn(face, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 300));
  return { globe, face };
}
function boardGeometry() {
  return gpu.scene!.getObjectByName('buckyball')!.quaternion.toArray().join(',');
}
function facePosition(id: number): [number, number] {
  const point = new Vector3(...faces[id].center).normalize().applyQuaternion(gpu.scene!.getObjectByName('buckyball')!.quaternion);
  return [(point.x / 1.12 + 1) * 150, (1 - point.y / 1.12) * 150];
}
async function frame(milliseconds = 16) {
  clock += milliseconds;
  const callbacks = [...frames.values()]; frames.clear();
  for (const callback of callbacks) callback(clock);
  await tick();
}

async function openWonResult() {
  const remaining = faces.map((_, id) => id).filter((id) => !puzzle.mines.includes(id) && !puzzle.initial.includes(id));
  localStorage.setItem(key, JSON.stringify({ version: 1, openingFace: 0, opened: [...puzzle.initial, ...remaining], flagged: [], elapsedMs: 1000 }));
  await render();
  const inlineFlags = [...target.querySelectorAll('.inline-result .result-marks span')].map((mark) => mark.textContent);
  target.querySelector<HTMLButtonElement>('.result-trigger')!.click();
  await tick();
  return inlineFlags;
}

describe('Buckyball interaction', () => {
  it('reuses the flagged 3D result and keeps it animated after closing the modal', async () => {
    const inlineFlags = await openWonResult();
    expect(inlineFlags.filter((mark) => mark === '⚑')).toHaveLength(5);
    expect([...target.querySelectorAll('#buckyball-result .result-marks span')].map((mark) => mark.textContent)).toEqual(inlineFlags);
    expect([...target.querySelectorAll('#buckyball-result .result-marks span')].some((mark) => !mark.hasAttribute('hidden') && mark.textContent === '⚑')).toBe(true);
    const before = boardGeometry();
    await frame(); await frame(200);
    expect(boardGeometry()).not.toBe(before);
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('Time: 0:01');
    const disposed = gpu.disposed;
    target.querySelector<HTMLButtonElement>('button[aria-label="Close result"]')!.click();
    await tick();
    const inlinePose = boardGeometry();
    await frame(); await frame(200);
    expect(boardGeometry()).not.toBe(inlinePose);
    expect(gpu.disposed).toBe(disposed + 1);
    expect(target.querySelector('.inline-result canvas.available')).not.toBeNull();
    expect([...target.querySelectorAll('.inline-result .result-marks span')].map((mark) => mark.textContent)).toEqual(inlineFlags);
  });

  it('repeats the spin every ten seconds with no idle rendering and repeats after modal dismissal', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    await openWonResult();
    await frame(); await frame(3200);
    const idleRenders = gpu.renders;
    await vi.advanceTimersByTimeAsync(6799);
    await frame();
    expect(gpu.renders).toBe(idleRenders);
    await vi.advanceTimersByTimeAsync(1);
    const restingPose = boardGeometry();
    await frame(); await frame(200);
    expect(boardGeometry()).not.toBe(restingPose);
    target.querySelector<HTMLButtonElement>('button[aria-label="Close result"]')!.click();
    await tick();
    await frame(); await frame(3200);
    const inlineRenders = gpu.renders;
    await vi.advanceTimersByTimeAsync(6799);
    await frame();
    expect(gpu.renders).toBe(inlineRenders);
    await vi.advanceTimersByTimeAsync(1);
    const inlinePose = boardGeometry();
    await frame(); await frame(200);
    expect(boardGeometry()).not.toBe(inlinePose);
    await frame(3000);
    await unmount(component!); component = undefined;
    const disposedRenders = gpu.renders;
    await vi.advanceTimersByTimeAsync(20_000);
    await frame(1000);
    expect(gpu.renders).toBe(disposedRenders);
  });

  it('keeps the result ball still under reduced motion and preserves the result through context loss', async () => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    Object.defineProperty(media, 'matches', { value: true });
    vi.spyOn(window, 'matchMedia').mockReturnValue(media);
    await openWonResult();
    const before = boardGeometry();
    await frame(); await frame(1000);
    expect(boardGeometry()).toBe(before);
    const canvas = target.querySelector<HTMLCanvasElement>('#buckyball-result canvas')!;
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    await tick();
    expect(target.querySelector('#buckyball-result .result-symbol svg')).not.toBeNull();
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('Buckyball cleared!');
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await tick();
    expect(target.querySelector('#buckyball-result .result-symbol svg')).toBeNull();
    expect(boardGeometry()).toBe(before);
  });

  it('keeps the completed result available if its decorative WebGL context is unavailable', async () => {
    const remaining = faces.map((_, id) => id).filter((id) => !puzzle.mines.includes(id) && !puzzle.initial.includes(id));
    localStorage.setItem(key, JSON.stringify({ version: 1, openingFace: 0, opened: [...puzzle.initial, ...remaining], flagged: [], elapsedMs: 1000 }));
    await render();
    gpu.fail = true;
    target.querySelector<HTMLButtonElement>('.result-trigger')!.click();
    await tick();
    expect(target.querySelector('#buckyball-result .result-symbol svg')).not.toBeNull();
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('Buckyball cleared!');
  });

  it('starts the stopwatch only on a valid move, not inspection, rotation, or rejected input', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    await render();
    await select(puzzle.mines[0]);
    now += 5000;
    await vi.advanceTimersByTimeAsync(250);
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time 0:00');
    expect(localStorage.getItem(key)).toBeNull();
    await action('f');
    now += 65432;
    await vi.advanceTimersByTimeAsync(250);
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time 1:05');
    await action('Enter');
    expect(target.querySelector('.feedback')!.textContent).toContain('Remove this flag');
    now += 1234;
    await action('f');
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(66666);
  });

  it('preserves accumulated time across repeated page suspension and refresh without counting time away', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    await render(); await select(puzzle.mines[0]); await action('f');
    now += 1500;
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(1500);
    now += 60000;
    window.dispatchEvent(new Event('pageshow'));
    now += 900;
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(2400);
    await unmount(component!); component = undefined;
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(2400);
    now += 60000;
    await render();
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time 0:02');
    now += 1100;
    await vi.advanceTimersByTimeAsync(250);
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time 0:03');
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(3500);
  });

  it('starts on a reveal, freezes on loss, and restores the exact final time', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    await render();
    const safe = faces.findIndex((_, id) => !puzzle.mines.includes(id) && !puzzle.initial.includes(id));
    await select(safe); await action('Enter');
    now += 12345;
    await select(puzzle.mines[0]); await action('Enter');
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('Time: 0:12');
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(12345);
    now += 60000;
    await vi.advanceTimersByTimeAsync(250);
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time 0:12');
    await unmount(component!); component = undefined;
    await render();
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time 0:12');
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(12345);
  });

  it('freezes the winning time and shares it with the pinned puzzle', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: copy } });
    await render(); await select(puzzle.mines[0]); await action('f'); await action('f');
    now += 65001;
    for (let id = 0; id < faces.length; id++) {
      if (puzzle.mines.includes(id)) continue;
      await select(id); await action('Enter');
      if (target.querySelector('dialog[open]')) break;
    }
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('Buckyball cleared!');
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBe(65001);
    now += 60000;
    await vi.advanceTimersByTimeAsync(250);
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time 1:05');
    target.querySelector<HTMLButtonElement>('#buckyball-result .button')!.click();
    await tick();
    expect(copy).toHaveBeenCalledWith(expect.stringContaining('Buckyball — cleared\nTime: 1:05\nSeeded puzzle'));
    expect(copy).toHaveBeenCalledWith(expect.stringContaining('v=1'));
    expect(copy).toHaveBeenCalledWith(expect.stringContaining('opening=0'));
  });

  it('preserves older progress without inventing a recorded time', async () => {
    localStorage.setItem(key, JSON.stringify({ version: 1, openingFace: 0, opened: reveal(puzzle, [], [], 0), flagged: [puzzle.mines[0]] }));
    await render();
    expect(target.querySelector('[role="timer"]')!.textContent).toBe('Time —');
    expect(target.querySelector('[role="timer"] [aria-label="Not recorded"]')).not.toBeNull();
    await select(puzzle.mines[0]); await action('f'); await action('Enter');
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('Time: Not recorded');
    expect(JSON.parse(localStorage.getItem(key)!).elapsedMs).toBeNull();
  });

  it('starts fully covered without saving, and keyboard inspection does not reveal a back face', async () => {
    await render();
    expect(target.querySelector('.game-meta')!.textContent).toContain(`0/${faces.length - puzzle.mines.length} safe`);
    expect([...target.querySelectorAll('.model-labels span')].every((mark) => mark.textContent === '' && mark.hasAttribute('hidden'))).toBe(true);
    expect(localStorage.getItem(key)).toBeNull();
    const id = puzzle.mines[0];
    await select(id);
    expect(target.querySelector('.selection')!.textContent).toContain(`Face ${id + 1}`);
    expect(target.querySelector('.selection strong')!.textContent).toContain('covered');
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('announces safe progress and flags only in the header and keeps rejected-input feedback', async () => {
    await render();
    const progress = target.querySelector('.game-meta [role="status"]')!;
    const timer = target.querySelector('[role="timer"]')!;
    expect(progress.getAttribute('aria-live')).toBe('polite');
    expect(timer.getAttribute('aria-live')).toBe('off');
    await action('Enter');
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(progress.textContent).toContain(`${saved.opened.length}/${faces.length - puzzle.mines.length} safe`);
    expect(target.querySelector('.feedback')!.textContent).toBe('');
    await select(puzzle.mines[0]); await action('f');
    expect(progress.textContent).toContain(`1/${puzzle.mines.length} flags`);
    expect(target.querySelector('.feedback')!.textContent).toBe('');
    await action('Enter');
    expect(target.querySelector('.feedback')!.textContent).toContain('Remove this flag');
    await action('f');
    expect(progress.textContent).toContain(`0/${puzzle.mines.length} flags`);
    expect(target.querySelector('.feedback')!.textContent).toBe('');
  });

  it('keeps pre-opening flags, protects the first chosen face, and restores its exact layout', async () => {
    await render();
    const first = generate(identity.seed).mines[0];
    const flag = (first + 1) % faces.length;
    await select(flag); await action('f');
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ openingFace: null, opened: [], flagged: [flag] });
    await select(first); await action('Enter');
    const saved = JSON.parse(localStorage.getItem(key)!);
    const replay = generate(identity.seed, first);
    expect(replay.mines).not.toContain(first);
    expect(saved.openingFace).toBe(first);
    expect(saved.opened).toContain(first);
    expect(saved.flagged).toEqual([flag]);
    expect(target.querySelector('dialog[open]')).toBeNull();
    const clues = [...target.querySelectorAll('.model-labels span')].map((mark) => mark.textContent);
    await unmount(component!); component = undefined;
    await render();
    expect([...target.querySelectorAll('.model-labels span')].map((mark) => mark.textContent)).toEqual(clues);
    await select(replay.mines.find((id) => id !== flag)!); await action('Enter');
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('You found a mine');
    expect(JSON.parse(localStorage.getItem(key)!).openingFace).toBe(first);
  });

  it('starts a shared layout covered, faces its original opening, and persists pre-reveal flags', async () => {
    const linked = { ...identity, openingFace: 9 };
    const linkedKey = 'puzzle-room:save:1:' + puzzleKey(linked);
    await render(linked);
    expect(target.querySelector('.selection strong')!.textContent).toContain('Face 10,');
    expect(target.querySelector('.selection strong')!.textContent).toContain('covered');
    expect(target.querySelector('.feedback')!.textContent).toContain('Other faces may contain mines');
    expect([...target.querySelectorAll('.model-labels span')].every((mark) => !mark.hasChildNodes())).toBe(true);
    await action('f');
    expect(JSON.parse(localStorage.getItem(linkedKey)!)).toMatchObject({ openingFace: 9, opened: [], flagged: [9] });
    await unmount(component!); component = undefined;
    await render(linked);
    expect(target.querySelector('.selection strong')!.textContent).toContain('flagged');
    expect([...target.querySelectorAll('.model-labels span')].every((mark) => mark.textContent === '' || mark.textContent === '⚑')).toBe(true);
  });

  it('does not protect another first tap on a fixed shared layout, and shares that same opening', async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: copy } });
    const linked = { ...identity, openingFace: 9 };
    const linkedKey = 'puzzle-room:save:1:' + puzzleKey(linked);
    const mine = generate(identity.seed, linked.openingFace).mines[0];
    await render(linked);
    await select(mine); await action('Enter');
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('You found a mine');
    expect(JSON.parse(localStorage.getItem(linkedKey)!)).toMatchObject({ openingFace: 9, opened: [mine] });
    target.querySelector<HTMLButtonElement>('#buckyball-result .button')!.click();
    await tick();
    expect(copy).toHaveBeenCalledWith(expect.stringContaining('opening=9'));
  });

  it('reveals the chosen alternative safe face on a shared layout without remapping it', async () => {
    const linked = { ...identity, openingFace: 9 };
    const linkedKey = 'puzzle-room:save:1:' + puzzleKey(linked);
    const replay = generate(identity.seed, linked.openingFace);
    const chosen = faces.findIndex((_, id) => id !== linked.openingFace && !replay.mines.includes(id) && replay.clues[id] > 0);
    await render(linked);
    await select(chosen); await action('Enter');
    expect(JSON.parse(localStorage.getItem(linkedKey)!)).toMatchObject({ openingFace: 9, opened: [chosen] });
    await unmount(component!); component = undefined;
    await render(linked);
    expect(target.querySelectorAll('.model-labels span')[chosen].textContent).toBe(String(replay.clues[chosen]));
    expect(target.querySelectorAll('.model-labels span')[linked.openingFace].textContent).toBe('');
  });

  it('resets incompatible development saves truthfully to a covered board', async () => {
    localStorage.setItem(key, JSON.stringify({ version: 1, opened: [0], flagged: [] }));
    await render();
    expect(target.querySelector('.notice')!.textContent).toContain('A fresh board is ready');
    expect(target.querySelector('.game-meta')!.textContent).toContain(`0/${faces.length - puzzle.mines.length} safe`);
    expect([...target.querySelectorAll('.model-labels span')].every((mark) => !mark.hasChildNodes())).toBe(true);
  });

  it('caps optional flags at the mine count without choosing the first reveal', async () => {
    await render();
    for (let id = 0; id < puzzle.mines.length; id++) { await select(id); await action('f'); }
    const full = JSON.parse(localStorage.getItem(key)!);
    expect(full.flagged).toHaveLength(puzzle.mines.length);
    expect(full.openingFace).toBeNull();
    await select(puzzle.mines.length); await action('f');
    expect(target.querySelector('.feedback')!.textContent).toContain(`All ${puzzle.mines.length} flags`);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(full);
  });
  it('rejects revealing a flag and restores the same flagged face after refresh', async () => {
    await render();
    const id = puzzle.mines[0];
    await select(id); await action('f'); await action('Enter');
    expect(target.querySelector('.feedback')!.textContent).toContain('Remove this flag');
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.opened).toEqual(puzzle.initial);
    expect(saved.flagged).toEqual([id]);
    await unmount(component!); await render(); await select(id);
    expect(target.querySelector('.selection')!.textContent).toContain('flagged');
  });
  it('keeps play available when storage is denied', async () => {
    await render();
    vi.stubGlobal('localStorage', { setItem() { throw new Error('denied'); } });
    await select(puzzle.mines[0]); await action('f');
    expect(target.querySelector('.notice')!.textContent).toContain('could not be saved');
    const safe = faces.findIndex((_, id) => !puzzle.mines.includes(id) && !puzzle.initial.includes(id));
    await select(safe); await action('Enter');
    expect(target.querySelector('.selection strong')!.textContent).toContain(`${puzzle.clues[safe]} neighboring mine`);
  });

  it('inspects an open clue on tap while dragging changes only the view', async () => {
    await render();
    await action('Enter');
    const saved = localStorage.getItem(key);
    const { globe, face } = dragSurface();
    const tappedId = 0;
    const [x, y] = facePosition(tappedId);
    face.dispatchEvent(pointer('pointerdown', x, y));
    globe.dispatchEvent(pointer('pointerup', x + 1, y));
    await tick();
    expect(target.querySelector('.selection')!.textContent).toContain(`Face ${tappedId + 1},`);
    const before = boardGeometry();
    const selected = target.querySelector('.selection')!.textContent;
    globe.dispatchEvent(pointer('pointerdown', 150, 150));
    globe.dispatchEvent(pointer('pointermove', 220, 190));
    await frame();
    expect(boardGeometry()).not.toBe(before);
    globe.dispatchEvent(pointer('pointerup', 220, 190));
    await frame();
    expect(target.querySelector('.selection')!.textContent).toBe(selected);
    expect(localStorage.getItem(key)).toBe(saved);
  });

  it('glides after release, settles, and stops immediately when touched again', async () => {
    await render();
    const { globe } = dragSurface();
    globe.dispatchEvent(pointer('pointerdown', 150, 150));
    globe.dispatchEvent(pointer('pointermove', 220, 190));
    await frame();
    globe.dispatchEvent(pointer('pointerup', 220, 190));
    const released = boardGeometry();
    await frame();
    expect(boardGeometry()).not.toBe(released);
    globe.dispatchEvent(pointer('pointerdown', 160, 160));
    const held = boardGeometry();
    await frame();
    expect(boardGeometry()).toBe(held);
    globe.dispatchEvent(pointer('pointermove', 210, 170));
    globe.dispatchEvent(pointer('pointerup', 210, 170));
    for (let i = 0; i < 80; i++) await frame();
    const settled = boardGeometry();
    await frame();
    expect(boardGeometry()).toBe(settled);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('does not select a face after dragging away and returning to the tap origin', async () => {
    await render();
    const { globe, face } = dragSurface();
    const selected = target.querySelector('.selection')!.textContent;
    const [x, y] = facePosition(faces[0].neighbors[0]);
    face.dispatchEvent(pointer('pointerdown', x, y));
    globe.dispatchEvent(pointer('pointermove', x + 50, y + 30));
    globe.dispatchEvent(pointer('pointermove', x, y));
    globe.dispatchEvent(pointer('pointerup', x, y));
    face.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await frame();
    expect(target.querySelector('.selection')!.textContent).toBe(selected);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it.each(['pointercancel', 'lostpointercapture', 'pagehide', 'second finger'])('stops rotation without selecting on %s', async (reason) => {
    await render();
    const { globe, face } = dragSurface();
    const selected = target.querySelector('.selection')!.textContent;
    face.dispatchEvent(pointer('pointerdown', 150, 150));
    globe.dispatchEvent(pointer('pointermove', 200, 180));
    await frame();
    if (reason === 'pagehide') window.dispatchEvent(new Event('pagehide'));
    else if (reason === 'second finger') globe.dispatchEvent(pointer('pointerdown', 220, 200, { pointerId: 2, isPrimary: false, pointerType: 'touch' }));
    else globe.dispatchEvent(pointer(reason, 200, 180));
    const stopped = boardGeometry();
    globe.dispatchEvent(pointer('pointermove', 250, 220));
    globe.dispatchEvent(pointer('pointerup', 250, 220));
    await frame();
    expect(boardGeometry()).toBe(stopped);
    expect(target.querySelector('.selection')!.textContent).toBe(selected);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('rotates directly without momentum when reduced motion is preferred', async () => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    Object.defineProperty(media, 'matches', { value: true });
    vi.spyOn(window, 'matchMedia').mockReturnValue(media);
    await render();
    const { globe } = dragSurface();
    const before = boardGeometry();
    globe.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
    globe.dispatchEvent(pointer('pointermove', 220, 190, { pointerType: 'touch' }));
    await frame();
    expect(boardGeometry()).not.toBe(before);
    globe.dispatchEvent(pointer('pointerup', 220, 190, { pointerType: 'touch' }));
    const released = boardGeometry();
    await frame();
    expect(boardGeometry()).toBe(released);
  });

  it('retains keyboard rotation without consuming modifier shortcuts', async () => {
    await render();
    const { face } = dragSurface();
    const selected = target.querySelector('.selection')!.textContent;
    face.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', ctrlKey: true }));
    await tick();
    expect(target.querySelector('.selection')!.textContent).toBe(selected);
    const before = boardGeometry();
    face.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
    face.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
    await tick();
    expect(boardGeometry()).not.toBe(before);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('shows only clues or game marks on the model, never face IDs', async () => {
    await render();
    const marks = [...target.querySelectorAll('.model-labels span')];
    expect(marks.map((mark) => mark.textContent)).toEqual(faces.map((_, id) => puzzle.initial.includes(id) ? String(puzzle.clues[id]) : ''));
  });

  it('supplements distinct clue digits with color while leaving flags uncolored', async () => {
    const safe = faces.map((_, id) => id).filter((id) => !puzzle.mines.includes(id));
    localStorage.setItem(key, JSON.stringify({ version: 1, openingFace: 0, opened: safe, flagged: [puzzle.mines[0]], elapsedMs: 1000 }));
    await render();
    const marks = [...target.querySelectorAll<HTMLElement>('.model-labels span')];
    const colors = new Map<number, string>();
    for (const id of safe) {
      expect(marks[id].textContent).toBe(String(puzzle.clues[id]));
      if (puzzle.clues[id] > 0) colors.set(puzzle.clues[id], marks[id].style.color);
    }
    expect([...colors.values()].every(Boolean)).toBe(true);
    expect(new Set(colors.values()).size).toBe(colors.size);
    expect(marks[puzzle.mines[0]].textContent).toBe('⚑');
    expect(marks[puzzle.mines[0]].style.color).toBe('');
  });

  it('reveals crisp mine silhouettes on every mined face and reuses the explosion inline', async () => {
    await render();
    await action('Enter');
    await select(puzzle.mines[0]);
    await action('Enter');
    const marks = [...target.querySelectorAll<HTMLElement>('.model-labels span')];
    expect(marks).toHaveLength(faces.length);
    expect(marks.filter((mark) => mark.querySelector('svg'))).toHaveLength(puzzle.mines.length);
    expect(marks[puzzle.mines[0]].hidden).toBe(false);
    expect(marks[puzzle.mines[0]].querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(marks[puzzle.mines[0]].style.color).toBe('');
    const modalArt = target.querySelector('#buckyball-result .exploding-mine')!;
    const silhouette = [...modalArt.querySelectorAll('path')].map((path) => path.getAttribute('d'));
    expect(target.querySelector('#buckyball-result')!.textContent).toContain('You found a mine');
    target.querySelector<HTMLButtonElement>('button[aria-label="Close result"]')!.click();
    await tick();
    expect([...target.querySelectorAll('.inline-result .exploding-mine path')].map((path) => path.getAttribute('d'))).toEqual(silhouette);
    await select(puzzle.mines[1]);
    expect(marks[puzzle.mines[1]].hidden).toBe(false);
    expect(marks[puzzle.mines[1]].querySelector('svg')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem(key)!).opened).toContain(puzzle.mines[0]);
  });

  it('reports unavailable WebGL without changing saved progress, and resumes after recovery', async () => {
    const saved = { version: 1, openingFace: null, opened: [], flagged: [puzzle.mines[0]] };
    localStorage.setItem(key, JSON.stringify(saved));
    gpu.fail = true;
    await render();
    expect(target.querySelector('.notice')!.textContent).toContain('3D view is unavailable');
    expect(target.querySelector('.game-meta')!.textContent).toContain(`1/${puzzle.mines.length} flags`);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(saved);
    await unmount(component!);
    gpu.fail = false;
    await render(); await select(puzzle.mines[0]);
    expect(target.querySelector('.selection')!.textContent).toContain('flagged');
  });

  it('keeps progress through context loss and restores the 3D view', async () => {
    await render();
    const canvas = target.querySelector('canvas')!;
    await select(puzzle.mines[0]); await action('f');
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    await tick();
    expect(target.querySelector('.notice')!.textContent).toContain('interrupted');
    expect(target.querySelector('.globe')!.classList.contains('unavailable')).toBe(true);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await tick();
    expect(target.querySelector('.globe')!.classList.contains('unavailable')).toBe(false);
    expect(target.querySelector('.selection')!.textContent).toContain('flagged');
  });

  it('inspects every face and wraps using the model alone, without making moves', async () => {
    await render();
    const canvas = target.querySelector('canvas')!;
    for (let id = 0; id < faces.length; id++) {
      const state = puzzle.initial.includes(id) ? `${puzzle.clues[id]} neighboring mine` : 'covered';
      expect(target.querySelector('.selection strong')!.textContent).toContain(`Face ${id + 1},`);
      expect(target.querySelector('.selection strong')!.textContent).toContain(state);
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
      await tick();
    }
    expect(target.querySelector('.selection strong')!.textContent).toContain('Face 1,');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
    await tick();
    expect(target.querySelector('.selection strong')!.textContent).toContain(`Face ${faces.length},`);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('supports assistive activation of the front face without replaying pointer clicks', async () => {
    await render();
    const canvas = target.querySelector('canvas')!;
    const safe = faces.findIndex((_, id) => !puzzle.mines.includes(id) && !puzzle.initial.includes(id));
    await select(safe);
    canvas.dispatchEvent(new PointerEvent('click', { detail: 0, pointerType: 'touch', bubbles: true }));
    expect(localStorage.getItem(key)).toBeNull();
    canvas.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!).opened).toContain(safe);
  });

  it('reveals a covered safe face directly from a tap and saves it', async () => {
    await render();
    const surface = dragSurface();
    const safe = faces.findIndex((_, id) => !puzzle.mines.includes(id) && !puzzle.initial.includes(id));
    await select(safe);
    surface.face.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
    surface.globe.dispatchEvent(pointer('pointerup', 151, 150, { pointerType: 'touch' }));
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!).opened).toContain(safe);
    expect(target.querySelector('.selection')!.textContent).toContain(`${puzzle.clues[safe]} neighboring mine`);
  });

  it('holds to flag and unflag without ever revealing on release or a touch callout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await render();
    const { face, globe } = dragSurface();
    await select(puzzle.mines[0]);
    face.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
    await vi.advanceTimersByTimeAsync(300);
    expect(localStorage.getItem(key)).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(JSON.parse(localStorage.getItem(key)!).flagged).toEqual([puzzle.mines[0]]);
    globe.dispatchEvent(pointer('pointerup', 150, 150, { pointerType: 'touch' }));
    face.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 150, button: 2 }));
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ opened: puzzle.initial, flagged: [puzzle.mines[0]] });
    face.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
    await vi.advanceTimersByTimeAsync(500);
    globe.dispatchEvent(pointer('pointerup', 150, 150, { pointerType: 'touch' }));
    face.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ opened: puzzle.initial, flagged: [] });
  });

  it('uses right-click to toggle a flag without revealing', async () => {
    await render();
    const { face } = dragSurface();
    await select(puzzle.mines[0]);
    face.dispatchEvent(pointer('pointerdown', 150, 150, { button: 2, pointerType: 'mouse' }));
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 150, button: 2 });
    face.dispatchEvent(menu);
    await tick();
    expect(menu.defaultPrevented).toBe(true);
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ opened: puzzle.initial, flagged: [puzzle.mines[0]] });
    face.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 150, clientY: 150, button: 2 }));
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ opened: puzzle.initial, flagged: [] });
  });

  it('cancels a pending flag when dragging away and back, and never reveals', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await render();
    const { face, globe } = dragSurface();
    await select(puzzle.mines[0]);
    face.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
    await vi.advanceTimersByTimeAsync(200);
    globe.dispatchEvent(pointer('pointermove', 190, 170, { pointerType: 'touch' }));
    globe.dispatchEvent(pointer('pointermove', 150, 150, { pointerType: 'touch' }));
    await vi.advanceTimersByTimeAsync(500);
    globe.dispatchEvent(pointer('pointerup', 150, 150, { pointerType: 'touch' }));
    await frame();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it.each(['pointercancel', 'lostpointercapture', 'pagehide', 'window blur', 'canvas blur', 'second finger', 'context loss', 'keyboard', 'cell browsing'])('cancels a pending hold on %s', async (reason) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await render();
    const { face, globe } = dragSurface();
    await select(puzzle.mines[0]);
    face.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
    if (reason === 'pagehide') window.dispatchEvent(new Event('pagehide'));
    else if (reason === 'window blur') window.dispatchEvent(new Event('blur'));
    else if (reason === 'canvas blur') face.dispatchEvent(new FocusEvent('blur'));
    else if (reason === 'second finger') globe.dispatchEvent(pointer('pointerdown', 200, 200, { pointerId: 2, isPrimary: false, pointerType: 'touch' }));
    else if (reason === 'context loss') face.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    else if (reason === 'keyboard') face.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    else if (reason === 'cell browsing') await select(0);
    else globe.dispatchEvent(pointer(reason, 150, 150));
    await vi.advanceTimersByTimeAsync(600);
    globe.dispatchEvent(pointer('pointerup', 150, 150, { pointerType: 'touch' }));
    await tick();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('clears pending holds on disposal', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await render();
    const { face } = dragSurface();
    await select(puzzle.mines[0]);
    face.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
    await unmount(component!); component = undefined;
    await vi.advanceTimersByTimeAsync(600);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it.each(['tap', 'hold', 'right-click'])('immediately acts on a gliding ball with %s', async (kind) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await render();
    const { face, globe } = dragSurface();
    await select(puzzle.mines[0]);
    face.dispatchEvent(pointer('pointerdown', 150, 150));
    globe.dispatchEvent(pointer('pointermove', 157, 150));
    await frame();
    globe.dispatchEvent(pointer('pointerup', 157, 150));
    const released = boardGeometry();
    await frame();
    expect(boardGeometry()).not.toBe(released);
    if (kind === 'right-click') {
      face.dispatchEvent(pointer('pointerdown', 150, 150, { button: 2, pointerType: 'mouse' }));
      face.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 150, clientY: 150 }));
    } else {
      face.dispatchEvent(pointer('pointerdown', 150, 150, { pointerType: 'touch' }));
      if (kind === 'hold') await vi.advanceTimersByTimeAsync(500);
      globe.dispatchEvent(pointer('pointerup', 150, 150, { pointerType: 'touch' }));
    }
    await tick();
    const saved = JSON.parse(localStorage.getItem(key)!);
    if (kind === 'tap') expect(saved.opened).toContain(puzzle.mines[0]);
    else expect(saved).toMatchObject({ opened: puzzle.initial, flagged: [puzzle.mines[0]] });
  });

  it('reveals or flags the front face from the keyboard and locks moves after a loss', async () => {
    await render();
    await action('Enter');
    const { face, globe } = dragSurface();
    await select(puzzle.mines[0]);
    face.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    face.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, repeat: true }));
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!).flagged).toEqual([puzzle.mines[0]]);
    face.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick();
    expect(target.querySelector('.feedback')!.textContent).toContain('Remove this flag');
    face.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    face.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick();
    const lost = JSON.parse(localStorage.getItem(key)!);
    expect(lost.opened).toContain(puzzle.mines[0]);
    face.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    face.dispatchEvent(pointer('pointerdown', 150, 150));
    globe.dispatchEvent(pointer('pointerup', 150, 150));
    await tick();
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(lost);
  });
});
