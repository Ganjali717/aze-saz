import { Mesh, type Group, type MeshStandardMaterial } from 'three';
import { readGlb } from './glb';

/** The camera counts in tenths of the height of a model. */
const TALL = 10;

export interface Model<K extends string> {
  group: Group;
  /** The materials of each part, its own, so that one can be lit alone. */
  materials: Record<K, MeshStandardMaterial[]>;
  dispose: () => void;
}

/** Reads a model of ours. `metres`: how tall it is in the file. */
export async function loadModel<K extends string>(url: string, metres: number, parts: readonly K[], partOf: (piece: string) => K | undefined): Promise<Model<K>> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${String(res.status)}`);
  const group = await readGlb(await res.arrayBuffer());
  group.scale.setScalar(TALL / metres);
  const materials = Object.fromEntries(parts.map((k) => [k, [] as MeshStandardMaterial[]])) as Model<K>['materials'];
  const all: Mesh<Mesh['geometry'], MeshStandardMaterial>[] = [];
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const mesh = o as (typeof all)[number];
    all.push(mesh);
    const part = partOf(mesh.parent?.name ?? '');
    if (!part) return;
    mesh.userData.part = part;
    materials[part].push(mesh.material);
  });
  return {
    group,
    materials,
    dispose: () => {
      for (const m of all) {
        m.geometry.dispose();
        m.material.map?.dispose();
        m.material.dispose();
      }
    },
  };
}
