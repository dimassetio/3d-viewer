import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { MeshBVH } from 'three-mesh-bvh';
import { disposeObject, type ModelInfo } from './model.ts';
import { fitDistance } from './view-utils.ts';
import { alignedPose, attachStatus, flatFaces, minJointArea, planarFace, separatedPose, type Anchor, type AttachStatus } from './assembly.ts';

export type Slot = 'A' | 'B';
export type TransformMode = 'translate' | 'rotate';
export type AssemblyState = {
  loaded: Record<Slot, boolean>;
  names: Record<Slot, string>;
  anchors: Record<Slot, boolean>;
  selected: Slot | null;
  picking: Slot | null;
  status: AttachStatus;
  collision: boolean;
  colliding: boolean;
};

type Item = { wrapper: THREE.Group; model: THREE.Group; info: ModelInfo; name: string; anchor: { point: THREE.Vector3; normal: THREE.Vector3 } | null; marker: THREE.Group | null; bvhs: { mesh: THREE.Mesh; bvh: MeshBVH }[] };
type Pose = { position: THREE.Vector3; quaternion: THREE.Quaternion };

const SLOTS: Slot[] = ['A', 'B'];
const COLORS: Record<Slot, number> = { A: 0x6fb2ff, B: 0xffa95c };
const GAP = 30;
const SEAT_GAP = .05;

/** One scene that holds two independently movable models for fit and joint simulation. */
export class AssemblyEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, .01, 10000);
  private orbit: OrbitControls;
  private transform: TransformControls;
  private grid = new THREE.GridHelper(1000, 50, 0x46505b, 0x2b333d);
  private items = new Map<Slot, Item>();
  private selected: Slot | null = null;
  private picking: Slot | null = null;
  private selectionBox = new THREE.BoxHelper(new THREE.Group(), 0xb6ef78);
  private raycaster = new THREE.Raycaster();
  private pointerStart: { x: number; y: number; id: number } | null = null;
  /** Disabled by default and not exposed in the UI (too heavy on weaker devices); archived as git tag archive/collision-mode. */
  private collision = false;
  private colliding = false;
  private lastValid: Pose | null = null;
  private tween: { slot: Slot; target: Pose } | null = null;
  private observer: ResizeObserver;
  private frame = 0;
  private disposed = false;
  private container: HTMLElement;
  private lost: (event: Event) => void;
  onState: ((state: AssemblyState) => void) | null = null;
  onNotice: ((message: string) => void) | null = null;
  private hover: THREE.Mesh | null = null;

  constructor(container: HTMLElement, onContextLost: () => void, rendererFactory: () => THREE.WebGLRenderer = () => new THREE.WebGLRenderer({ antialias: true, alpha: true })) {
    this.container = container;
    this.renderer = rendererFactory();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x171c24, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', 'Ruang rakit dua model 3D');
    this.renderer.domElement.setAttribute('role', 'img');
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true; this.orbit.dampingFactor = .09;
    this.transform = new TransformControls(this.camera, this.renderer.domElement);
    this.transform.setSpace('world');
    this.transform.addEventListener('dragging-changed', event => { this.orbit.enabled = !(event as unknown as { value: boolean }).value; this.emit(); });
    this.transform.addEventListener('objectChange', this.changed);
    this.scene.add(this.transform.getHelper());
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);
    this.camera.position.set(260, 190, 260);
    this.orbit.target.set(0, 40, 0);
    this.scene.add(new THREE.HemisphereLight(0xe6efff, 0x657084, 2.5));
    const key = new THREE.DirectionalLight(0xffffff, 3); key.position.set(150, 250, 200);
    const fill = new THREE.DirectionalLight(0xabc8ff, 1.8); fill.position.set(-180, 120, -120);
    this.scene.add(key, fill, this.grid);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.pointerDown);
    dom.addEventListener('pointerup', this.pointerUp);
    dom.addEventListener('pointercancel', this.pointerCancel);
    dom.addEventListener('pointermove', this.pointerMove);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.lost = event => { event.preventDefault(); cancelAnimationFrame(this.frame); onContextLost(); };
    dom.addEventListener('webglcontextlost', this.lost);
    const animate = () => {
      if (this.disposed) return;
      this.frame = requestAnimationFrame(animate);
      this.stepTween();
      this.orbit.update();
      this.renderer.render(this.scene, this.camera);
    };
    animate();
  }

  private changed = () => {
    const slot = this.selected, item = slot ? this.items.get(slot) : null;
    if (slot && item && this.collision && this.items.size === 2) {
      item.wrapper.updateMatrixWorld(true);
      const hit = this.overlaps(slot);
      if (hit && this.lastValid && !this.colliding) {
        item.wrapper.position.copy(this.lastValid.position);
        item.wrapper.quaternion.copy(this.lastValid.quaternion);
        item.wrapper.updateMatrixWorld(true);
      } else {
        this.colliding = hit;
        this.lastValid = { position: item.wrapper.position.clone(), quaternion: item.wrapper.quaternion.clone() };
      }
    }
    this.refreshSelectionBox(); this.emit();
  };

  /** True when the meshes of `slot` pass through the meshes of the other model. */
  private overlaps(slot: Slot): boolean {
    const a = this.items.get(slot), b = this.items.get(slot === 'A' ? 'B' : 'A');
    if (!a || !b) return false;
    for (const item of [a, b]) if (!item.bvhs.length) item.model.traverse(object => { if (object instanceof THREE.Mesh) item.bvhs.push({ mesh: object, bvh: new MeshBVH(object.geometry) }); });
    a.wrapper.updateMatrixWorld(true); b.wrapper.updateMatrixWorld(true);
    const toB = new THREE.Matrix4();
    for (const x of a.bvhs) for (const y of b.bvhs) {
      toB.copy(y.mesh.matrixWorld).invert().multiply(x.mesh.matrixWorld);
      if (y.bvh.intersectsGeometry(x.mesh.geometry, toB)) return true;
    }
    return false;
  }
  setCollision(on: boolean) { this.collision = on; this.colliding = on && this.items.size === 2 && !!this.selected && this.overlaps(this.selected); this.emit(); }
  private pointerDown = (event: PointerEvent) => {
    // A press on a gizmo handle belongs to the transform controls, not to selection.
    this.pointerStart = event.button === 0 && event.isPrimary && !(this.transform.dragging || this.transform.axis) ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null;
  };
  private pointerCancel = () => { this.pointerStart = null; };
  private pointerUp = (event: PointerEvent) => {
    const start = this.pointerStart; this.pointerStart = null;
    if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.camera);
    const slots = this.picking ? [this.picking] : SLOTS.filter(slot => this.items.has(slot));
    for (const slot of slots) this.items.get(slot)!.wrapper.updateMatrixWorld(true);
    const hits = slots.flatMap(slot => this.raycaster.intersectObject(this.items.get(slot)!.wrapper, true).map(hit => ({ slot, hit }))).sort((x, y) => x.hit.distance - y.hit.distance);
    const first = hits[0];
    if (this.picking) {
      if (!first || !(first.hit.object instanceof THREE.Mesh) || first.hit.faceIndex == null) return;
      const anchor = planarFace(first.hit.object, first.hit.faceIndex);
      if (!anchor) return;
      if (anchor.area < minJointArea(first.hit.object)) { this.onNotice?.('Bidang terlalu kecil untuk titik sambung. Pilih bidang datar yang lebih besar, misalnya cincin di ujung unit, atau pakai "Cari sambungan otomatis".'); return; }
      this.setAnchor(this.picking, anchor);
      this.clearHover();
      this.picking = null;
      this.select(first.slot);
      return;
    }
    this.select(first ? first.slot : null);
  };

  private pointerMove = (event: PointerEvent) => {
    if (!this.picking || event.buttons) { if (!this.picking) this.clearHover(); return; }
    const item = this.items.get(this.picking);
    if (!item) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.camera.updateMatrixWorld(true); item.wrapper.updateMatrixWorld(true);
    this.raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.camera);
    const hit = this.raycaster.intersectObject(item.wrapper, true)[0];
    if (!hit || !(hit.object instanceof THREE.Mesh) || hit.faceIndex == null) { this.clearHover(); return; }
    const face = planarFace(hit.object, hit.faceIndex);
    if (!face) { this.clearHover(); return; }
    this.showHover(hit.object, face.faces, face.area >= minJointArea(hit.object) ? COLORS[this.picking] : 0x8a94a3);
  };
  private showHover(mesh: THREE.Mesh, faces: number[], color: number) {
    this.clearHover();
    const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
    const points: number[] = [];
    const v = new THREE.Vector3();
    for (const face of faces) for (let k = 0; k < 3; k++) { v.fromBufferAttribute(position, index ? index.getX(face * 3 + k) : face * 3 + k).applyMatrix4(mesh.matrixWorld); points.push(v.x, v.y, v.z); }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const overlay = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .65, side: THREE.DoubleSide, depthTest: false }));
    overlay.renderOrder = 15; overlay.matrixAutoUpdate = false;
    this.scene.add(overlay); this.hover = overlay;
  }
  private clearHover() {
    if (!this.hover) return;
    this.scene.remove(this.hover); this.hover.geometry.dispose(); (this.hover.material as THREE.Material).dispose(); this.hover = null;
  }

  private resize() {
    const width = Math.max(this.container.clientWidth, 1), height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); this.renderer.setSize(width, height);
  }

  state(): AssemblyState {
    const a = this.worldAnchor('A'), b = this.worldAnchor('B');
    return {
      loaded: { A: this.items.has('A'), B: this.items.has('B') },
      names: { A: this.items.get('A')?.name ?? '', B: this.items.get('B')?.name ?? '' },
      anchors: { A: !!this.items.get('A')?.anchor, B: !!this.items.get('B')?.anchor },
      selected: this.selected, picking: this.picking, status: attachStatus(a, b), collision: this.collision, colliding: this.collision && this.colliding,
    };
  }
  private emit() { this.onState?.(this.state()); }

  addModel(slot: Slot, { root, info }: { root: THREE.Group; info: ModelInfo }, name: string) {
    this.removeModel(slot, false);
    const tint = new THREE.Color(COLORS[slot]);
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const tinted = (Array.isArray(object.material) ? object.material : [object.material]).map(source => {
        const material = source.clone();
        if ('color' in material) (material.color as THREE.Color).lerp(tint, .5);
        return material;
      });
      object.material = Array.isArray(object.material) ? tinted : tinted[0];
    });
    const wrapper = new THREE.Group();
    wrapper.add(root);
    this.scene.add(wrapper);
    this.items.set(slot, { wrapper, model: root, info, name, anchor: null, marker: null, bvhs: [] });
    this.layout(slot);
    this.select(slot);
    this.fit();
  }

  removeModel(slot: Slot, notify = true) {
    const item = this.items.get(slot);
    if (!item) return;
    if (this.selected === slot) this.select(null, false);
    if (this.tween?.slot === slot) this.tween = null;
    if (this.picking === slot) this.picking = null;
    this.clearMarker(item);
    this.scene.remove(item.wrapper);
    disposeObject(item.wrapper);
    this.items.delete(slot);
    if (notify) this.emit();
  }

  private layout(slot: Slot) {
    const item = this.items.get(slot)!;
    const size = new THREE.Box3().setFromObject(item.model).getSize(new THREE.Vector3());
    item.wrapper.position.set((slot === 'A' ? -1 : 1) * (size.x / 2 + GAP), 0, 0);
    item.wrapper.quaternion.identity();
    item.wrapper.updateMatrixWorld(true);
    this.refreshSelectionBox();
  }
  resetPositions() { this.tween = null; for (const slot of this.items.keys()) this.layout(slot); this.select(this.selected, false); this.fit(); this.emit(); }

  select(slot: Slot | null, notify = true) {
    this.selected = slot && this.items.has(slot) ? slot : null;
    if (this.selected) { this.transform.attach(this.items.get(this.selected)!.wrapper); (this.selectionBox.material as THREE.LineBasicMaterial).color.setHex(COLORS[this.selected]); }
    else this.transform.detach();
    const w = this.selected ? this.items.get(this.selected)?.wrapper : null;
    this.lastValid = w ? { position: w.position.clone(), quaternion: w.quaternion.clone() } : null;
    this.colliding = !!this.selected && this.items.size === 2 && this.overlaps(this.selected);
    this.refreshSelectionBox();
    if (notify) this.emit();
  }
  private refreshSelectionBox() {
    const item = this.selected ? this.items.get(this.selected) : null;
    this.selectionBox.visible = !!item;
    if (item) { item.wrapper.updateMatrixWorld(true); this.selectionBox.setFromObject(item.wrapper); }
  }
  setMode(mode: TransformMode) { this.transform.setMode(mode); }
  setSnap(step: number) {
    this.transform.setTranslationSnap(step > 0 ? step : null);
    this.transform.setRotationSnap(step > 0 ? THREE.MathUtils.degToRad(15) : null);
  }
  setGrid(visible: boolean) { this.grid.visible = visible; }

  // --- joint faces ---------------------------------------------------------
  startPicking(slot: Slot | null) { this.picking = slot && this.items.has(slot) ? slot : null; if (!this.picking) this.clearHover(); this.emit(); }
  private setAnchor(slot: Slot, world: Anchor) {
    const item = this.items.get(slot)!;
    item.wrapper.updateMatrixWorld(true);
    const inverse = item.wrapper.matrixWorld.clone().invert();
    item.anchor = { point: world.point.clone().applyMatrix4(inverse), normal: world.normal.clone().transformDirection(inverse) };
    this.clearMarker(item);
    const span = new THREE.Box3().setFromObject(item.model).getSize(new THREE.Vector3()).length();
    const marker = new THREE.Group();
    const arrow = new THREE.ArrowHelper(item.anchor.normal, item.anchor.point, span * .09, COLORS[slot], span * .03, span * .018);
    (arrow.line.material as THREE.Material).depthTest = false; (arrow.cone.material as THREE.Material).depthTest = false;
    arrow.renderOrder = 20;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(span * .008, 14, 10), new THREE.MeshBasicMaterial({ color: COLORS[slot], depthTest: false }));
    dot.position.copy(item.anchor.point); dot.renderOrder = 21;
    marker.add(arrow, dot); item.wrapper.add(marker); item.marker = marker;
    this.emit();
  }
  /**
   * Heuristic for chainable units: the two largest flat faces of a model that face away from each other
   * are its ends. The larger one (pin side) goes on A, the other (socket side) on B.
   */
  autoJoint(): boolean {
    const a = this.items.get('A'), b = this.items.get('B');
    if (!a || !b) return false;
    const ends = (item: Item) => {
      let mesh: THREE.Mesh | null = null;
      item.model.traverse(object => { if (!mesh && object instanceof THREE.Mesh) mesh = object; });
      if (!mesh) return null;
      item.wrapper.updateMatrixWorld(true);
      const faces = flatFaces(mesh, minJointArea(mesh));
      let best: { first: (typeof faces)[number]; second: (typeof faces)[number] } | null = null, score = 0;
      faces.forEach((first, i) => faces.slice(i + 1).forEach(second => {
        const size = Math.min(first.area, second.area);
        if (first.normal.dot(second.normal) < -.98 && size > score) { score = size; best = { first, second }; }
      }));
      if (!best) return null;
      const { first, second } = best as { first: (typeof faces)[number]; second: (typeof faces)[number] };
      return first.area >= second.area ? { first, second } : { first: second, second: first };
    };
    const ea = ends(a), eb = ends(b);
    if (!ea || !eb) { this.onNotice?.('Tidak ditemukan dua ujung datar yang berlawanan pada kedua model. Pilih bidang sambung secara manual.'); return false; }
    this.setAnchor('A', ea.first);
    this.setAnchor('B', eb.second);
    return true;
  }

  clearAnchor(slot: Slot) {
    const item = this.items.get(slot);
    if (!item) return;
    item.anchor = null; this.clearMarker(item); this.emit();
  }
  private clearMarker(item: Item) {
    if (!item.marker) return;
    item.wrapper.remove(item.marker);
    item.marker.traverse(object => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) material.dispose();
    });
    item.marker = null;
  }
  private worldAnchor(slot: Slot): Anchor | null {
    const item = this.items.get(slot);
    if (!item?.anchor) return null;
    item.wrapper.updateMatrixWorld(true);
    return { point: item.anchor.point.clone().applyMatrix4(item.wrapper.matrixWorld), normal: item.anchor.normal.clone().transformDirection(item.wrapper.matrixWorld) };
  }

  /** Moves `moving` so its joint face meets the other model's face. Returns false when a face is missing. */
  attach(moving: Slot): boolean {
    const fixedSlot: Slot = moving === 'A' ? 'B' : 'A';
    const m = this.worldAnchor(moving), f = this.worldAnchor(fixedSlot);
    const item = this.items.get(moving);
    if (!m || !f || !item) return false;
    // Leave a hair of air between the faces: exactly coplanar faces would count as a collision.
    const pose = alignedPose(item.wrapper, m, f);
    pose.position.addScaledVector(f.normal, SEAT_GAP);
    this.animate(moving, pose);
    return true;
  }
  /** Slides `moving` away from the joint along the other model's face normal. */
  detach(moving: Slot, distance: number): boolean {
    const fixedSlot: Slot = moving === 'A' ? 'B' : 'A';
    const item = this.items.get(moving), other = this.items.get(fixedSlot);
    if (!item || !other) return false;
    const f = this.worldAnchor(fixedSlot);
    const normal = f?.normal ?? item.wrapper.position.clone().sub(other.wrapper.position).setY(0).normalize();
    if (normal.lengthSq() === 0) normal.set(1, 0, 0);
    this.animate(moving, separatedPose(item.wrapper, { point: f?.point ?? other.wrapper.position.clone(), normal }, distance));
    return true;
  }
  private animate(slot: Slot, target: Pose) {
    this.select(slot, false);
    this.tween = { slot, target: { position: target.position.clone(), quaternion: target.quaternion.clone() } };
  }
  private stepTween() {
    if (!this.tween) return;
    const item = this.items.get(this.tween.slot);
    if (!item) { this.tween = null; return; }
    const { target } = this.tween;
    item.wrapper.position.lerp(target.position, .22);
    item.wrapper.quaternion.slerp(target.quaternion, .22);
    const done = item.wrapper.position.distanceTo(target.position) < .005 && item.wrapper.quaternion.angleTo(target.quaternion) < 1e-4;
    if (done) { item.wrapper.position.copy(target.position); item.wrapper.quaternion.copy(target.quaternion); this.tween = null; this.select(this.selected, false); }
    item.wrapper.updateMatrixWorld(true);
    this.refreshSelectionBox();
    if (done || Math.random() < .3) this.emit();
  }

  // --- view ---------------------------------------------------------------
  fit() {
    const bounds = new THREE.Box3();
    for (const item of this.items.values()) { item.wrapper.updateMatrixWorld(true); bounds.union(new THREE.Box3().setFromObject(item.wrapper)); }
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, .001);
    const direction = this.camera.position.clone().sub(this.orbit.target);
    if (direction.lengthSq() < 1e-6) direction.set(1, .72, 1);
    this.orbit.target.copy(center);
    this.camera.position.copy(center).addScaledVector(direction.normalize(), fitDistance(bounds, this.camera.aspect, this.camera.fov));
    this.camera.near = radius / 1000; this.camera.far = radius * 1000;
    this.orbit.minDistance = radius * .05; this.orbit.maxDistance = radius * 100;
    this.camera.updateProjectionMatrix(); this.orbit.update();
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

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.pointerDown);
    dom.removeEventListener('pointerup', this.pointerUp);
    dom.removeEventListener('pointercancel', this.pointerCancel);
    dom.removeEventListener('pointermove', this.pointerMove);
    this.clearHover();
    dom.removeEventListener('webglcontextlost', this.lost);
    this.transform.removeEventListener('objectChange', this.changed);
    this.transform.detach(); this.transform.dispose();
    this.orbit.dispose();
    for (const slot of [...this.items.keys()]) this.removeModel(slot, false);
    this.selectionBox.geometry.dispose(); (this.selectionBox.material as THREE.Material).dispose();
    this.grid.geometry.dispose(); (this.grid.material as THREE.Material).dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); dom.remove();
  }
}
