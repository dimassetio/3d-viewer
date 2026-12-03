import * as THREE from 'three';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { unzipSync, strFromU8 } from 'fflate';
import { ModelSession, type SelectionInfo } from './model-session.ts';
import { defaultSection, sectionPlane, makeMeasurement, formatLength, type Section, type Unit, type Measurement } from './inspection.ts';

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
  private session: ModelSession | null = null;
  private selectionBox = new THREE.BoxHelper(new THREE.Group(), 0xb6ef78);
  private raycaster = new THREE.Raycaster();
  private pointerStart: { x: number; y: number; id: number } | null = null;
  onSelection: ((selection: SelectionInfo | null) => void) | null = null;
  onMeasurements: ((measurements: Measurement[], pending: boolean) => void) | null = null;
  private measureMode = false;
  private measurements: Measurement[] = [];
  private measureStart: THREE.Vector3 | null = null;
  private measurementLayer = new THREE.Group();
  private section: Section = { ...defaultSection };
  private plane: THREE.Plane | null = null;
  private unit: Unit = 'mm';
  private measurementId = 0;
  private pointerDown = (event: PointerEvent) => {
    if (event.button === 0 && event.isPrimary) this.pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    else this.pointerStart = null;
  };
  private pointerCancel = () => { this.pointerStart = null; };
  private pointerUp = (event: PointerEvent) => {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.camera);
    const targets = [...(this.session?.meshes.values() ?? [])].filter(mesh => mesh.visible);
    const hit = this.raycaster.intersectObjects(targets, false).find(hit => !this.plane || this.plane.distanceToPoint(hit.point) >= -1e-7);
    if (this.measureMode) {
      if (!hit) return;
      if (this.measureStart) {
        this.measurements.push(makeMeasurement(++this.measurementId, this.measureStart, hit.point));
        this.measureStart = null;
      } else this.measureStart = hit.point.clone();
      this.drawMeasurements();
      return;
    }
    this.select(hit ? hit.object.userData.viewerId : null);
  };

  constructor(container: HTMLElement, onContextLost: () => void) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x171c24, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.localClippingEnabled = true;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', 'Preview model 3D interaktif');
    this.renderer.domElement.setAttribute('role', 'img');
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.renderer.domElement.addEventListener('pointerdown', this.pointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.pointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.pointerCancel);
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);
    this.scene.add(this.measurementLayer);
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
    if (this.model) { this.session?.restore(); this.scene.remove(this.model); disposeObject(this.model); }
    this.model = root;
    this.session = new ModelSession(root);
    this.clearMeasurements();
    this.select(null);
    this.meshes.clear();
    root.traverse(object => { if (object instanceof THREE.Mesh) this.meshes.set(object.userData.viewerId, object); });
    this.scene.add(root);
    this.bounds.setFromObject(root);
    this.setSection(this.section);
    const span = Math.max(...info.dimensions, .01);
    this.grid.scale.setScalar(span * 2 / 400);
    this.grid.position.y = -span * .001;
    this.fit('perspective');
    return info;
  }

  fit(view?: View, bounds = this.bounds) {
    if (!this.model) return;
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, .001);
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
  setSection(section: Section) {
    this.section = { ...section };
    this.plane = sectionPlane(this.bounds, section);
    this.session?.setClipping(this.plane);
  }
  setMeasureMode(enabled: boolean) { this.measureMode = enabled; this.measureStart = null; this.drawMeasurements(); }
  setUnit(unit: Unit) { this.unit = unit; this.drawMeasurements(); }
  clearMeasurements() { this.measurements = []; this.measureStart = null; this.drawMeasurements(); }
  private clearMeasurementLayer() {
    while (this.measurementLayer.children.length) {
      const child = this.measurementLayer.children[0] as THREE.Mesh | THREE.Sprite;
      this.measurementLayer.remove(child);
      if ('geometry' in child) child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if ('map' in material) (material.map as THREE.Texture | null)?.dispose();
        material.dispose();
      }
    }
  }
  private drawMeasurements() {
    this.clearMeasurementLayer();
    const span = Math.max(this.bounds.getSize(new THREE.Vector3()).length(), 1);
    const dot = (position: THREE.Vector3) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(span * .004, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd18a, depthTest: false }));
      mesh.position.copy(position); mesh.renderOrder = 10; this.measurementLayer.add(mesh);
    };
    if (this.measureStart) dot(this.measureStart);
    for (const measurement of this.measurements) {
      const start = new THREE.Vector3(...measurement.start), end = new THREE.Vector3(...measurement.end);
      dot(start); dot(end);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([start, end]), new THREE.LineBasicMaterial({ color: 0xffd18a, depthTest: false }));
      line.renderOrder = 10; this.measurementLayer.add(line);
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 96;
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#19212eee'; context.fillRect(0, 0, 512, 96);
        context.font = '36px Arial'; context.fillStyle = '#ffdda7'; context.textAlign = 'center'; context.textBaseline = 'middle';
        context.fillText(formatLength(measurement.distance, this.unit), 256, 48);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false }));
        sprite.position.copy(start).add(end).multiplyScalar(.5); sprite.position.y += span * .025;
        sprite.scale.set(span * .25, span * .047, 1); sprite.renderOrder = 11; this.measurementLayer.add(sprite);
      }
    }
    this.onMeasurements?.([...this.measurements], !!this.measureStart);
  }
  async capture(): Promise<HTMLCanvasElement> {
    this.renderer.render(this.scene, this.camera);
    const output = document.createElement('canvas');
    output.width = this.renderer.domElement.width; output.height = this.renderer.domElement.height;
    const context = output.getContext('2d');
    if (!context) throw new Error('Gambar tidak dapat dibuat.');
    context.fillStyle = '#171e28'; context.fillRect(0, 0, output.width, output.height);
    context.drawImage(this.renderer.domElement, 0, 0);
    return output;
  }
  setWireframe(enabled: boolean) {
    this.session?.setWireframe(enabled);
  }
  select(id: string | null) {
    const selection = this.session?.select(id) ?? null;
    const mesh = selection ? this.session?.meshes.get(selection.id) : null;
    this.selectionBox.visible = !!mesh?.visible;
    if (mesh) this.selectionBox.setFromObject(mesh);
    this.onSelection?.(selection);
  }
  setColor(hex: string) { if (this.session?.selectedId) { this.session.setColor(this.session.selectedId, hex); this.select(this.session.selectedId); } }
  resetColor(all = false) { if (all) this.session?.resetColors(); else if (this.session?.selectedId) this.session.resetColor(this.session.selectedId); this.select(this.session?.selectedId ?? null); }
  focusSelected() { const id = this.session?.selectedId; const mesh = id ? this.session?.meshes.get(id) : null; if (mesh) { mesh.visible = true; this.fit(undefined, new THREE.Box3().setFromObject(mesh)); this.select(id!); } }
  isolateSelected() { if (this.session?.selectedId) this.session.isolate(this.session.selectedId); this.select(this.session?.selectedId ?? null); }
  showAll() { this.session?.showAll(); this.select(this.session?.selectedId ?? null); }
  visibility() { return this.session?.visibility() ?? []; }
  setVisible(id: string, visible: boolean) { this.session?.setVisible(id, visible); this.select(this.session?.selectedId ?? null); }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.pointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.pointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.pointerCancel);
    this.selectionBox.geometry.dispose();
    this.clearMeasurementLayer();
    (this.selectionBox.material as THREE.Material).dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.lost);
    this.session?.restore();
    if (this.model) disposeObject(this.model);
    this.grid.geometry.dispose();
    (this.grid.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.meshes.clear();
  }
}
