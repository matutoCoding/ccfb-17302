import { catenaryGeometry } from './catenary';
import { getEquipmentModel, transformLocal } from './equipmentModel';
import { mulberry32 } from './standards';
import type {
  Equipment,
  LightningEquipmentStat,
  Site,
  Terminal,
  Vec3
} from './types';

export interface LightningTarget extends Vec3 {
  kind: 'terminal' | 'equipment';
  id: string;
}

export interface LightningEvent {
  x: number;
  z: number;
  current: number;
  strikingDistance: number;
  winner: 'ground' | 'terminal' | 'equipment';
  winnerId?: string;
  point?: Vec3;
}

export interface LightningResult {
  iterations: number;
  equipmentStats: Record<string, LightningEquipmentStat>;
  totalShieldingFailuresPerYear: number;
  terminalStrikes: number;
  groundStrikes: number;
  equipmentStrikes: number;
  points: Array<Vec3 & { equipmentId: string; current: number }>;
  currentBins: number[];
}

/** IEEE-like electro-geometric striking distance. I in kA, rs in m. */
export function strikingDistance(currentKa: number): number {
  return 10 * Math.pow(Math.max(1, currentKa), 0.65);
}

/** Chinese engineering lightning-current exceedance law: lg P(I>I0) = -I/88. */
export function sampleLightningCurrent(rng: () => number, denominator = 88): number {
  const u = Math.max(1e-9, rng());
  return Math.min(300, -denominator * Math.log10(u));
}

export function buildLightningTargets(equipment: Equipment[], terminals: Terminal[]): LightningTarget[] {
  const targets: LightningTarget[] = [];
  for (const t of terminals) {
    if (t.type === 'needle') {
      targets.push({ x: t.x, y: t.tipY, z: t.z, kind: 'terminal', id: t.id });
      // A few points down the rod make side attachment possible.
      for (const ratio of [0.72, 0.88]) {
        targets.push({ x: t.x, y: t.baseY + (t.tipY - t.baseY) * ratio, z: t.z, kind: 'terminal', id: t.id });
      }
    } else {
      const g = catenaryGeometry(t, 10);
      for (const p of g.points) targets.push({ x: p.x, y: p.y, z: p.z, kind: 'terminal', id: t.id });
    }
  }

  for (const eq of equipment) {
    const model = getEquipmentModel(eq);
    for (const p of model.attachmentPoints) {
      targets.push({ ...transformLocal(eq, p), kind: 'equipment', id: eq.id });
    }
    // Top corners/centres provide broad EGM attachment candidates.
    for (const shape of model.shapes) {
      const o = shape.offset ?? [0, 0, 0];
      if (shape.kind === 'box') {
        const [w, h, d] = shape.size;
        const topY = o[1] + h / 2;
        const corners: Array<[number, number]> = [
          [-w / 2, -d / 2],
          [w / 2, -d / 2],
          [-w / 2, d / 2],
          [w / 2, d / 2],
          [0, 0]
        ];
        for (const [lx, lz] of corners) {
          if (topY < 1.2) continue;
          targets.push({ ...transformLocal(eq, { x: o[0] + lx, y: topY, z: o[2] + lz }), kind: 'equipment', id: eq.id });
        }
      } else {
        const topY = o[1] + shape.height / 2;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          targets.push({
            ...transformLocal(eq, { x: o[0] + Math.cos(a) * shape.radiusTop, y: topY, z: o[2] + Math.sin(a) * shape.radiusTop }),
            kind: 'equipment',
            id: eq.id
          });
        }
      }
    }
  }
  return targets;
}

export function runLightningMonteCarlo(
  site: Site,
  equipment: Equipment[],
  terminals: Terminal[],
  iterations = 180000,
  seed = 20261127
): LightningResult {
  const rng = mulberry32(seed);
  const targets = buildLightningTargets(equipment, terminals);
  const eqTargets = targets.filter((t) => t.kind === 'equipment');
  const termTargets = targets.filter((t) => t.kind === 'terminal');
  const denominator = site.lightning.currentExponentDenominator || 88;
  const stats: Record<string, LightningEquipmentStat> = {};
  for (const eq of equipment) {
    stats[eq.id] = { equipmentId: eq.id, annualShieldingFailures: 0, simulatedHits: 0, heat: 0 };
  }

  let terminalStrikes = 0;
  let groundStrikes = 0;
  let equipmentStrikes = 0;
  const points: LightningResult['points'] = [];
  const currentBins = new Array(12).fill(0);

  const halfW = site.width / 2;
  const halfD = site.depth / 2;
  for (let i = 0; i < iterations; i++) {
    const x = (rng() - 0.5) * site.width;
    const z = (rng() - 0.5) * site.depth;
    const current = sampleLightningCurrent(rng, denominator);
    const rs = strikingDistance(current);
    let bestY = rs; // ground leader capture height
    let winner: LightningEvent['winner'] = 'ground';
    let winnerId: string | undefined;
    let winnerPoint: Vec3 | undefined;

    for (const t of termTargets) {
      const dx = x - t.x;
      const dz = z - t.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= rs * rs) {
        const y = t.y + Math.sqrt(rs * rs - d2);
        if (y > bestY) {
          bestY = y;
          winner = 'terminal';
          winnerId = t.id;
          winnerPoint = t;
        }
      }
    }
    for (const t of eqTargets) {
      const dx = x - t.x;
      const dz = z - t.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= rs * rs) {
        const y = t.y + Math.sqrt(rs * rs - d2);
        if (y > bestY) {
          bestY = y;
          winner = 'equipment';
          winnerId = t.id;
          winnerPoint = t;
        }
      }
    }

    if (winner === 'equipment' && winnerId && stats[winnerId]) {
      equipmentStrikes++;
      stats[winnerId].simulatedHits++;
      stats[winnerId].heat++;
      if (points.length < 18000) {
        points.push({ x: winnerPoint?.x ?? x, y: winnerPoint?.y ?? 2, z: winnerPoint?.z ?? z, equipmentId: winnerId, current });
      }
      const bin = Math.min(currentBins.length - 1, Math.floor(current / 25));
      currentBins[bin]++;
    } else if (winner === 'terminal') {
      terminalStrikes++;
    } else {
      groundStrikes++;
    }
  }

  const siteAreaKm2 = (site.width * site.depth) / 1e6;
  const annualFlashes = site.lightning.groundFlashDensity * site.lightning.terrainFactor * siteAreaKm2;
  const scale = annualFlashes / iterations;
  let total = 0;
  for (const eq of equipment) {
    const st = stats[eq.id];
    st.annualShieldingFailures = st.simulatedHits * scale;
    st.heat = st.simulatedHits / Math.max(1, iterations);
    total += st.annualShieldingFailures;
  }

  return {
    iterations,
    equipmentStats: stats,
    totalShieldingFailuresPerYear: total,
    terminalStrikes,
    groundStrikes,
    equipmentStrikes,
    points,
    currentBins
  };
}

/** Generate N GPU-side deterministic prospective strike coordinates/currents. */
export function gpuStrikeVertexShaderHashGlsl(): string {
  return /* glsl */ `
    float hash11(uint n) {
      n = (n << 13u) ^ n;
      n = n * (n * n * 1597334677u + 60493u);
      return float(n & 0x00ffffffu) / 16777215.0;
    }
    vec2 hash21(uint n) {
      return vec2(hash11(n), hash11(n + 191919u));
    }
    float currentFromU(float u, float denominator) {
      return min(300.0, -denominator * log(max(1e-6, u)) / log(10.0));
    }
  `;
}
