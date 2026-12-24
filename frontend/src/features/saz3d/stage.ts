import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Model } from './model';
import type { Setup, WholeView } from './parts';

export interface Stage<K extends string> {
  /** Lights a part; `go`: the camera moves to it. */
  show: (part: K | null, go: boolean) => void;
  dispose: () => void;
}

interface Options<K extends string> {
  setup: Setup<K>;
  /** Colours of the lit part, any CSS colour: a large one is lit softly,
   * small parts on wood need another colour to be seen. */
  light: { large: string; small: string };
  /** No movement by itself: the camera is where it should be at once. */
  still: boolean;
  onPick: (part: K) => void;
  /** After every frame: where the marks are, in % of the box. */
  onMarks: (at: Record<K, { x: number; y: number; seen: boolean }>) => void;
  onLost: () => void;
}

const MOVE_MS = 900;

/** Draws a frame only when something has changed: a model that nobody turns
 * costs nothing. */
export function openStage<K extends string>(canvas: HTMLCanvasElement, model: Model<K>, o: Options<K>): Stage<K> {
  const { parts, views, whole, large, wide } = o.setup;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 80);
  scene.add(model.group, new HemisphereLight('#fff6e6', '#8a7358', 2.1));
  const sun = new DirectionalLight('#fff1d6', 2.4);
  sun.position.set(4, 9, 8);
  const rim = new DirectionalLight('#ffe2b0', 1.2);
  rim.position.set(-5, 4, -8);
  scene.add(sun, rim);

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableZoom = false; // until the model is touched: the wheel scrolls the page
  controls.minDistance = 3;
  controls.maxDistance = 34;
  canvas.style.touchAction = 'pan-y'; // a finger up or down scrolls the page

  let frame = 0;
  let move: { from: number; at: Vector3; look: Vector3; toAt: Vector3; toLook: Vector3 } | null = null;
  const mark = new Vector3();

  const draw = (now: number) => {
    frame = 0;
    if (move) {
      const p = o.still ? 1 : Math.min(1, (now - move.from) / MOVE_MS);
      const e = 1 - (1 - p) ** 3;
      controls.target.lerpVectors(move.look, move.toLook, e);
      // Around the model, not through it.
      const a = move.at.clone().sub(move.look);
      const b = move.toAt.clone().sub(move.toLook);
      const far = a.length() + (b.length() - a.length()) * e;
      const turn = Math.atan2(a.x, a.z) + wrap(Math.atan2(b.x, b.z) - Math.atan2(a.x, a.z)) * e;
      const up = Math.asin(a.y / a.length()) + (Math.asin(b.y / b.length()) - Math.asin(a.y / a.length())) * e;
      camera.position.setFromSphericalCoords(far, Math.PI / 2 - up, turn).add(controls.target);
      if (p === 1) move = null;
    }
    controls.update();
    renderer.render(scene, camera);
    const at = {} as Record<K, { x: number; y: number; seen: boolean }>;
    for (const k of parts) {
      const { mark: place, faces } = views[k];
      mark.set(...place);
      const seen = !faces || camera.position.clone().sub(mark).dot(new Vector3(...faces)) > 0;
      mark.project(camera);
      // A number outside of the box would lie on the words around it.
      const inside = Math.abs(mark.x) < 0.94 && Math.abs(mark.y) < 0.94;
      at[k] = { x: (mark.x + 1) * 50, y: (1 - mark.y) * 50, seen: seen && inside };
    }
    o.onMarks(at);
    if (move) ask();
  };
  const ask = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  const goTo = (v: WholeView) => {
    const look = new Vector3(...v.look);
    // A narrow box sees less from the sides.
    const far = v.far * Math.max(1, wide / camera.aspect);
    move = {
      from: performance.now(),
      at: camera.position.clone(),
      look: controls.target.clone(),
      toLook: look,
      toAt: new Vector3().setFromSphericalCoords(far, Math.PI / 2 - v.above, v.side).add(look),
    };
    ask();
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    ask();
  };
  const size = new ResizeObserver(resize);
  size.observe(canvas);
  resize();
  // It opens whole; with movement allowed it turns to the visitor once.
  camera.position.setFromSphericalCoords(whole.far * Math.max(1, wide / camera.aspect), Math.PI / 2, o.still ? whole.side : whole.side + 1.15).add(new Vector3(...whole.look));
  controls.target.set(...whole.look);
  goTo(whole);

  // A hand on the model takes the camera over.
  const onStart = () => { move = null; };
  controls.addEventListener('start', onStart);
  controls.addEventListener('change', ask);

  let down: Vector2 | null = null;
  const onDown = (e: PointerEvent) => {
    controls.enableZoom = true;
    down = new Vector2(e.clientX, e.clientY);
  };
  const onLeave = () => { controls.enableZoom = false; };
  const onUp = (e: PointerEvent) => {
    const moved = !down || down.distanceTo(new Vector2(e.clientX, e.clientY)) > 6;
    down = null;
    if (moved) return;
    const box = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const hit = ray.intersectObjects(model.group.children, true).find((h) => typeof h.object.userData.part === 'string');
    if (hit) o.onPick(hit.object.userData.part as K);
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    o.onLost();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('webglcontextlost', onLost);

  // Under a light on a pale part its own colour would drown the highlight.
  const own = new Map(parts.flatMap((k) => model.materials[k].map((m) => [m, m.color.clone()] as const)));
  const lit = { large: new Color(o.light.large), small: new Color(o.light.small) };
  return {
    show: (part, go) => {
      for (const k of parts) {
        const isLarge = large.includes(k);
        for (const m of model.materials[k]) {
          m.emissive.copy(isLarge ? lit.large : lit.small);
          const was = own.get(m);
          if (was) m.color.copy(was).multiplyScalar(k === part && !isLarge ? 0.3 : 1);
          m.emissiveIntensity = k === part ? (isLarge ? 0.22 : 0.9) : 0;
        }
      }
      if (part && go) goTo(views[part]);
      ask();
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      controls.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      model.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

const wrap = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
