import {
  AmbientLight, BufferAttribute, Color, DirectionalLight, DynamicDrawUsage, Group,
  HemisphereLight, Mesh, MeshLambertMaterial, OrthographicCamera, Quaternion,
  Raycaster, Scene, Sphere, SphereGeometry, SRGBColorSpace, Vector2, Vector3,
  WebGLRenderer
} from 'three';
import { createBallGeometry, faceAtSpherePoint } from './geometry.js';
import { MINE_CORE, MINE_DIAGONALS } from './mine-art.js';

export type BallFaceState = 'covered' | 'open' | 'flagged' | 'mine' | number;
export interface BallView {
  setOrientation(rotation: readonly [number, number, number, number]): void;
  setFaces(states: readonly BallFaceState[]): void;
  pick(clientX: number, clientY: number): number | null;
  dispose(): void;
}

// Supplemental clue hues: the digit itself still carries the complete meaning.
const clueColors = ['', '#2456a6', '#267044', '#ae343a', '#643c91', '#87451b', '#17636e'];
interface ViewEvents { onContextLost(): void; onContextRestored(): void }

/** WebGL owns the surface; HTML clue labels remain crisp and upright on phones. */
export function createBallView(canvas: HTMLCanvasElement, labels: HTMLDivElement | null, events: ViewEvents): BallView {
  // Construct the context before meshes so unavailable WebGL cannot leak them.
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.12, 1.12, 1.12, -1.12, 0.1, 10);
  camera.position.set(0, 0, 4); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const root = new Group(); root.name = 'buckyball'; scene.add(root);
  const model = createBallGeometry();
  const material = new MeshLambertMaterial({ vertexColors: true });
  const panels = new Mesh(model.geometry, material); root.add(panels);
  // Inset panels expose this slightly recessed spherical surface as real seams.
  // The meshes are separated in depth, not coplanar strokes or highlighted edges.
  const seamGeometry = new SphereGeometry(0.998, 64, 32);
  const seamMaterial = new MeshLambertMaterial({ color: '#493655' });
  root.add(new Mesh(seamGeometry, seamMaterial));
  scene.add(new AmbientLight(0xffffff, 1.6));
  scene.add(new HemisphereLight(0xffffff, 0xbba9cb, 0.9));
  const light = new DirectionalLight(0xffffff, 0.75); light.position.set(-2, 3, 4); scene.add(light);
  const css = getComputedStyle(canvas);
  const palette = {
    covered: new Color(css.getPropertyValue('--accent').trim() || '#705184'),
    flagged: new Color('#ede0fa'), mine: new Color('#f7b5ac'), open: new Color('#e8edf1')
  };
  const colors = model.geometry.getAttribute('color') as BufferAttribute;
  colors.setUsage(DynamicDrawUsage);
  const previous: (BallFaceState | undefined)[] = new Array(model.centers.length);
  const marks = labels ? model.centers.map(() => {
    const mark = document.createElement('span');
    mark.hidden = true; mark.style.position = 'absolute'; mark.style.left = '0'; mark.style.top = '0';
    labels.append(mark); return mark;
  }) : [];
  const point = new Vector3();
  const pointer = new Vector2();
  const inverse = new Quaternion();
  const raycaster = new Raycaster();
  const sphere = new Sphere(new Vector3(), 1);
  let width = 0;
  let lost = false;
  let disposed = false;

  function draw() {
    if (lost || disposed) return;
    renderer.render(scene, camera);
    for (let id = 0; id < marks.length; id++) {
      const mark = marks[id];
      point.copy(model.centers[id]).applyQuaternion(root.quaternion);
      mark.hidden = !mark.hasChildNodes() || point.z <= 0.35;
      if (mark.hidden) continue;
      point.project(camera);
      mark.style.transform = `translate(${(point.x + 1) * width / 2}px,${(1 - point.y) * width / 2}px) translate(-50%,-50%)`;
    }
  }
  function resize() {
    const size = canvas.getBoundingClientRect().width;
    if (!size || disposed) return;
    width = size;
    renderer.setSize(size, size, false);
    if (labels) {
      const faceScale = size / Math.sqrt(model.centers.length) * 0.38;
      const mineSize = Math.max(12, Math.min(16, faceScale));
      labels.style.setProperty('--ball-label-size', `${Math.max(12, Math.min(22, faceScale))}px`);
      labels.style.setProperty('--ball-mine-size', `${mineSize}px`);
    }
    draw();
  }
  function contextLost(event: Event) {
    event.preventDefault(); lost = true; events.onContextLost();
  }
  function contextRestored() {
    if (disposed) return;
    lost = false; events.onContextRestored(); resize(); draw();
  }
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', contextRestored);
  const observer = new ResizeObserver(resize); observer.observe(canvas);
  resize();

  return {
    setOrientation(rotation) {
      root.quaternion.set(...rotation); root.updateMatrixWorld(true); draw();
    },
    setFaces(states) {
      let changed = false;
      for (let id = 0; id < model.centers.length; id++) {
        const state = states[id];
        if (state === previous[id]) continue;
        previous[id] = state; changed = true;
        const color = typeof state === 'number' ? palette.open : palette[state];
        const range = model.ranges[id];
        for (let vertex = range.start; vertex < range.start + range.count; vertex++) colors.setXYZ(vertex, color.r, color.g, color.b);
        const mark = marks[id];
        if (mark) {
          mark.style.color = typeof state === 'number' ? clueColors[state] : '';
          mark.textContent = typeof state === 'number' ? String(state) : state === 'flagged' ? '⚑' : '';
          if (state === 'mine') {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            svg.setAttribute('focusable', 'false');
            svg.style.cssText = 'display:block;width:var(--ball-mine-size);height:var(--ball-mine-size);fill:currentColor';
            for (const shape of [MINE_CORE, MINE_DIAGONALS]) {
              const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
              path.setAttribute('d', shape);
              svg.append(path);
            }
            mark.append(svg);
          }
        }
      }
      if (changed) { colors.needsUpdate = true; draw(); }
    },
    pick(clientX, clientY) {
      if (lost || disposed) return null;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return null;
      pointer.set((clientX - bounds.left) / bounds.width * 2 - 1, 1 - (clientY - bounds.top) / bounds.height * 2);
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectSphere(sphere, point)) return null;
      point.applyQuaternion(inverse.copy(root.quaternion).invert());
      return faceAtSpherePoint(point);
    },
    dispose() {
      disposed = true; observer.disconnect();
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      labels?.replaceChildren(); scene.clear();
      model.geometry.dispose(); material.dispose(); seamGeometry.dispose(); seamMaterial.dispose(); renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
