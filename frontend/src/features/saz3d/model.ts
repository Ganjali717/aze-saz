import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, LatheGeometry, Line, LineBasicMaterial,
  Mesh, MeshStandardMaterial, RepeatWrapping, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from 'three';
import type { PartKey } from './parts';

// A saz drawn by the program alone, after assets/saz.webp: nothing is
// downloaded. It is a sketch of the parts, not a measured instrument.

const NUT = 7.75;
const BRIDGE = 0.75;
const JOINT = 4.05; // where the neck meets the body
const FRETS = 17;
const PEGS = 9;

// Half the width of the body at a height: a pear.
const pear = [[0, 0], [0.06, 0.34], [0.22, 0.68], [0.55, 0.98], [1, 1.14], [1.5, 1.12], [2, 0.96], [2.6, 0.7], [3.2, 0.44], [3.7, 0.27], [JOINT, 0.2]] as const;

function halfWidth(y: number): number {
  for (let i = 1; i < pear.length; i++) {
    const [y0, r0] = pear[i - 1] ?? [0, 0];
    const [y1, r1] = pear[i] ?? [0, 0];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return 0.2 - ((y - JOINT) / (10 - JOINT)) * 0.05;
}

// Always the same grain: the model does not change between visits.
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Wood on a canvas: long uneven lines; `staves` alternates two kinds. */
function wood(light: string, dark: string, seed: number, staves = 0): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  if (g) {
    const next = random(seed);
    g.fillStyle = light;
    g.fillRect(0, 0, c.width, c.height);
    if (staves) {
      const w = c.width / staves;
      g.fillStyle = dark;
      for (let i = 1; i < staves; i += 2) g.fillRect(i * w, 0, w, c.height);
    }
    for (let i = 0; i < 150; i++) {
      const x = next() * c.width;
      g.globalAlpha = 0.05 + next() * 0.16;
      g.strokeStyle = next() > 0.35 ? '#2a1408' : '#f3c98a';
      g.lineWidth = 0.5 + next() * 2;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + next() * 14 - 7, 170, x + next() * 14 - 7, 340, x + next() * 10 - 5, c.height);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  return t;
}

export interface Saz {
  group: Group;
  /** The material of each part, its own, so that one can be lit alone. */
  materials: Record<PartKey, MeshStandardMaterial>;
  dispose: () => void;
}

export function buildSaz(): Saz {
  const group = new Group();
  const body = wood('#b9772f', '#5a2f14', 7, 9);
  const front = wood('#4a2616', '#4a2616', 11);
  const golden = wood('#b87d34', '#b87d34', 23);
  const mat = (o: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial({ roughness: 0.5, ...o });
  const materials: Record<PartKey, MeshStandardMaterial> = {
    canaq: mat({ map: body, side: DoubleSide, roughness: 0.38 }),
    qapaq: mat({ map: front, side: DoubleSide }),
    qol: mat({ map: golden, side: DoubleSide }),
    perde: mat({ color: '#1c120c', roughness: 0.8 }),
    qulaq: mat({ color: '#9a6227' }),
    xerek: mat({ color: '#e2c68f' }),
  };
  const add = (part: PartKey, geometry: BufferGeometry) => {
    const m = new Mesh(geometry, materials[part]);
    m.userData.part = part;
    group.add(m);
    return m;
  };
  // Half a turn of a profile: the back is deep, the front almost flat.
  const half = (part: PartKey, profile: readonly (readonly [number, number])[], back: boolean, depth: number) => {
    const g = new LatheGeometry(profile.map(([y, r]) => new Vector2(r, y)), 28, back ? Math.PI / 2 : -Math.PI / 2, Math.PI);
    g.scale(1, 1, depth);
    g.computeVertexNormals();
    return add(part, g);
  };

  const smooth = new CatmullRomCurve3(pear.map(([y, r]) => new Vector3(r, y, 0))).getPoints(48).map((p) => [Math.max(0, p.y), Math.max(0, p.x)] as const);
  half('canaq', smooth, true, 1.12);
  half('qapaq', smooth, false, 0.1);

  const top = [[JOINT - 0.35, 0.2], [JOINT, 0.2], [NUT, 0.155], [9.85, 0.145]] as const;
  half('qol', top, true, 0.95);
  half('qol', top, false, 0.25);
  const cap = add('qol', new SphereGeometry(0.146, 20, 12));
  cap.scale.set(1, 1, 0.6);
  cap.position.set(0, 9.85, -0.05);
  const nut = add('qol', new BoxGeometry(0.33, 0.07, 0.09));
  nut.position.set(0, NUT, 0.03);

  // Frets of tied gut: each a twelfth of an octave nearer to the bridge.
  for (let k = 1; k <= FRETS; k++) {
    const y = BRIDGE + (NUT - BRIDGE) * 2 ** (-k / 12);
    const r = halfWidth(y) + 0.008;
    const round = y > JOINT;
    const ring: Vector3[] = [];
    for (let i = 0; i < (round ? 24 : 13); i++) {
      const a = (i / 24) * Math.PI * 2;
      ring.push(new Vector3(Math.cos(a) * r, y, Math.sin(a) * r * (Math.sin(a) > 0 ? (round ? 0.28 : 0.13) : 0.98)));
    }
    add('perde', new TubeGeometry(new CatmullRomCurve3(ring, round), 48, 0.013, 6, round));
  }

  // Pegs in turn on both sides, five on the right.
  for (let i = 0; i < PEGS; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const y = 8.1 + i * 0.195;
    const stem = new CylinderGeometry(0.03, 0.042, 0.42, 10);
    stem.rotateZ(Math.PI / 2);
    add('qulaq', stem).position.set(side * 0.3, y, 0);
    const wing = new CylinderGeometry(0.1, 0.075, 0.27, 4);
    wing.scale(1, 1, 0.3);
    wing.rotateZ((-side * Math.PI) / 2);
    wing.rotateX(0.5 * side);
    add('qulaq', wing).position.set(side * 0.6, y, 0);
  }

  const bridge = add('xerek', new BoxGeometry(0.46, 0.06, 0.13));
  bridge.position.set(0, BRIDGE, 0.16);
  bridge.rotation.z = 0.2;

  // Strings: three courses of three, from the tail over the bridge and the
  // nut to the pegs. A line is enough for them.
  const steel = new LineBasicMaterial({ color: '#e9dcc0' });
  for (let i = 0; i < 9; i++) {
    const x = (Math.floor(i / 3) - 1) * 0.09 + ((i % 3) - 1) * 0.016;
    const line = new BufferGeometry().setFromPoints([
      new Vector3(x * 0.6, 0.16, 0.09),
      new Vector3(x * 1.5, BRIDGE + x * 0.3, 0.235),
      new Vector3(x, NUT, 0.09),
      new Vector3(x * 0.8, 8.1 + i * 0.195, 0.05),
    ]);
    group.add(new Line(line, steel));
  }
  const tail = new Mesh(new BoxGeometry(0.24, 0.13, 0.05), new MeshStandardMaterial({ color: '#a3301f', roughness: 0.6 }));
  tail.position.set(0, 0.2, 0.09);
  group.add(tail);

  return {
    group,
    materials,
    dispose: () => {
      group.traverse((o) => {
        if (o instanceof Mesh || o instanceof Line) {
          (o.geometry as BufferGeometry).dispose();
          (o.material as MeshStandardMaterial).dispose();
        }
      });
      for (const t of [body, front, golden]) t.dispose();
    },
  };
}
