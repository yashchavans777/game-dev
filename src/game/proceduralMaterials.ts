import * as THREE from 'three';

/** r/g/b: 0..255, h: height 0..1, rough: 0..1 */
interface Sample { r: number; g: number; b: number; h: number; rough: number; }
type Painter = (u: number, v: number) => Sample;
interface Maps { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; }

export interface CafeMaterialLibrary {
  woodFloor: THREE.MeshStandardMaterial;
  officeFloor: THREE.MeshStandardMaterial;
  wallPlaster: THREE.MeshStandardMaterial;
  woodCounter: THREE.MeshStandardMaterial;
  woodTable: THREE.MeshStandardMaterial;
  counterTop: THREE.MeshStandardMaterial;
  brushedSteel: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshPhysicalMaterial;
  fabricChair: (tint: number) => THREE.MeshStandardMaterial;
}

let library: CafeMaterialLibrary | null = null;
const textures: THREE.Texture[] = [];
const materials: THREE.Material[] = [];

// ---- Seamless noise ----
function hash(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Tileable value noise: fx/fy are whole cell counts across the texture. */
function noise(u: number, v: number, fx: number, fy: number): number {
  const x = u * fx;
  const y = v * fy;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = THREE.MathUtils.smoothstep(x - x0, 0, 1);
  const ty = THREE.MathUtils.smoothstep(y - y0, 0, 1);
  const at = (i: number, j: number): number => hash(((i % fx) + fx) % fx, ((j % fy) + fy) % fy);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(at(x0, y0), at(x0 + 1, y0), tx),
    THREE.MathUtils.lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx),
    ty,
  );
}

function makeMaps(size: number, paint: Painter): Maps {
  const layers = [0, 1, 2].map(() => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create 2D context for procedural texture.');
    return { canvas, ctx, image: ctx.createImageData(size, size) };
  });
  const [albedo, bump, rough] = layers as [(typeof layers)[0], (typeof layers)[0], (typeof layers)[0]];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const s = paint(x / size, y / size);
      const i = (y * size + x) * 4;
      albedo.image.data.set([s.r, s.g, s.b, 255], i);
      const h = s.h * 255;
      bump.image.data.set([h, h, h, 255], i);
      const q = s.rough * 255;
      rough.image.data.set([q, q, q, 255], i);
    }
  }

  const toTexture = (layer: (typeof layers)[0], colorSpace: THREE.ColorSpace): THREE.CanvasTexture => {
    layer.ctx.putImageData(layer.image, 0, 0);
    const tex = new THREE.CanvasTexture(layer.canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = colorSpace;
    tex.anisotropy = 4;
    textures.push(tex);
    return tex;
  };

  return {
    map: toTexture(albedo, THREE.SRGBColorSpace),
    bumpMap: toTexture(bump, THREE.NoColorSpace),
    roughnessMap: toTexture(rough, THREE.NoColorSpace),
  };
}

const shade = (rgb: [number, number, number], k: number, h: number, rough: number): Sample => ({
  r: rgb[0] * k, g: rgb[1] * k, b: rgb[2] * k, h, rough,
});

// ---- Painters ----
const plankPainter: Painter = (u, v) => {
  const rows = 12;
  const row = Math.floor(v * rows);
  const x = (u * 2 + hash(row, 7)) % 2; // two boards per row, staggered
  const tone = 0.86 + hash(row, Math.floor(x) + 20) * 0.26;
  const wobble = noise(u, v, 6, 24) * 3;
  const grain = noise(u, v + wobble / 180, 5, 180);
  const seam = (v * rows) % 1 < 0.04 || x % 1 < 0.006;
  if (seam) return shade([62, 40, 24], 1, 0.15, 0.72);
  return shade([174, 120, 72], tone * (0.86 + grain * 0.28), 0.7 + grain * 0.12, 0.42 + grain * 0.16);
};

const tilePainter: Painter = (u, v) => {
  const n = 3;
  const grout = (u * n) % 1 < 0.02 || (v * n) % 1 < 0.02;
  const speck = noise(u, v, 128, 128);
  if (grout) return shade([92, 94, 98], 0.9 + speck * 0.2, 0.2, 0.92);
  const tone = 0.93 + hash(Math.floor(u * n), Math.floor(v * n)) * 0.12;
  const cloud = noise(u, v, 12, 12);
  return shade([148, 152, 158], tone * (0.88 + cloud * 0.14 + speck * 0.1), 0.75 + speck * 0.05, 0.5 + cloud * 0.14);
};

const plasterPainter: Painter = (u, v) => {
  const fine = noise(u, v, 160, 160);
  const broad = noise(u, v, 14, 14);
  return shade([248, 246, 242], 0.93 + broad * 0.05 + fine * 0.03, fine * 0.6 + broad * 0.4, 0.82 + fine * 0.1);
};

const timberPainter: Painter = (u, v) => {
  const warp = noise(u, v, 4, 6) * 0.05;
  const fibre = noise(u, v + warp, 4, 128);
  const ring = 0.5 + 0.5 * Math.sin((v + warp * 2) * Math.PI * 28);
  const k = 0.72 + fibre * 0.38 + ring * 0.14;
  return shade([135, 85, 50], k, 0.4 + fibre * 0.4, 0.52 + (1 - fibre) * 0.16);
};

const marblePainter: Painter = (u, v) => {
  const warp = noise(u, v, 5, 5) * 0.22 + noise(u, v, 17, 17) * 0.06;
  const vein = Math.pow(1 - Math.abs(Math.sin((u + v + warp * 2) * Math.PI * 2)), 14);
  const cloud = noise(u, v, 9, 9);
  return shade([246, 243, 236], 0.95 + cloud * 0.05 - vein * 0.24, 0.5, 0.24 + vein * 0.08 + cloud * 0.04);
};

const steelPainter: Painter = (u, v) => {
  const line = noise(u, v, 3, 256);
  return shade([214, 220, 228], 0.88 + line * 0.14, line, 0.28 + line * 0.12);
};

const powderPainter: Painter = (u, v) => {
  const g = noise(u, v, 128, 128);
  return shade([52, 58, 68], 0.9 + g * 0.2, g, 0.45 + g * 0.1);
};

const weavePainter: Painter = (u, v) => {
  const over = (Math.floor(u * 64) + Math.floor(v * 64)) % 2 === 0;
  const thread = Math.sin(((over ? u : v) * 64 % 1) * Math.PI);
  const fuzz = noise(u, v, 128, 128);
  return shade([236, 236, 236], 0.8 + thread * 0.14 + fuzz * 0.1, thread * 0.8 + fuzz * 0.2, 0.85 + fuzz * 0.1);
};

/** tile = metres covered by one texture repeat; grain = run wood along a face's longest side. */
function standard(
  maps: Maps,
  tile: number,
  params: THREE.MeshStandardMaterialParameters,
  grain = false,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ ...maps, roughness: 1, metalness: 0, ...params });
  mat.userData = { tile, grain };
  materials.push(mat);
  return mat;
}

export function createCafeMaterialLibrary(): CafeMaterialLibrary {
  if (library) return library;

  const timber = makeMaps(512, timberPainter);
  const weave = makeMaps(256, weavePainter);
  const fabrics = new Map<number, THREE.MeshStandardMaterial>();
  const windowGlass = new THREE.MeshPhysicalMaterial({
    color: 0xe6f2ff,
    transparent: true,
    opacity: 0.18,
    roughness: 0.08,
    metalness: 0,
    ior: 1.5,
    clearcoat: 0.5,
    clearcoatRoughness: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(windowGlass);

  library = {
    woodFloor: standard(makeMaps(512, plankPainter), 2.4, { bumpScale: 0.8 }),
    officeFloor: standard(makeMaps(512, tilePainter), 1.8, { bumpScale: 1 }),
    wallPlaster: standard(makeMaps(512, plasterPainter), 2, { color: 0xf1e8dc, bumpScale: 0.6 }),
    woodCounter: standard(timber, 1.4, { bumpScale: 0.5 }, true),
    woodTable: standard(timber, 1.4, { color: 0xa89080, bumpScale: 0.5 }, true),
    counterTop: standard(makeMaps(512, marblePainter), 2.2, { metalness: 0.02 }),
    brushedSteel: standard(makeMaps(512, steelPainter), 1, { metalness: 0.85, bumpScale: 0.25 }),
    darkMetal: standard(makeMaps(256, powderPainter), 0.5, { metalness: 0.65, bumpScale: 0.3 }),
    windowGlass,
    fabricChair: (tint: number) => {
      let mat = fabrics.get(tint);
      if (!mat) {
        mat = standard(weave, 0.4, { color: tint, bumpScale: 0.8 });
        fabrics.set(tint, mat);
      }
      return mat;
    },
  };
  return library;
}

/**
 * Rescales UVs to real-world size on every box/cylinder using a library material,
 * so textures never stretch. Call once, after all meshes are built.
 */
export function applyWorldScaleUVs(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    const tile: unknown = obj.material.userData['tile'];
    const geom: unknown = obj.geometry;
    if (typeof tile !== 'number') return;
    if (!(geom instanceof THREE.BoxGeometry || geom instanceof THREE.CylinderGeometry)) return;
    if (geom.userData['worldUVs']) return; // cloned meshes share geometry
    geom.userData['worldUVs'] = true;

    const grain = obj.material.userData['grain'] === true;
    const uv = geom.getAttribute('uv');
    const normal = geom.getAttribute('normal');
    for (let i = 0; i < uv.count; i += 1) {
      let w: number;
      let h: number;
      if (geom instanceof THREE.BoxGeometry) {
        const p = geom.parameters;
        const sideX = Math.abs(normal.getX(i)) > 0.5;
        const sideY = Math.abs(normal.getY(i)) > 0.5;
        w = sideX ? p.depth : p.width;
        h = sideY ? p.depth : p.height;
      } else {
        const p = geom.parameters;
        const cap = Math.abs(normal.getY(i)) > 0.99;
        const r = Math.max(p.radiusTop, p.radiusBottom);
        w = cap ? r * 2 : Math.PI * 2 * r;
        h = cap ? r * 2 : p.height;
      }
      const u = (uv.getX(i) * w) / tile;
      const v = (uv.getY(i) * h) / tile;
      if (grain && h > w) uv.setXY(i, v, u);
      else uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
  });
}

export function disposeProceduralMaterials(): void {
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  textures.length = 0;
  materials.length = 0;
  library = null;
}