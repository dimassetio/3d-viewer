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

  readonly root: THREE.Group;
  constructor(root: THREE.Group) {
    this.root = root;
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const id = object.userData.viewerId ?? object.uuid;
      this.meshes.set(id, object);
      this.originalMaterials.set(id, object.material);
    });
  }

  select(id: string | null) {
    this.selectedId = id && this.meshes.has(id) ? id : null;
    return this.selection();
  }

  selection(): SelectionInfo | null {
    const mesh = this.selectedId ? this.meshes.get(this.selectedId) : null;
    if (!mesh || !this.selectedId) return null;
    const size = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());
    return { id: this.selectedId, name: mesh.name || `Objek ${[...this.meshes.keys()].indexOf(this.selectedId) + 1}`, color: this.colors.get(this.selectedId) ?? null, dimensions: [size.x, size.z, size.y] };
  }

  setColor(id: string, hex: string) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('Gunakan warna HEX enam digit, misalnya #B6EF78.');
    const mesh = this.meshes.get(id);
    const original = this.originalMaterials.get(id);
    if (!mesh || !original) return;
    this.clearOverride(id);
    const materials = (Array.isArray(original) ? original : [original]).map(source => {
      const material = source.clone();
      if ('color' in material) (material.color as THREE.Color).set(hex);
      if ('map' in material) material.map = null;
      if ('vertexColors' in material) material.vertexColors = false;
      if ('wireframe' in material) material.wireframe = this.wireframe;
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
    this.setWireframe(this.wireframe);
  }

  resetColors() { for (const id of this.meshes.keys()) this.resetColor(id); }
  setWireframe(enabled: boolean) {
    this.wireframe = enabled;
    for (const mesh of this.meshes.values()) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if ('wireframe' in material) material.wireframe = enabled;
      }
    }
  }
  setVisible(id: string, visible: boolean) { const mesh = this.meshes.get(id); if (mesh) mesh.visible = visible; }
  isolate(id: string) { for (const [key, mesh] of this.meshes) mesh.visible = key === id; }
  showAll() { for (const mesh of this.meshes.values()) mesh.visible = true; }
  visibility() { return [...this.meshes].map(([id, mesh]) => ({ id, visible: mesh.visible })); }
  restore() { this.resetColors(); this.selectedId = null; }
}
