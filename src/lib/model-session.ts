import * as THREE from 'three';

export type SelectionInfo = {
  id: string;
  name: string;
  color: string | null;
  dimensions: [number, number, number];
};

/** Owns per-instance presentation edits. Source geometry and materials stay intact. */
export class ModelSession {
  readonly meshes = new Map<string, THREE.Mesh>();
  private originalMaterials = new Map<string, THREE.Material | THREE.Material[]>();
  private overrides = new Map<string, THREE.Material[]>();
  private colors = new Map<string, string>();
  selectedId: string | null = null;
  wireframe = false;
  private clippingPlanes: THREE.Plane[] = [];
  private baseSides = new WeakMap<THREE.Material, THREE.Side>();
  private basePositions = new Map<string, THREE.Vector3>();
  private baseDimensions = new Map<string, [number, number, number]>();
  private baseCenters = new Map<string, THREE.Vector3>();
  private center: THREE.Vector3;
  private span: number;

  readonly root: THREE.Group;
  constructor(root: THREE.Group) {
    this.root = root;
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    this.center = bounds.getCenter(new THREE.Vector3());
    this.span = bounds.getSize(new THREE.Vector3()).length();
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const id = object.userData.viewerId ?? object.uuid;
      this.meshes.set(id, object);
      this.basePositions.set(id, object.position.clone());
      const box = new THREE.Box3().setFromObject(object);
      this.baseCenters.set(id, box.getCenter(new THREE.Vector3()));
      const size = box.getSize(new THREE.Vector3());
      this.baseDimensions.set(id, [size.x, size.z, size.y]);
      this.originalMaterials.set(id, object.material);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) this.baseSides.set(material, material.side);
    });
  }

  select(id: string | null) {
    this.selectedId = id && this.meshes.has(id) ? id : null;
    return this.selection();
  }

  selection(): SelectionInfo | null {
    const mesh = this.selectedId ? this.meshes.get(this.selectedId) : null;
    if (!mesh || !this.selectedId) return null;
    return { id: this.selectedId, name: mesh.name || `Objek ${[...this.meshes.keys()].indexOf(this.selectedId) + 1}`, color: this.colors.get(this.selectedId) ?? null, dimensions: this.baseDimensions.get(this.selectedId)! };
  }

  setColor(id: string, hex: string) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('Gunakan warna HEX enam digit, misalnya #B6EF78.');
    const mesh = this.meshes.get(id);
    const original = this.originalMaterials.get(id);
    if (!mesh || !original) return;
    this.clearOverride(id);
    const materials = (Array.isArray(original) ? original : [original]).map(source => {
      const material = source.clone();
      this.baseSides.set(material, this.baseSides.get(source) ?? source.side);
      if ('color' in material) (material.color as THREE.Color).set(hex);
      if ('map' in material) material.map = null;
      if ('vertexColors' in material) material.vertexColors = false;
      if ('wireframe' in material) material.wireframe = this.wireframe;
      material.clippingPlanes = this.clippingPlanes;
      material.side = this.clippingPlanes.length ? THREE.DoubleSide : this.baseSides.get(material)!;
      material.needsUpdate = true;
      return material;
    });
    this.overrides.set(id, materials);
    mesh.material = Array.isArray(original) ? materials : materials[0];
    this.colors.set(id, hex.toUpperCase());
  }

  private clearOverride(id: string) {
    this.overrides.get(id)?.forEach(material => material.dispose());
    this.overrides.delete(id);
  }

  resetColor(id: string) {
    const mesh = this.meshes.get(id);
    const original = this.originalMaterials.get(id);
    if (!mesh || !original) return;
    this.clearOverride(id);
    mesh.material = original;
    this.colors.delete(id);
    for (const material of Array.isArray(original) ? original : [original]) this.applyPresentation(material);
  }

  resetColors() { for (const id of this.meshes.keys()) this.resetColor(id); }
  private applyPresentation(material: THREE.Material) {
    const side = this.clippingPlanes.length ? THREE.DoubleSide : (this.baseSides.get(material) ?? material.side);
    const changed = (material.clippingPlanes?.length ?? 0) !== this.clippingPlanes.length || material.side !== side || ('wireframe' in material && material.wireframe !== this.wireframe);
    if ('wireframe' in material) material.wireframe = this.wireframe;
    material.clippingPlanes = this.clippingPlanes;
    material.side = side;
    if (changed) material.needsUpdate = true;
  }
  setWireframe(enabled: boolean) {
    this.wireframe = enabled;
    for (const mesh of this.meshes.values()) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        this.applyPresentation(material);
      }
    }
  }
  setClipping(plane: THREE.Plane | null) {
    this.clippingPlanes = plane ? [plane] : [];
    for (const mesh of this.meshes.values()) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        this.applyPresentation(material);
      }
    }
  }
  setVisible(id: string, visible: boolean) { const mesh = this.meshes.get(id); if (mesh) mesh.visible = visible; }
  isolate(id: string) { for (const [key, mesh] of this.meshes) mesh.visible = key === id; }
  showAll() { for (const mesh of this.meshes.values()) mesh.visible = true; }
  visibility() { return [...this.meshes].map(([id, mesh]) => ({ id, visible: mesh.visible })); }
  explode(amount: number) {
    const factor = THREE.MathUtils.clamp(amount, 0, 1);
    for (const [id, mesh] of this.meshes) mesh.position.copy(this.basePositions.get(id)!);
    this.root.updateMatrixWorld(true);
    const movable = [...this.meshes].filter(([, mesh]) => {
      let parent = mesh.parent;
      while (parent && parent !== this.root) { if (parent instanceof THREE.Mesh) return false; parent = parent.parent; }
      return true;
    });
    if (movable.length < 2 || factor === 0) return;
    movable.forEach(([id, mesh], index) => {
      const baseCenter = this.baseCenters.get(id)!;
      const direction = baseCenter.clone().sub(this.center);
      if (direction.lengthSq() < 1e-10) direction.set(Math.cos(index * 2 * Math.PI / movable.length), 0, Math.sin(index * 2 * Math.PI / movable.length));
      const delta = direction.normalize().multiplyScalar(this.span * factor * .75);
      const localStart = mesh.parent!.worldToLocal(baseCenter.clone());
      const localEnd = mesh.parent!.worldToLocal(baseCenter.clone().add(delta));
      mesh.position.copy(this.basePositions.get(id)!).add(localEnd.sub(localStart));
    });
    this.root.updateMatrixWorld(true);
  }
  restore() { this.explode(0); this.resetColors(); this.selectedId = null; }
}
