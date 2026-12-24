import { Mesh, type Group, type MeshStandardMaterial } from 'three';
import sazUrl from '@assets/saz.glb?url';
import { readGlb } from './glb';
import { partOf, type PartKey } from './parts';

/** The file is in metres, 1.05 m tall; the camera counts in tenths. */
const TALL = 10 / 1.05;

export interface Saz {
  group: Group;
  /** The materials of each part, its own, so that one can be lit alone. */
  materials: Record<PartKey, MeshStandardMaterial[]>;
  dispose: () => void;
}

/** The saz of the owner (assets/saz.glb, 24.12). */
export async function loadSaz(): Promise<Saz> {
  const res = await fetch(sazUrl);
  if (!res.ok) throw new Error(`saz.glb: ${String(res.status)}`);
  const group = await readGlb(await res.arrayBuffer());
  group.scale.setScalar(TALL);
  const materials: Saz['materials'] = { qulaq: [], qol: [], perde: [], canaq: [], qapaq: [], xerek: [] };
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
