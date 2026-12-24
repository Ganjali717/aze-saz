import { BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Texture, type TypedArray } from 'three';

// Reads our own models (assets/*.glb) and nothing more: glTF 2.0, triangles, quantized
// numbers, webp pictures. The loader of three.js is three times this whole
// file and fetches its pictures from blob: addresses, which our CSP forbids.

interface Json {
  nodes: { name?: string; mesh?: number; translation?: Three; rotation?: [number, number, number, number]; scale?: Three }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[];
  materials: { doubleSided?: boolean; pbrMetallicRoughness: { metallicFactor?: number; roughnessFactor?: number; baseColorFactor?: number[]; baseColorTexture?: { index: number } } }[];
  textures: { extensions: { EXT_texture_webp: { source: number } } }[];
  images: { bufferView: number; mimeType: string }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: 'SCALAR' | 'VEC2' | 'VEC3'; normalized?: boolean }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
}
type Three = [number, number, number];

const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3 };
const ARRAY: Record<number, new (b: ArrayBuffer, at: number, n: number) => TypedArray> = {
  5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
};

export async function readGlb(file: ArrayBuffer): Promise<Group> {
  const head = new DataView(file);
  if (head.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
  const length = head.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, length))) as Json;
  const start = 20 + length + 8;
  const get = <T,>(list: T[], i: number): T => {
    const x = list[i];
    if (x === undefined) throw new Error('broken glb');
    return x;
  };

  const attribute = (i: number) => {
    const a = get(json.accessors, i);
    const v = get(json.bufferViews, a.bufferView);
    const T = ARRAY[a.componentType];
    if (!T) throw new Error('unknown numbers');
    const size = SIZE[a.type];
    const bytes = (T as unknown as { BYTES_PER_ELEMENT: number }).BYTES_PER_ELEMENT;
    const from = start + (v.byteOffset ?? 0);
    if (!v.byteStride) return new BufferAttribute(new T(file, from + (a.byteOffset ?? 0), a.count * size), size, a.normalized);
    const inter = new InterleavedBuffer(new T(file, from, v.byteLength / bytes), v.byteStride / bytes);
    // The attributes share one view: the offset counts from its start.
    const at = (a.byteOffset ?? 0) / bytes;
    return new InterleavedBufferAttribute(inter, size, at, a.normalized);
  };

  const textures = await Promise.all(
    json.textures.map(async (x) => {
      const image = get(json.images, x.extensions.EXT_texture_webp.source);
      const v = get(json.bufferViews, image.bufferView);
      const t = new Texture(await createImageBitmap(new Blob([new Uint8Array(file, start + (v.byteOffset ?? 0), v.byteLength)], { type: image.mimeType })));
      t.flipY = false;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.colorSpace = SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }),
  );
  const material = (i: number) => {
    const m = get(json.materials, i);
    const p = m.pbrMetallicRoughness;
    const [r = 1, g = 1, b = 1] = p.baseColorFactor ?? [];
    return new MeshStandardMaterial({
      color: new Color(r, g, b),
      map: p.baseColorTexture ? get(textures, p.baseColorTexture.index) : null,
      metalness: p.metallicFactor ?? 1,
      roughness: p.roughnessFactor ?? 1,
      side: m.doubleSided ? DoubleSide : FrontSide,
    });
  };

  const geometries = json.meshes.map((m) =>
    m.primitives.map((p) => {
      const g = new BufferGeometry();
      for (const [name, key] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['TEXCOORD_0', 'uv']] as const) {
        const i = p.attributes[name];
        if (i !== undefined) g.setAttribute(key, attribute(i));
      }
      g.setIndex(attribute(p.indices) as BufferAttribute);
      return { g, material: p.material };
    }),
  );
  const group = new Group();
  for (const n of json.nodes) {
    if (n.mesh === undefined) continue;
    const part = new Group();
    part.name = n.name ?? '';
    if (n.translation) part.position.set(...n.translation);
    if (n.rotation) part.quaternion.set(...n.rotation);
    if (n.scale) part.scale.set(...n.scale);
    for (const x of get(geometries, n.mesh)) part.add(new Mesh(x.g, material(x.material)));
    group.add(part);
  }
  return group;
}
