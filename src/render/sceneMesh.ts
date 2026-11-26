import { getEquipmentModel, transformLocal, type EquipmentShape } from '../core/equipmentModel';
import { catenaryGeometry } from '../core/catenary';
import type { Equipment, Terminal } from '../core/types';

export interface SceneMeshData {
  positions: number[];
  normals: number[];
  colors: number[];
  equipmentIds: number[];
}

function pushVertex(data: SceneMeshData, p: [number, number, number], n: [number, number, number], c: [number, number, number], id = -1) {
  data.positions.push(p[0], p[1], p[2]);
  data.normals.push(n[0], n[1], n[2]);
  data.colors.push(c[0], c[1], c[2]);
  data.equipmentIds.push(id);
}

function addBox(data: SceneMeshData, shape: Extract<EquipmentShape, { kind: 'box' }>, id: number, eq?: Equipment) {
  const [w, h, d] = shape.size;
  const o = shape.offset ?? [0, 0, 0];
  const c = shape.color ?? [0.6, 0.65, 0.68];
  const corners = [
    [-w / 2, -h / 2, -d / 2], [w / 2, -h / 2, -d / 2], [w / 2, h / 2, -d / 2], [-w / 2, h / 2, -d / 2],
    [-w / 2, -h / 2, d / 2], [w / 2, -h / 2, d / 2], [w / 2, h / 2, d / 2], [-w / 2, h / 2, d / 2]
  ].map((q) => {
    const local = { x: q[0] + o[0], y: q[1] + o[1], z: q[2] + o[2] };
    return eq ? transformLocal(eq, local) : local;
  }) as Array<{ x: number; y: number; z: number }>;
  const faces: Array<[number, number, number, number, [number, number, number]]> = [
    [0, 3, 2, 1, [0, 0, -1]], [4, 5, 6, 7, [0, 0, 1]],
    [0, 4, 7, 3, [-1, 0, 0]], [1, 2, 6, 5, [1, 0, 0]],
    [3, 7, 6, 2, [0, 1, 0]], [0, 1, 5, 4, [0, -1, 0]]
  ];
  const transformNormal = (n: [number, number, number]): [number, number, number] => {
    if (!eq?.rotation) return n;
    const co = Math.cos(eq.rotation);
    const si = Math.sin(eq.rotation);
    return [co * n[0] + si * n[2], n[1], -si * n[0] + co * n[2]];
  };
  for (const [a, b, cc, dd, nLocal] of faces) {
    const n = transformNormal(nLocal);
    for (const idx of [a, b, cc, a, cc, dd]) {
      const p = corners[idx];
      pushVertex(data, [p.x, p.y, p.z], n, c, id);
    }
  }
}

function addCylinder(data: SceneMeshData, shape: Extract<EquipmentShape, { kind: 'cylinder' }>, id: number, eq?: Equipment) {
  const seg = shape.segments ?? 16;
  const o = shape.offset ?? [0, 0, 0];
  const c = shape.color ?? [0.62, 0.67, 0.7];
  const rB = shape.radiusBottom;
  const rT = shape.radiusTop;
  const h = shape.height;
  const toWorld = (lx: number, ly: number, lz: number) => {
    const local = { x: lx + o[0], y: ly + o[1], z: lz + o[2] };
    return eq ? transformLocal(eq, local) : local;
  };
  const normal = (nx: number, ny: number, nz: number): [number, number, number] => {
    let n: [number, number, number] = [nx, ny, nz];
    if (eq?.rotation) {
      const co = Math.cos(eq.rotation);
      const si = Math.sin(eq.rotation);
      n = [co * nx + si * nz, ny, -si * nx + co * nz];
    }
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / len, n[1] / len, n[2] / len];
  };
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const co0 = Math.cos(a0), si0 = Math.sin(a0), co1 = Math.cos(a1), si1 = Math.sin(a1);
    const p0 = toWorld(co0 * rB, -h / 2, si0 * rB);
    const p1 = toWorld(co1 * rB, -h / 2, si1 * rB);
    const p2 = toWorld(co1 * rT, h / 2, si1 * rT);
    const p3 = toWorld(co0 * rT, h / 2, si0 * rT);
    const n0 = normal(co0, (rB - rT) / h, si0);
    const n1 = normal(co1, (rB - rT) / h, si1);
    for (const [p, n] of [[p0, n0], [p1, n1], [p2, n1], [p0, n0], [p2, n1], [p3, n0]] as const) {
      pushVertex(data, [p.x, p.y, p.z], n, c, id);
    }
    // top cap
    const top = toWorld(0, h / 2, 0);
    const t0 = toWorld(co0 * rT, h / 2, si0 * rT);
    const t1 = toWorld(co1 * rT, h / 2, si1 * rT);
    for (const p of [top, t1, t0]) pushVertex(data, [p.x, p.y, p.z], [0, 1, 0], c, id);
    // bottom cap
    const bot = toWorld(0, -h / 2, 0);
    const b0 = toWorld(co0 * rB, -h / 2, si0 * rB);
    const b1 = toWorld(co1 * rB, -h / 2, si1 * rB);
    for (const p of [bot, b0, b1]) pushVertex(data, [p.x, p.y, p.z], [0, -1, 0], c, id);
  }
}

export function buildEquipmentMesh(equipment: Equipment[]): SceneMeshData {
  const data: SceneMeshData = { positions: [], normals: [], colors: [], equipmentIds: [] };
  equipment.forEach((eq, index) => {
    const model = getEquipmentModel(eq);
    for (const shape of model.shapes) {
      if (shape.kind === 'box') addBox(data, shape, index, eq);
      else addCylinder(data, shape, index, eq);
    }
  });
  return data;
}

export interface LineMeshData {
  positions: number[];
  colors: number[];
}

function addSegment(lines: LineMeshData, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, color: [number, number, number]) {
  lines.positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
  lines.colors.push(...color, ...color);
}

export function buildTerminalLines(terminals: Terminal[]): LineMeshData {
  const lines: LineMeshData = { positions: [], colors: [] };
  for (const t of terminals) {
    if (t.type === 'needle') {
      addSegment(lines, { x: t.x, y: t.baseY, z: t.z }, { x: t.x, y: t.tipY, z: t.z }, [1, 0.38, 0.12]);
      // Small crossarm.
      addSegment(lines, { x: t.x - 0.8, y: t.tipY - 0.6, z: t.z }, { x: t.x + 0.8, y: t.tipY - 0.6, z: t.z }, [1, 0.55, 0.18]);
    } else {
      const g = catenaryGeometry(t, 56);
      for (let i = 1; i < g.points.length; i++) {
        addSegment(lines, g.points[i - 1], g.points[i], [0.95, 0.78, 0.25]);
      }
    }
  }
  return lines;
}

export function buildGroundLines(width: number, depth: number): LineMeshData {
  const lines: LineMeshData = { positions: [], colors: [] };
  const c: [number, number, number] = [0.28, 0.38, 0.42];
  for (let x = -width / 2; x <= width / 2 + 0.1; x += 10) addSegment(lines, { x, y: 0.02, z: -depth / 2 }, { x, y: 0.02, z: depth / 2 }, c);
  for (let z = -depth / 2; z <= depth / 2 + 0.1; z += 10) addSegment(lines, { x: -width / 2, y: 0.02, z }, { x: width / 2, y: 0.02, z }, c);
  const border: [number, number, number] = [0.35, 0.75, 0.9];
  const y = 0.04;
  addSegment(lines, { x: -width / 2, y, z: -depth / 2 }, { x: width / 2, y, z: -depth / 2 }, border);
  addSegment(lines, { x: width / 2, y, z: -depth / 2 }, { x: width / 2, y, z: depth / 2 }, border);
  addSegment(lines, { x: width / 2, y, z: depth / 2 }, { x: -width / 2, y, z: depth / 2 }, border);
  addSegment(lines, { x: -width / 2, y, z: depth / 2 }, { x: -width / 2, y, z: -depth / 2 }, border);
  return lines;
}
