import { BufferAttribute, BufferGeometry, Color, DoubleSide, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Model } from './model';
import type { Setup, WholeView } from './parts';
import { crossed, spanOf, stringsOf, touchAt, xAt, type Course } from './sound';

export interface Stage<K extends string> {
  /** Lights a part; `go`: the camera moves to it. */
  show: (part: K | null, go: boolean) => void;
  /** Moves by the buttons and the keys: turns and tilts (radians), comes
   * nearer (below 1) or goes back, slides (tenths of the height). */
  turn: (side: number, up: number) => void;
  zoom: (by: number) => void;
  slide: (x: number, y: number) => void;
  look: (at: WholeView) => void;
  reset: () => void;
  spin: (on: boolean) => void;
  light: (evening: boolean) => void;
  /** In a window of its own a finger turns the model; in a page a finger up
   * or down scrolls the page. */
  free: (on: boolean) => void;
  /** A touch on the strings plays them instead of turning the model. */
  play: (on: boolean) => void;
  /** Shows a course sounding, from the bridge to the fret held. */
  ring: (course: Course, fret: number) => void;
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
  onPluck?: (course: Course, fret: number | null) => void;
}

const NEAR = 3;
const FAR = 42; // the nagara with its strap needs 40 in a narrow box
/** How wide a string swings, and how fast it calms down. */
const SWING = 0.02;
const CALM_MS = 420;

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
  const sky = scene.children.find((x) => x instanceof HemisphereLight);
  const sun = new DirectionalLight('#fff1d6', 2.4);
  sun.position.set(4, 9, 8);
  const rim = new DirectionalLight('#ffe2b0', 1.2);
  rim.position.set(-5, 4, -8);
  scene.add(sun, rim);

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = true; // the right button, or two fingers
  controls.autoRotateSpeed = 1.6;
  controls.enableZoom = false; // until the model is touched: the wheel scrolls the page
  controls.minDistance = NEAR;
  controls.maxDistance = FAR;
  canvas.style.touchAction = 'pan-y'; // a finger up or down scrolls the page

  // Each string sounding is a thin leaf of light, as the eye sees one that
  // swings too fast to follow.
  const leaf = new BufferGeometry();
  {
    const N = 24;
    const at = new Float32Array((N + 1) * 6);
    const index: number[] = [];
    for (let i = 0; i <= N; i++) {
      const y = i / N;
      const x = Math.sin(Math.PI * y);
      at.set([-x, y, 0, x, y, 0], i * 6);
      if (i < N) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    leaf.setAttribute('position', new BufferAttribute(at, 3));
    leaf.setIndex(index);
  }
  const glow = new MeshBasicMaterial({ color: '#ffe9b8', transparent: true, opacity: 0.75, side: DoubleSide, depthWrite: false });
  const leaves = ([0, 1, 2] as const).flatMap((course) => stringsOf(course).map((line) => {
    const mesh = new Mesh(leaf, glow);
    mesh.visible = false;
    if (o.onPluck) scene.add(mesh);
    return { course, line, mesh };
  }));
  const rung: (number | undefined)[] = [];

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
    // Two fingers may carry the model only so far.
    controls.target.clamp(new Vector3(-2.5, 0, -2), new Vector3(2.5, 10, 2));
    controls.update();
    let sounds = false;
    for (const l of leaves) {
      const since = now - (rung[l.course] ?? -Infinity);
      const swing = o.still ? (since < 260 ? SWING * 0.6 : 0) : SWING * Math.exp(-since / CALM_MS);
      l.mesh.visible = swing > 0.0012;
      l.mesh.scale.x = swing;
      sounds ||= l.mesh.visible;
    }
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
    if (move || sounds || controls.autoRotate) ask();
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

  /** From where the camera is, or is on its way to. */
  const shift = (change: (at: Vector3, look: Vector3) => void) => {
    const look = (move?.toLook ?? controls.target).clone();
    const from = (move?.toAt ?? camera.position).clone().sub(look);
    change(from, look);
    from.setLength(Math.min(FAR, Math.max(NEAR, from.length())));
    look.clamp(new Vector3(-2.5, 0, -2), new Vector3(2.5, 10, 2));
    move = { from: performance.now() - MOVE_MS * 0.35, at: camera.position.clone(), look: controls.target.clone(), toLook: look, toAt: from.add(look) };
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

  let playing = false;
  let finger: { id: number; x: number; y: number } | null = null;
  const front = new Plane(new Vector3(0, 0, 1), -0.09); // where the strings are
  const onStrings = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const p = ray.ray.direction.z < 0 ? ray.ray.intersectPlane(front, new Vector3()) : null;
    if (!p) return null;
    // A finger is about 22 px round, however far the saz is.
    const px = box.height / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(p));
    const touch = touchAt(p.x, p.y, Math.max(0.14, 22 / px));
    return { x: p.x, y: p.y, touch };
  };
  const onPlayDown = (e: PointerEvent) => {
    if (!playing || !e.isPrimary || e.button !== 0) return;
    const at = onStrings(e);
    if (!at?.touch) return;
    e.stopImmediatePropagation(); // the model stands still under a hand that plays
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    finger = { id: e.pointerId, x: at.x, y: at.y };
    o.onPluck?.(at.touch.course, at.touch.fret);
  };
  const onPlayMove = (e: PointerEvent) => {
    if (finger?.id !== e.pointerId) return;
    e.stopImmediatePropagation();
    const at = onStrings(e);
    if (!at) return;
    for (const c of crossed(finger.x, at.x, at.y)) o.onPluck?.(c, touchAt(at.x, at.y, 9)?.fret ?? null);
    finger = { ...finger, x: at.x, y: at.y };
  };
  const onPlayUp = (e: PointerEvent) => {
    if (finger?.id !== e.pointerId) return;
    finger = null;
    down = null;
    e.stopImmediatePropagation();
  };
  // Before the controls hear of it.
  canvas.addEventListener('pointerdown', onPlayDown, { capture: true });
  canvas.addEventListener('pointermove', onPlayMove, { capture: true });
  canvas.addEventListener('pointerup', onPlayUp, { capture: true });
  canvas.addEventListener('pointercancel', onPlayUp, { capture: true });

  let down: Vector2 | null = null;
  const onDown = (e: PointerEvent) => {
    controls.enableZoom = true;
    down = new Vector2(e.clientX, e.clientY);
  };
  let free = false;
  const onLeave = () => { controls.enableZoom = free; };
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
    turn: (side, up) => {
      shift((from) => {
        const r = from.length();
        const turn = Math.atan2(from.x, from.z) + side;
        const tilt = Math.max(-1.2, Math.min(1.2, Math.asin(from.y / r) + up));
        from.setFromSphericalCoords(r, Math.PI / 2 - tilt, turn);
      });
    },
    zoom: (by) => { shift((from) => { from.multiplyScalar(by); }); },
    slide: (x, y) => {
      shift((from, look) => {
        const right = new Vector3(from.z, 0, -from.x).normalize();
        look.addScaledVector(right, x);
        look.y += y;
      });
    },
    look: goTo,
    reset: () => { goTo(whole); },
    spin: (on) => {
      controls.autoRotate = on && !o.still;
      ask();
    },
    light: (evening) => {
      if (sky) {
        sky.intensity = evening ? 0.75 : 2.1;
        sky.color.set(evening ? '#ffd3a1' : '#fff6e6');
        sky.groundColor.set(evening ? '#2c2430' : '#8a7358');
      }
      sun.color.set(evening ? '#ffab5e' : '#fff1d6');
      sun.intensity = evening ? 2.6 : 2.4;
      sun.position.set(evening ? 7 : 4, evening ? 4 : 9, evening ? 5 : 8);
      rim.color.set(evening ? '#8fb3e0' : '#ffe2b0');
      rim.intensity = evening ? 1.6 : 1.2;
      ask();
    },
    free: (on) => {
      canvas.style.touchAction = on ? 'none' : 'pan-y';
      free = on;
      controls.enableZoom = on;
    },
    play: (on) => { playing = on; },
    ring: (course, fret) => {
      const [low, high] = spanOf(fret);
      for (const l of leaves) {
        if (l.course !== course) continue;
        const [a, b] = [xAt(l.line, low), xAt(l.line, high)];
        l.mesh.position.set(a, low, 0.105);
        l.mesh.scale.y = high - low;
        l.mesh.rotation.z = -Math.asin((b - a) / (high - low));
      }
      rung[course] = performance.now();
      ask();
    },
    dispose: () => {
      canvas.removeEventListener('pointerdown', onPlayDown, { capture: true });
      canvas.removeEventListener('pointermove', onPlayMove, { capture: true });
      canvas.removeEventListener('pointerup', onPlayUp, { capture: true });
      canvas.removeEventListener('pointercancel', onPlayUp, { capture: true });
      leaf.dispose();
      glow.dispose();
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
