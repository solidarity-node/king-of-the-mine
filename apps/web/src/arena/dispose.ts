import * as THREE from "three";

// What the GPU holds for a model: its geometries, its materials and their
// textures, an instanced mesh's instance buffers, a light's shadow map. A
// model taken out of a scene keeps all of it until it is disposed. Some of
// it is shared by many models (the kit's caches: see Toolkit.shared): a
// model's removal leaves that to the kit's own dispose (disposeShared).

/** Something the GPU holds, that frees itself. */
interface Disposable {
  dispose(): void;
}

/** The textures a material draws with: its map, its normal map, its emissive map… */
function texturesOf(material: THREE.Material): THREE.Texture[] {
  return Object.values(material).filter((value): value is THREE.Texture => value instanceof THREE.Texture);
}

/**
 * Frees what the GPU holds for `root` and everything under it, except what
 * `shared` lists: geometries, materials and their textures, instance
 * buffers and shadow maps. Each is freed once, however many meshes use it.
 * The caller takes `root` out of its scene.
 */
export function disposeObject(root: THREE.Object3D, shared: ReadonlySet<object> = new Set()) {
  const freed = new Set<Disposable>();
  const free = (resource: Disposable) => {
    if (shared.has(resource) || freed.has(resource)) return;
    freed.add(resource);
    resource.dispose();
  };
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
      free(object.geometry);
      const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        for (const texture of texturesOf(material)) free(texture);
        free(material);
      }
    }
    // An instanced mesh's own buffers (its matrices and colours), and a light's shadow map.
    if (object instanceof THREE.InstancedMesh || object instanceof THREE.Light) free(object);
  });
}
