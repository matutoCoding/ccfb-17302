import type { ProtectionClass } from './types';

export const ROLLING_RADIUS_BY_CLASS: Record<Exclude<ProtectionClass, 'custom'>, number> = {
  // GB 50057 / 建筑物防雷类别常用滚球半径
  I: 30,
  II: 45,
  III: 60
};

export const CLASS_LABEL: Record<ProtectionClass, string> = {
  I: '第一类防雷建筑物 / R=30m',
  II: '第二类防雷建筑物 / R=45m',
  III: '第三类防雷建筑物 / R=60m',
  custom: '自定义滚球半径'
};

/** 折线法高度影响系数 p */
export function heightCorrectionP(h: number): number {
  if (h <= 30) return 1;
  if (h <= 120) return 5.5 / Math.sqrt(h);
  // 120m 以上按规范精神取 0.5
  return 0.5;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** Deterministic FNV-1a + mulberry32 so reports/tests can reproduce a run. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatNumber(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '—';
  return v.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}
