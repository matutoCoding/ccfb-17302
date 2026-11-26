import { defaultEquipmentParams } from './equipmentModel';
import { uid } from './standards';
import type { CsvImportRow, Equipment, ExposureStat, LightningEquipmentStat } from './types';

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      row.push(cur.trim());
      cur = '';
    } else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cur = '';
    } else cur += ch;
  }
  row.push(cur.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export function parseSitePlanCsv(text: string, siteId: string): Equipment[] {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const get = (r: string[], ...names: string[]) => {
    for (const name of names) {
      const idx = header.indexOf(name.toLowerCase());
      if (idx >= 0) return r[idx];
    }
    return undefined;
  };
  const kindMap: Record<string, Equipment['kind']> = {
    主变: 'transformer',
    主变压器: 'transformer',
    transformer: 'transformer',
    gis: 'gis',
    门型构架: 'gantry',
    构架: 'gantry',
    gantry: 'gantry',
    母线桥: 'busbridge',
    busbridge: 'busbridge',
    出线: 'outlet',
    出线间隔: 'outlet',
    outlet: 'outlet'
  };

  const out: Equipment[] = [];
  const dataRows = header.some((h) => /x|横坐标|x坐标/.test(h)) ? rows.slice(1) : rows;
  for (const r of dataRows) {
    if (!header.some((h) => /x|横坐标/.test(h))) {
      // Headerless fallback: name,kind,x,z,rotation,length,width,height
      const [name, kindText, xs, zs, rot, len, wid, hei] = r;
      const x = Number(xs);
      const z = Number(zs);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const kind = kindMap[(kindText || '').toLowerCase()] ?? kindMap[kindText] ?? 'gis';
      const params = { ...defaultEquipmentParams(kind) };
      if (Number.isFinite(Number(len))) params.length = Number(len);
      if (Number.isFinite(Number(wid))) params.width = Number(wid);
      if (Number.isFinite(Number(hei))) params.height = Number(hei);
      out.push({ id: uid('eq'), siteId, kind, name: name || `导入设备 ${out.length + 1}`, x, z, rotation: Number(rot) || 0, params, imported: true });
      continue;
    }
    const x = Number(get(r, 'x', 'x坐标', '横坐标', 'east'));
    const z = Number(get(r, 'z', 'z坐标', '纵坐标', 'north', 'y'));
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const kindText = get(r, 'kind', 'type', '类型', '设备类型') ?? '';
    const kind = kindMap[kindText.toLowerCase()] ?? kindMap[kindText] ?? 'gis';
    const params = { ...defaultEquipmentParams(kind) };
    for (const [key, target] of [['length', 'length'], ['length', '长'], ['width', 'width'], ['width', '宽'], ['height', 'height'], ['height', '高']] as const) {
      const v = Number(get(r, key, target));
      if (Number.isFinite(v) && v > 0) {
        if (kind === 'gantry' && key === 'height') params.height = v;
        else (params as Record<string, number>)[key] = v;
      }
    }
    out.push({
      id: uid('eq'),
      siteId,
      kind,
      name: get(r, 'name', '名称', '设备名称') || `导入设备 ${out.length + 1}`,
      bay: get(r, 'bay', '间隔', '间隔名称'),
      x,
      z,
      rotation: Number(get(r, 'rotation', 'rot', '旋转', '转角')) || 0,
      params,
      imported: true
    });
  }
  return out;
}

export function toCsv(rows: Array<Record<string, string | number | undefined>>): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

export function exposureCsv(equipment: Equipment[], stats: Record<string, ExposureStat>) {
  return toCsv(
    equipment.map((eq) => {
      const s = stats[eq.id];
      return {
        设备ID: eq.id,
        设备名称: eq.name,
        类型: eq.kind,
        间隔: eq.bay ?? '',
        X_m: eq.x,
        Z_m: eq.z,
        总表面积_m2: s?.totalArea.toFixed(2) ?? '',
        暴露面积_m2: s?.exposedArea.toFixed(2) ?? '',
        暴露占比_pct: s ? (s.exposedRatio * 100).toFixed(2) : '',
        采样点数: s?.sampleCount ?? '',
        暴露点数: s?.exposedCount ?? '',
        保护接闪器: s?.protectingTerminalIds.join('|') ?? ''
      };
    })
  );
}

export function lightningCsv(equipment: Equipment[], stats: Record<string, LightningEquipmentStat>) {
  return toCsv(
    equipment.map((eq) => ({
      设备ID: eq.id,
      设备名称: eq.name,
      类型: eq.kind,
      MonteCarlo命中次数: stats[eq.id]?.simulatedHits ?? 0,
      年绕击次数: stats[eq.id]?.annualShieldingFailures.toExponential(3) ?? '0',
      热力权重: stats[eq.id]?.heat.toExponential(4) ?? '0'
    }))
  );
}

export const PLAN_CSV_TEMPLATE = `name,kind,x,z,rotation,length,width,height
示例主变,transformer,-58,38,0,7.8,5.4,4.1
扩建GIS,gis,58,-18,0,25,3.6,3.8
新出线构架,outlet,80,-57,0,16,32,24.5
`;
