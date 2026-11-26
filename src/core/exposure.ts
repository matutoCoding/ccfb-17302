import { equipmentTotalArea, sampleEquipmentSurfaces } from './equipmentModel';
import {
  buildProtectionModel,
  bridgeHeightAt,
  singleEnvelopeHeight,
  type ProtectionModel
} from './rollingSphere';
import type { Equipment, ExposureStat, Terminal, Vec3 } from './types';

export function terminalsCoveringPoint(
  p: Vec3,
  model: ProtectionModel,
  epsilon = 0.05
): Set<string> {
  const ids = new Set<string>();
  for (const n of model.nodes) {
    const e = singleEnvelopeHeight(p.x, p.z, n, model.radius);
    if (e.active && p.y <= e.height + epsilon) ids.add(n.terminalId);
  }
  for (const b of model.bridges) {
    const h = bridgeHeightAt(b, p.x, p.z);
    if (Number.isFinite(h) && p.y <= h + epsilon) {
      ids.add(b.terminalIds[0]);
      ids.add(b.terminalIds[1]);
    }
  }
  return ids;
}

export function calculateEquipmentExposure(
  equipment: Equipment,
  terminals: Terminal[],
  radius: number,
  sampleCount = 620
): ExposureStat {
  const model = buildProtectionModel(terminals, radius, { wireSamples: 18, maxBridges: 80 });
  return calculateEquipmentExposureWithModel(equipment, model, sampleCount);
}

export function calculateEquipmentExposureWithModel(
  equipment: Equipment,
  model: ProtectionModel,
  sampleCount = 620
): ExposureStat {
  const samples = sampleEquipmentSurfaces(equipment, sampleCount);
  const totalArea = equipmentTotalArea(equipment);
  let weightSum = 0;
  let exposedWeight = 0;
  let exposedCount = 0;
  let worstPoint: Vec3 | undefined;
  let worstY = -Infinity;
  const contributions = new Map<string, number>();

  for (const s of samples) {
    const w = s.area;
    weightSum += w;
    const covering = terminalsCoveringPoint(s.p, model);
    let height = 0;
    for (const n of model.nodes) {
      const e = singleEnvelopeHeight(s.p.x, s.p.z, n, model.radius);
      if (e.active) height = Math.max(height, e.height);
    }
    for (const b of model.bridges) {
      const h = bridgeHeightAt(b, s.p.x, s.p.z);
      if (Number.isFinite(h)) height = Math.max(height, h);
    }
    const isProtected = s.p.y <= height + 0.04;
    if (!isProtected) {
      exposedCount++;
      exposedWeight += w;
      if (s.p.y > worstY) {
        worstY = s.p.y;
        worstPoint = s.p;
      }
    }
    for (const id of covering) contributions.set(id, (contributions.get(id) ?? 0) + w);
  }

  const exposedRatio = weightSum > 0 ? exposedWeight / weightSum : 0;
  const terminalContributions = [...contributions.entries()]
    .map(([terminalId, weight]) => ({
      terminalId,
      count: weight,
      ratio: weightSum > 0 ? weight / weightSum : 0
    }))
    .sort((a, b) => b.count - a.count);

  return {
    equipmentId: equipment.id,
    totalArea,
    exposedArea: totalArea * exposedRatio,
    protectedArea: totalArea * (1 - exposedRatio),
    exposedRatio,
    sampleCount: samples.length,
    exposedCount,
    protectingTerminalIds: terminalContributions.map((c) => c.terminalId),
    terminalContributions,
    worstPoint
  };
}

export function calculateAllExposure(
  equipment: Equipment[],
  terminals: Terminal[],
  radius: number,
  sampleCount = 520
): Record<string, ExposureStat> {
  const model = buildProtectionModel(terminals, radius, { wireSamples: 18, maxBridges: 80 });
  const out: Record<string, ExposureStat> = {};
  for (const eq of equipment) {
    out[eq.id] = calculateEquipmentExposureWithModel(eq, model, sampleCount);
  }
  return out;
}

export function collectExposedPoints(
  equipment: Equipment[],
  terminals: Terminal[],
  radius: number,
  sampleCount = 260
): Array<Vec3 & { equipmentId: string }> {
  const model = buildProtectionModel(terminals, radius, { wireSamples: 14, bridges: false });
  const points: Array<Vec3 & { equipmentId: string }> = [];
  for (const eq of equipment) {
    for (const s of sampleEquipmentSurfaces(eq, sampleCount)) {
      let h = 0;
      for (const n of model.nodes) {
        const e = singleEnvelopeHeight(s.p.x, s.p.z, n, radius);
        if (e.active) h = Math.max(h, e.height);
      }
      if (s.p.y > h + 0.05) points.push({ ...s.p, equipmentId: eq.id });
    }
  }
  return points;
}
