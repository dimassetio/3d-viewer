import * as THREE from 'three';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { unzipSync, strFromU8 } from 'fflate';
import { XMLValidator } from 'fast-xml-parser';

export type View = 'perspective' | 'front' | 'top' | 'side';
export type ObjectInfo = { id: string; name: string; triangles: number; visible: boolean };
export type ModelInfo = { objects: ObjectInfo[]; triangles: number; dimensions: [number, number, number] };

const units: Record<string, number> = { micron: .001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

const resourceUrls = new WeakMap<THREE.Object3D, Set<string>>();

export function disposeObject(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  textures.forEach(texture => { if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close(); texture.dispose(); });
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
  resourceUrls.get(root)?.forEach(url => URL.revokeObjectURL(url));
  resourceUrls.delete(root);
}

export function validateFile(file: File) {
  if (!/\.(3mf|stl|obj)$/i.test(file.name)) throw new Error('Format belum didukung. Pilih file dengan ekstensi .3mf, .stl, atau .obj.');
  if (!file.size) throw new Error('File kosong. Pilih file 3MF yang berisi model.');
  if (file.size > 50 * 1024 * 1024) throw new Error('File terlalu besar. Batas ukuran file adalah 50 MB.');
}

/** Parse and normalize without a GPU; used by both the renderer and offline checks. */
export type Format = '3mf' | 'stl' | 'obj';
export type InputUnit = 'mm' | 'cm' | 'in';
export function parseModel(buffer: ArrayBuffer, format: Format = '3mf', inputUnit: InputUnit = 'mm'): { root: THREE.Group; info: ModelInfo } {
  let candidate: THREE.Group | null = null;
  const urls = new Set<string>();
  try {
    if (format !== '3mf') {
      if (format === 'stl') {
        const geometry = new STLLoader().parse(buffer);
        const material = new THREE.MeshStandardMaterial({ color: 0xc6d4e5, roughness: .6, vertexColors: !!geometry.getAttribute('color') });
        candidate = new THREE.Group(); candidate.add(new THREE.Mesh(geometry, material));
      } else candidate = new OBJLoader().parse(new TextDecoder().decode(buffer));
      candidate.rotation.x = -Math.PI / 2;
      candidate.scale.setScalar(inputUnit === 'cm' ? 10 : inputUnit === 'in' ? 25.4 : 1);
      return normalizeModel(candidate);
    }
    let expanded = 0;
    const files = unzipSync(new Uint8Array(buffer), { filter: entry => {
      expanded += entry.originalSize;
      if (expanded > 200 * 1024 * 1024) throw new Error('Isi file terlalu besar setelah dekompresi (maksimum 200 MB).');
      return /\.model$/i.test(entry.name);
    } });
    const mainXml = files['3D/3dmodel.model'] ?? Object.values(files)[0];
    if (!mainXml) throw new Error('Arsip tidak berisi model 3MF.');
    for (const content of Object.values(files)) if (XMLValidator.validate(strFromU8(content)) !== true) throw new Error('Data XML model tidak valid.');
    const xml = new DOMParser().parseFromString(strFromU8(mainXml), 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('Data XML model tidak valid.');
    const unit = xml.documentElement.getAttribute('unit') ?? 'millimeter';
    if (!Object.hasOwn(units, unit)) throw new Error('Satuan model tidak didukung.');
    const manager = new THREE.LoadingManager();
    manager.setURLModifier(url => {
      if (/^blob:/i.test(url)) { urls.add(url); return url; }
      if (/^data:/i.test(url)) return url;
      throw new Error('Model memuat referensi eksternal yang tidak didukung.');
    });
    manager.onError = url => { if (urls.has(url)) { URL.revokeObjectURL(url); urls.delete(url); } };
    candidate = new ThreeMFLoader(manager).parse(buffer);
    resourceUrls.set(candidate, urls);
    candidate.rotation.x = -Math.PI / 2;
    candidate.scale.setScalar(units[unit]);
    return normalizeModel(candidate);
  } catch (error) {
    if (candidate) disposeObject(candidate);
    urls.forEach(url => URL.revokeObjectURL(url));
    throw error;
  }
}

export function normalizeModel(candidate: THREE.Group): { root: THREE.Group; info: ModelInfo } {
    candidate.updateMatrixWorld(true);
    const objects: ObjectInfo[] = [];
    candidate.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const position = object.geometry.getAttribute('position');
      if (!position || !position.count) return;
      if (!object.material) object.material = new THREE.MeshStandardMaterial({ color: 0xc6d4e5, roughness: .6 });
      const triangles = Math.floor((object.geometry.index?.count ?? position.count) / 3);
      const id = `mesh-${objects.length}`;
      object.userData.viewerId = id;
      objects.push({ id, name: object.name || `Objek ${objects.length + 1}`, triangles, visible: true });
    });
    if (!objects.length || !objects.some(object => object.triangles > 0)) throw new Error('File tidak berisi mesh yang dapat ditampilkan.');
    const box = new THREE.Box3().setFromObject(candidate);
    const size = box.getSize(new THREE.Vector3());
    if (![...size.toArray(), ...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite) || size.length() === 0) throw new Error('Dimensi geometri model tidak valid.');
    const center = box.getCenter(new THREE.Vector3());
    candidate.position.set(-center.x, -box.min.y, -center.z);
    candidate.updateMatrixWorld(true);
    return { root: candidate, info: { objects, triangles: objects.reduce((sum, object) => sum + object.triangles, 0), dimensions: [size.x, size.z, size.y] } };
}

