import * as THREE from 'three';
import { parseModel, disposeObject, type Format, type InputUnit, type ModelInfo } from './model.ts';

export type PackedModel = { json: ReturnType<THREE.Object3D['toJSON']>; info: ModelInfo };

/** Called only in the dedicated worker; texture decoding stays in the window. */
export async function packModel(buffer: ArrayBuffer, format: Format, unit: InputUnit): Promise<PackedModel> {
  const originalLoad = THREE.TextureLoader.prototype.load;
  const tasks: Promise<void>[] = [];
  THREE.TextureLoader.prototype.load = function(url, onLoad) {
    if (!/^(blob:|data:)/.test(url)) throw new Error('Model memuat referensi eksternal yang tidak didukung.');
    const texture = new THREE.Texture<HTMLImageElement>();
    tasks.push((async () => {
      const response = await fetch(url);
      const blob = await response.blob();
      texture.userData.localImage = { bytes: await blob.arrayBuffer(), type: blob.type };
      onLoad?.(texture);
    })());
    return texture;
  };
  let root: THREE.Group | null = null;
  try {
    const model = parseModel(buffer, format, unit); root = model.root;
    await Promise.all(tasks);
    const json = root.toJSON();
    // Images are hydrated from embedded bytes after ObjectLoader reconstructs geometry.
    for (const image of (json as typeof json & { images?: { url: unknown }[] }).images ?? []) image.url = {};
    return { json, info: model.info };
  } finally {
    THREE.TextureLoader.prototype.load = originalLoad;
    if (root) disposeObject(root);
  }
}

export async function unpackModel(packed: PackedModel) {
  const root = new THREE.ObjectLoader().parse(packed.json) as THREE.Group;
  const textures = new Set<THREE.Texture>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  try {
    const decoding = await Promise.allSettled([...textures].map(async texture => {
      const image = texture.userData.localImage as { bytes: ArrayBuffer; type: string } | undefined;
      if (!image) return;
      texture.image = await createImageBitmap(new Blob([image.bytes], { type: image.type }), { imageOrientation: texture.flipY ? 'flipY' : 'none', premultiplyAlpha: 'none' });
      delete texture.userData.localImage;
      texture.needsUpdate = true;
    }));
    const failed = decoding.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    root.updateMatrixWorld(true);
    return { root, info: packed.info };
  } catch (error) { disposeObject(root); throw error; }
}
