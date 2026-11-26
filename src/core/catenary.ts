import { clamp } from './standards';
import type { CatenaryPoint, WireSpan } from './types';

export interface CatenaryGeometry {
  horizontalLength: number;
  slopeLength: number;
  a: number;
  k: number;
  q: number;
  effectiveTension: number;
  sag: number;
  lowestY: number;
  length: number;
  points: CatenaryPoint[];
}

export function horizontalSpan(wire: Pick<WireSpan, 'start' | 'end'>): number {
  return Math.hypot(wire.end.x - wire.start.x, wire.end.z - wire.start.z);
}

/** Arc length of a catenary with horizontal tension H and weight per metre w. */
export function catenaryLength(span: number, deltaY: number, H: number, w: number): number {
  if (span <= 1e-6) return Math.abs(deltaY);
  const a = Math.max(H / Math.max(w, 1e-6), 0.05);
  const q = span / (2 * a);
  const denom = 2 * a * Math.sinh(q);
  const k = Math.abs(deltaY) > 1e-8 ? Math.asinh(clamp(deltaY / denom, -1e6, 1e6)) : 0;
  return a * (Math.sinh(q + k) - Math.sinh(k - q));
}

/**
 * Approximate conductor state equation. The supplied tension is the initial
 * horizontal tension at referenceTemperature; heating grows the unstressed
 * length and therefore lowers the checked-temperature tension.
 */
export function tensionAtTemperature(wire: WireSpan): number {
  const L = horizontalSpan(wire);
  const dy = wire.end.y - wire.start.y;
  const EA =
    Math.max(wire.elasticModulusGpa, 1) * 1e9 * Math.max(wire.areaMm2, 1) * 1e-6;
  const H0 = Math.max(wire.tension, 1);
  const T0 = wire.referenceTemperature ?? wire.temperature;
  const alpha = wire.thermalExpansion || 1.9e-5;
  const w = Math.max(wire.unitWeight, 0.1);

  const length0 = catenaryLength(L, dy, H0, w);
  const unstressed = length0 / (1 + H0 / EA);
  const target = unstressed * (1 + alpha * (wire.temperature - T0));

  let lo = Math.max(50, w * L * 0.05);
  let hi = Math.max(2e6, H0 * 4);
  const value = (H: number) => catenaryLength(L, dy, H, w) / (1 + H / EA);
  // g(H) is decreasing.
  if (value(lo) < target) return lo;
  if (value(hi) > target) return hi;
  for (let i = 0; i < 44; i++) {
    const mid = (lo + hi) / 2;
    if (value(mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function catenaryGeometry(wire: WireSpan, segments = 48): CatenaryGeometry {
  const dx = wire.end.x - wire.start.x;
  const dz = wire.end.z - wire.start.z;
  const span = Math.hypot(dx, dz);
  const dy = wire.end.y - wire.start.y;
  const H = tensionAtTemperature(wire);
  const w = Math.max(wire.unitWeight, 0.1);
  const a = Math.max(H / w, 0.05);
  const q = span > 1e-6 ? span / (2 * a) : 0;
  const k = Math.abs(dy) > 1e-8 && q > 1e-8
    ? Math.asinh(clamp(dy / (2 * a * Math.sinh(q)), -1e6, 1e6))
    : 0;
  const c = wire.start.y - a * Math.cosh(k - q);
  const ux = span > 1e-6 ? dx / span : 0;
  const uz = span > 1e-6 ? dz / span : 0;

  const yAt = (distance: number) => {
    const u = span > 1e-6 ? distance / a - q : -q;
    return a * Math.cosh(u + k) + c;
  };
  const sAt = (distance: number) =>
    span > 1e-6 ? a * (Math.sinh(distance / a - q + k) - Math.sinh(k - q)) : 0;

  const points: CatenaryPoint[] = [];
  let lowestY = Infinity;
  for (let i = 0; i <= segments; i++) {
    const d = (span * i) / segments;
    const y = yAt(d);
    lowestY = Math.min(lowestY, y);
    points.push({
      x: wire.start.x + ux * d,
      z: wire.start.z + uz * d,
      y,
      s: sAt(d)
    });
  }
  const length = sAt(span);
  const sag = Math.max(wire.start.y, wire.end.y) - lowestY;
  return {
    horizontalLength: span,
    slopeLength: Math.hypot(span, dy),
    a,
    k,
    q,
    effectiveTension: H,
    sag: Number.isFinite(sag) ? sag : 0,
    lowestY: Number.isFinite(lowestY) ? lowestY : Math.min(wire.start.y, wire.end.y),
    length,
    points
  };
}

/** Convenience quadratic sag approximation, retained for report labels/tests. */
export function approximateSag(span: number, tension: number, unitWeight: number): number {
  return (unitWeight * span * span) / (8 * Math.max(tension, 1));
}
