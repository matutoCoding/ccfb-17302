import { mulberry32 } from './standards';
import type { Equipment, SurfaceSample, Vec3 } from './types';

export type EquipmentShape =
  | {
      kind: 'box';
      size: [number, number, number];
      offset?: [number, number, number];
      color?: [number, number, number];
    }
  | {
      kind: 'cylinder';
      radiusTop: number;
      radiusBottom: number;
      height: number;
      offset?: [number, number, number];
      segments?: number;
      color?: [number, number, number];
    };

export interface EquipmentModel {
  shapes: EquipmentShape[];
  bounds: { radius: number; top: number };
  attachmentPoints: Vec3[];
}

export function defaultEquipmentParams(kind: Equipment['kind']): Record<string, number> {
  switch (kind) {
    case 'transformer':
      return {
        length: 7.8,
        width: 5.4,
        bodyHeight: 4.1,
        bushingHeight: 3.0,
        radiatorDepth: 1.1,
        radiatorHeight: 3.0
      };
    case 'gis':
      return {
        bays: 4,
        baySpacing: 7.5,
        length: 30,
        width: 3.4,
        height: 3.7,
        bushingHeight: 3.2
      };
    case 'gantry':
      return { span: 28, height: 21, columnRadius: 0.42, beamHeight: 1.5, beamWidth: 1.2 };
    case 'busbridge':
      return { length: 14, width: 3.2, supportHeight: 8.5, busHeight: 1.1 };
    case 'outlet':
      return { bayWidth: 14, depth: 34, gantryHeight: 23, apparatusHeight: 5.5 };
  }
}

export function transformLocal(eq: Pick<Equipment, 'x' | 'z' | 'rotation'>, p: Vec3): Vec3 {
  const c = Math.cos(eq.rotation || 0);
  const s = Math.sin(eq.rotation || 0);
  return {
    x: eq.x + c * p.x + s * p.z,
    y: p.y,
    z: eq.z - s * p.x + c * p.z
  };
}

function offsetOf(shape: EquipmentShape): [number, number, number] {
  return shape.offset ?? [0, 0, 0];
}

export function getEquipmentModel(eq: Equipment): EquipmentModel {
  const p = { ...defaultEquipmentParams(eq.kind), ...eq.params };
  const shapes: EquipmentShape[] = [];
  const attachmentPoints: Vec3[] = [];

  if (eq.kind === 'transformer') {
    const L = p.length;
    const W = p.width;
    const H = p.bodyHeight;
    shapes.push({ kind: 'box', size: [L, H, W], offset: [0, H / 2 + 0.5, 0], color: [0.55, 0.62, 0.66] });
    // Radiator banks.
    for (const side of [-1, 1]) {
      shapes.push({
        kind: 'box',
        size: [L * 0.82, p.radiatorHeight, p.radiatorDepth],
        offset: [0, p.radiatorHeight / 2 + 0.5, side * (W / 2 + p.radiatorDepth / 2 - 0.1)],
        color: [0.42, 0.49, 0.53]
      });
    }
    // Conservator and bushings.
    shapes.push({
      kind: 'cylinder',
      radiusTop: 0.55,
      radiusBottom: 0.55,
      height: L * 0.72,
      segments: 20,
      offset: [0, H + 1.1, 0],
      color: [0.62, 0.68, 0.7]
    });
    const busY = H + 0.5 + p.bushingHeight / 2;
    for (const x of [-L * 0.32, 0, L * 0.32]) {
      for (const z of [-W * 0.22, W * 0.22]) {
        shapes.push({
          kind: 'cylinder',
          radiusTop: 0.16,
          radiusBottom: 0.28,
          height: p.bushingHeight,
          segments: 14,
          offset: [x, busY, z],
          color: [0.72, 0.55, 0.36]
        });
        attachmentPoints.push({ x, y: H + 0.5 + p.bushingHeight, z });
      }
    }
    attachmentPoints.push({ x: 0, y: H + 1.9, z: 0 });
  } else if (eq.kind === 'gis') {
    const L = p.length ?? p.bays * p.baySpacing;
    const W = p.width;
    const H = p.height;
    shapes.push({ kind: 'box', size: [L, H, W], offset: [0, H / 2 + 0.35, 0], color: [0.48, 0.61, 0.68] });
    shapes.push({ kind: 'box', size: [L * 0.96, 0.5, W + 0.8], offset: [0, H + 0.55, 0], color: [0.62, 0.68, 0.7] });
    const n = Math.max(2, Math.round(p.bays ?? 4));
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + ((i + 0.5) * L) / n;
      for (const z of [-W * 0.28, W * 0.28]) {
        shapes.push({
          kind: 'cylinder',
          radiusTop: 0.18,
          radiusBottom: 0.3,
          height: p.bushingHeight,
          segments: 14,
          offset: [x, H + 0.8 + p.bushingHeight / 2, z],
          color: [0.76, 0.61, 0.38]
        });
        attachmentPoints.push({ x, y: H + 0.8 + p.bushingHeight, z });
      }
    }
  } else if (eq.kind === 'gantry') {
    const span = p.span;
    const H = p.height;
    const r = p.columnRadius;
    for (const x of [-span / 2, span / 2]) {
      shapes.push({
        kind: 'cylinder',
        radiusTop: r * 0.82,
        radiusBottom: r,
        height: H,
        segments: 18,
        offset: [x, H / 2, 0],
        color: [0.58, 0.66, 0.7]
      });
    }
    shapes.push({
      kind: 'box',
      size: [span + 1.2, p.beamHeight, p.beamWidth],
      offset: [0, H + p.beamHeight / 2, 0],
      color: [0.5, 0.58, 0.63]
    });
    // Lattice impression.
    for (let x = -span / 2 + 2; x < span / 2; x += 4) {
      shapes.push({ kind: 'box', size: [0.16, p.beamHeight + 0.2, 0.18], offset: [x, H + p.beamHeight / 2, p.beamWidth / 2], color: [0.4, 0.47, 0.5] });
    }
    attachmentPoints.push({ x: -span / 2, y: H + p.beamHeight, z: 0 }, { x: span / 2, y: H + p.beamHeight, z: 0 });
  } else if (eq.kind === 'busbridge') {
    const L = p.length;
    const H = p.supportHeight;
    for (const x of [-L / 2, L / 2]) {
      shapes.push({ kind: 'cylinder', radiusTop: 0.3, radiusBottom: 0.42, height: H, segments: 16, offset: [x, H / 2, 0], color: [0.55, 0.62, 0.66] });
    }
    for (const z of [-p.width / 2, p.width / 2]) {
      shapes.push({ kind: 'cylinder', radiusTop: 0.18, radiusBottom: 0.18, height: L, segments: 14, offset: [0, H + p.busHeight, z], color: [0.72, 0.66, 0.48] });
      // Rotate cylinder geometry later? Our cylinders are Y axis. Use box bus instead.
      shapes.push({ kind: 'box', size: [L, 0.22, 0.22], offset: [0, H + p.busHeight + 0.25, z], color: [0.8, 0.72, 0.48] });
    }
    shapes.push({ kind: 'box', size: [L, 0.7, p.width], offset: [0, H + 0.35, 0], color: [0.48, 0.56, 0.6] });
    attachmentPoints.push({ x: 0, y: H + p.busHeight + 0.4, z: 0 });
  } else {
    const W = p.bayWidth;
    const D = p.depth;
    const H = p.gantryHeight;
    // Outlet gantry at far end.
    const gantry = getEquipmentModel({ ...eq, kind: 'gantry', params: { span: W, height: H, columnRadius: 0.4, beamHeight: 1.4, beamWidth: 1.1 } });
    shapes.push(...gantry.shapes);
    // Apparatus bases, disconnectors and breaker.
    shapes.push({ kind: 'box', size: [W * 0.42, 0.7, D * 0.22], offset: [0, 0.35, D * 0.08], color: [0.55, 0.58, 0.58] });
    shapes.push({ kind: 'box', size: [W * 0.28, p.apparatusHeight, 2.2], offset: [0, p.apparatusHeight / 2 + 0.7, D * 0.18], color: [0.47, 0.57, 0.62] });
    for (const x of [-W * 0.28, 0, W * 0.28]) {
      shapes.push({ kind: 'cylinder', radiusTop: 0.14, radiusBottom: 0.24, height: 3.2, segments: 12, offset: [x, 2.3, -D * 0.18], color: [0.74, 0.59, 0.38] });
      attachmentPoints.push({ x, y: 3.9, z: -D * 0.18 });
    }
    attachmentPoints.push({ x: -W / 2, y: H + 1.4, z: 0 }, { x: W / 2, y: H + 1.4, z: 0 });
  }

  let radius = 1;
  let top = 1;
  for (const s of shapes) {
    const o = offsetOf(s);
    if (s.kind === 'box') {
      radius = Math.max(radius, Math.hypot(o[0], o[2]) + Math.hypot(s.size[0] / 2, s.size[2] / 2));
      top = Math.max(top, o[1] + s.size[1] / 2);
    } else {
      radius = Math.max(radius, Math.hypot(o[0], o[2]) + Math.max(s.radiusBottom, s.radiusTop));
      top = Math.max(top, o[1] + s.height / 2);
    }
  }
  return { shapes, bounds: { radius, top }, attachmentPoints };
}

export function shapeArea(shape: EquipmentShape): number {
  if (shape.kind === 'box') {
    const [w, h, d] = shape.size;
    return 2 * (w * h + w * d + h * d);
  }
  const r = shape.radiusBottom;
  const rt = shape.radiusTop;
  const h = shape.height;
  const slant = Math.hypot(h, r - rt);
  return Math.PI * (r + rt) * slant + Math.PI * r * r + Math.PI * rt * rt;
}

function addSample(out: SurfaceSample[], p: Vec3, n: Vec3, area: number, eq: Equipment) {
  const world = transformLocal(eq, p);
  const c = Math.cos(eq.rotation || 0);
  const s = Math.sin(eq.rotation || 0);
  out.push({
    p: world,
    normal: { x: c * n.x + s * n.z, y: n.y, z: -s * n.x + c * n.z },
    area,
    equipmentId: eq.id
  });
}

/** Area-weighted deterministic surface samples. Each sample stores its own area share. */
export function sampleEquipmentSurfaces(eq: Equipment, targetSamples = 720): SurfaceSample[] {
  const model = getEquipmentModel(eq);
  const totalArea = model.shapes.reduce((a, s) => a + shapeArea(s), 0);
  const out: SurfaceSample[] = [];
  const rng = mulberry32([...eq.id].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0);

  for (const shape of model.shapes) {
    const area = shapeArea(shape);
    const count = Math.max(10, Math.round((targetSamples * area) / totalArea));
    const areaPerSample = area / count;
    const o = offsetOf(shape);

    if (shape.kind === 'box') {
      const [w, h, d] = shape.size;
      const faces = [
        { n: [1, 0, 0] as const, area: h * d, make: (u: number, v: number): Vec3 => ({ x: w / 2, y: (u - 0.5) * h, z: (v - 0.5) * d }) },
        { n: [-1, 0, 0] as const, area: h * d, make: (u: number, v: number): Vec3 => ({ x: -w / 2, y: (u - 0.5) * h, z: (v - 0.5) * d }) },
        { n: [0, 1, 0] as const, area: w * d, make: (u: number, v: number): Vec3 => ({ x: (u - 0.5) * w, y: h / 2, z: (v - 0.5) * d }) },
        { n: [0, -1, 0] as const, area: w * d, make: (u: number, v: number): Vec3 => ({ x: (u - 0.5) * w, y: -h / 2, z: (v - 0.5) * d }) },
        { n: [0, 0, 1] as const, area: w * h, make: (u: number, v: number): Vec3 => ({ x: (u - 0.5) * w, y: (v - 0.5) * h, z: d / 2 }) },
        { n: [0, 0, -1] as const, area: w * h, make: (u: number, v: number): Vec3 => ({ x: (u - 0.5) * w, y: (v - 0.5) * h, z: -d / 2 }) }
      ];
      for (const face of faces) {
        const nFace = Math.max(2, Math.round((count * face.area) / area));
        for (let i = 0; i < nFace; i++) {
          const p = face.make(rng(), rng());
          addSample(out, { x: p.x + o[0], y: p.y + o[1], z: p.z + o[2] }, { x: face.n[0], y: face.n[1], z: face.n[2] }, areaPerSample, eq);
        }
      }
    } else {
      const seg = shape.segments ?? 16;
      const sideCount = Math.round(count * 0.78);
      for (let i = 0; i < sideCount; i++) {
        const theta = rng() * Math.PI * 2;
        const t = rng();
        const r = shape.radiusBottom * (1 - t) + shape.radiusTop * t;
        addSample(
          out,
          { x: o[0] + Math.cos(theta) * r, y: o[1] - shape.height / 2 + t * shape.height, z: o[2] + Math.sin(theta) * r },
          { x: Math.cos(theta), y: (shape.radiusBottom - shape.radiusTop) / shape.height, z: Math.sin(theta) },
          areaPerSample,
          eq
        );
      }
      for (const top of [false, true]) {
        const radius = top ? shape.radiusTop : shape.radiusBottom;
        const capCount = Math.max(2, Math.round((count * Math.PI * radius * radius) / area));
        for (let i = 0; i < capCount; i++) {
          const rr = radius * Math.sqrt(rng());
          const th = rng() * Math.PI * 2;
          addSample(
            out,
            { x: o[0] + Math.cos(th) * rr, y: o[1] + (top ? shape.height / 2 : -shape.height / 2), z: o[2] + Math.sin(th) * rr },
            { x: 0, y: top ? 1 : -1, z: 0 },
            areaPerSample,
            eq
          );
        }
      }
      void seg;
    }
  }
  return out;
}

export function equipmentTotalArea(eq: Equipment): number {
  return getEquipmentModel(eq).shapes.reduce((sum, s) => sum + shapeArea(s), 0);
}
