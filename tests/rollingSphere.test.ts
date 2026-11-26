import { describe, expect, it } from 'vitest';
import { catenaryGeometry } from '../src/core/catenary';
import { calculateAllExposure, calculateEquipmentExposure } from '../src/core/exposure';
import { createDemoProject } from '../src/core/seed';
import {
  brokenLineRadius,
  compareSingleMethod,
  rollingRadiusAtHeight
} from '../src/core/rollingSphere';
import type { WireSpan } from '../src/core/types';

describe('rolling sphere formula and CPU ray-march mirror', () => {
  it.each([
    [25, 30],
    [25, 45],
    [22, 45],
    [20, 60],
    [30, 60]
  ])('single needle h=%s R=%s stays within 5 cm at every height', (h, R) => {
    const heights = Array.from({ length: 18 }, (_, i) => 1 + i * ((h - 1.5) / 17));
    const rows = compareSingleMethod(heights, h, R);
    for (const row of rows) {
      expect(row.formula).toBeGreaterThanOrEqual(0);
      expect(row.rayMarchErrorCm).toBeLessThan(5);
    }
  });

  it('matches the textbook zero and mid-height values', () => {
    const R = 45;
    const h = 25;
    expect(rollingRadiusAtHeight(h, 0, R)).toBeCloseTo(Math.sqrt(h * (2 * R - h)), 8);
    expect(rollingRadiusAtHeight(h, h, R)).toBeCloseTo(0, 8);
    expect(rollingRadiusAtHeight(h, h + 1, R)).toBe(0);
  });

  it('uses the same perpendicular radius for one horizontal shield wire', () => {
    const h = 22;
    const R = 45;
    for (const hx of [2, 5, 8, 12, 16, 20]) {
      const formula = rollingRadiusAtHeight(h, hx, R);
      // A horizontal wire is locally a point at elevation h in the perpendicular
      // section, so the CPU ray-march mirror must meet the same 5 cm budget.
      const marched = compareSingleMethod([hx], h, R)[0].marched;
      expect(Math.abs(formula - marched) * 100).toBeLessThan(5);
      expect(formula).toBeGreaterThan(0);
    }
  });

  it('broken-line method is continuous at h/2', () => {
    const h = 25;
    const upper = brokenLineRadius(h, h / 2 + 0.001);
    const lower = brokenLineRadius(h, h / 2 - 0.001);
    expect(Math.abs(upper - lower)).toBeLessThan(0.05);
    expect(brokenLineRadius(h, 0)).toBeCloseTo(1.5 * h, 5);
  });
});

describe('catenary', () => {
  const wire: WireSpan = {
    id: 'w1', siteId: 's', type: 'wire', name: 'w',
    start: { x: 0, z: 0, y: 22 }, end: { x: 50, z: 0, y: 22 },
    tension: 18000, referenceTemperature: 15, temperature: 35,
    unitWeight: 11.8, areaMm2: 185, elasticModulusGpa: 65, thermalExpansion: 1.9e-5
  };

  it('produces a curved sag rather than a straight line', () => {
    const g = catenaryGeometry(wire, 64);
    expect(g.horizontalLength).toBeCloseTo(50, 5);
    expect(g.sag).toBeGreaterThan(0.15);
    expect(g.sag).toBeLessThan(2.5);
    expect(g.points[0].y).toBeCloseTo(22, 6);
    expect(g.points.at(-1)!.y).toBeCloseTo(22, 6);
    const mid = g.points[32];
    expect(mid.y).toBeLessThan(22 - g.sag * 0.9);
  });

  it('hotter temperature lowers effective tension and increases sag', () => {
    const hot = catenaryGeometry({ ...wire, temperature: 55 }, 32);
    const cold = catenaryGeometry({ ...wire, temperature: -10 }, 32);
    expect(hot.effectiveTension).toBeLessThan(cold.effectiveTension);
    expect(hot.sag).toBeGreaterThan(cold.sag);
  });
});

describe('demo substation', () => {
  it('contains at least a dozen needles and six wire spans', () => {
    const p = createDemoProject();
    expect(p.terminals.filter((t) => t.type === 'needle').length).toBeGreaterThanOrEqual(12);
    expect(p.terminals.filter((t) => t.type === 'wire').length).toBeGreaterThanOrEqual(6);
  });

  it('leaves the planned expansion outlet as an exposed dead corner', () => {
    const p = createDemoProject();
    const dead = p.equipment.find((e) => e.name.includes('未保护'))!;
    const stat = calculateEquipmentExposure(dead, p.terminals, p.site.lightning.rollingRadius, 500);
    expect(stat.exposedRatio).toBeGreaterThan(0.08);
  });

  it('keeps the legacy 220kV yard essentially protected while expansion remains bad', () => {
    const p = createDemoProject();
    const stats = calculateAllExposure(p.equipment, p.terminals, p.site.lightning.rollingRadius, 420);
    for (const eq of p.equipment) {
      const ratio = stats[eq.id].exposedRatio;
      if (eq.bay === '扩建区' || eq.name.includes('扩建 GIS 母线桥')) {
        expect(ratio).toBeGreaterThan(0.2);
      } else {
        expect(ratio).toBeLessThan(0.06);
      }
    }
  });
});
