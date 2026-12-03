import * as THREE from 'three';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { unzipSync, strFromU8 } from 'fflate';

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
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
  resourceUrls.get(root)?.forEach(url => URL.revokeObjectURL(url));
  resourceUrls.delete(root);
}

export function validateFile(file: File) {
  if (!/\.3mf$/i.test(file.name)) throw new Error('Format belum didukung. Pilih file dengan ekstensi .3mf.');
  if (!file.size) throw new Error('File kosong. Pilih file 3MF yang berisi model.');
  if (file.size > 50 * 1024 * 1024) throw new Error('File terlalu besar. Batas ukuran file adalah 50 MB.');
}

/** Parse and normalize without a GPU; used by both the renderer and offline checks. */
export function parseModel(buffer: ArrayBuffer): { root: THREE.Group; info: ModelInfo } {
  let candidate: THREE.Group | null = null;
  const urls = new Set<string>();
  try {
    let expanded = 0;
    const files = unzipSync(new Uint8Array(buffer), { filter: entry => {
      expanded += entry.originalSize;
      if (expanded > 200 * 1024 * 1024) throw new Error('Isi file terlalu besar setelah dekompresi (maksimum 200 MB).');
      return /\.model$/i.test(entry.name);
    } });
    const mainXml = files['3D/3dmodel.model'] ?? Object.values(files)[0];
    if (!mainXml) throw new Error('Arsip tidak berisi model 3MF.');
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
    candidate.updateMatrixWorld(true);
    const objects: ObjectInfo[] = [];
    candidate.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const position = object.geometry.getAttribute('position');
      if (!position || !position.count) return;
      if (!object.material) object.material = new THREE.MeshStandardMaterial({ color: 0xc6d4e5, roughness: .6 });
      const triangles = Math.floor((object.geometry.index?.count ?? position.count) / 3);
      objects.push({ id: object.uuid, name: object.name || `Objek ${objects.length + 1}`, triangles, visible: true });
    });
    if (!objects.length || !objects.some(object => object.triangles > 0)) throw new Error('File tidak berisi mesh yang dapat ditampilkan.');
    const box = new THREE.Box3().setFromObject(candidate);
    const size = box.getSize(new THREE.Vector3());
    if (![...size.toArray(), ...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite) || size.length() === 0) throw new Error('Dimensi geometri model tidak valid.');
    const center = box.getCenter(new THREE.Vector3());
    candidate.position.set(-center.x, -box.min.y, -center.z);
    candidate.updateMatrixWorld(true);
    return { root: candidate, info: { objects, triangles: objects.reduce((sum, object) => sum + object.triangles, 0), dimensions: [size.x, size.z, size.y] } };
  } catch (error) {
    if (candidate) disposeObject(candidate);
    urls.forEach(url => URL.revokeObjectURL(url));
    throw error;
  }
}

export class ViewerEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, .01, 10000);
  private controls: OrbitControls;
  private grid = new THREE.GridHelper(400, 20, 0x46505b, 0x2b333d);
  private model: THREE.Group | null = null;
  private meshes = new Map<string, THREE.Object3D>();
  private bounds = new THREE.Box3();
  private observer: ResizeObserver;
  private frame = 0;
  private disposed = false;
  private lost: (event: Event) => void;
  private container: HTMLElement;

  constructor(container: HTMLElement, onContextLost: () => void) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x171c24, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', 'Preview model 3D interaktif');
    this.renderer.domElement.setAttribute('role', 'img');
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = .09;
    this.camera.position.set(270, 200, 270);
    this.controls.target.set(0, 60, 0);
    this.scene.add(new THREE.HemisphereLight(0xe6efff, 0x657084, 2.5));
    const key = new THREE.DirectionalLight(0xffffff, 3);
    key.position.set(150, 250, 200);
    const fill = new THREE.DirectionalLight(0xabc8ff, 1.8);
    fill.position.set(-180, 120, -120);
    this.scene.add(key, fill, this.grid);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.lost = event => { event.preventDefault(); cancelAnimationFrame(this.frame); onContextLost(); };
    this.renderer.domElement.addEventListener('webglcontextlost', this.lost);
    const animate = () => {
      if (this.disposed) return;
      this.frame = requestAnimationFrame(animate);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    animate();
  }

  private resize() {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  load(buffer: ArrayBuffer): ModelInfo {
    const { root, info } = parseModel(buffer);
    if (this.model) { this.scene.remove(this.model); disposeObject(this.model); }
    this.model = root;
    this.meshes.clear();
    root.traverse(object => { if (object instanceof THREE.Mesh) this.meshes.set(object.uuid, object); });
    this.scene.add(root);
    this.bounds.setFromObject(root);
    const span = Math.max(...info.dimensions, .01);
    this.grid.scale.setScalar(span * 2 / 400);
    this.grid.position.y = -span * .001;
    this.fit('perspective');
    return info;
  }

  fit(view?: View) {
    if (!this.model) return;
    const center = this.bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(this.bounds.getSize(new THREE.Vector3()).length() / 2, .001);
    const vertical = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const horizontal = Math.atan(Math.tan(vertical) * this.camera.aspect);
    const distance = radius / Math.sin(Math.min(vertical, horizontal)) * 1.18;
    const direction = view === 'front' ? new THREE.Vector3(0, 0, 1)
      : view === 'top' ? new THREE.Vector3(0, 1, .0001)
      : view === 'side' ? new THREE.Vector3(1, 0, 0)
      : view === 'perspective' ? new THREE.Vector3(1, .72, 1)
      : this.camera.position.clone().sub(this.controls.target);
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(direction.normalize(), distance);
    this.camera.near = radius / 1000;
    this.camera.far = radius * 1000;
    this.controls.minDistance = radius * .02;
    this.controls.maxDistance = radius * 100;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setGrid(visible: boolean) { this.grid.visible = visible; }
  setWireframe(enabled: boolean) {
    this.model?.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if ('wireframe' in material) material.wireframe = enabled;
      }
    });
  }
  setVisible(id: string, visible: boolean) { const mesh = this.meshes.get(id); if (mesh) mesh.visible = visible; }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.lost);
    if (this.model) disposeObject(this.model);
    this.grid.geometry.dispose();
    (this.grid.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.meshes.clear();
  }
}
