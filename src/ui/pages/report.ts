import { downloadCanvasPng, downloadText, exposureCsv, lightningCsv } from '../../core/csv';
import { saveCheckResult } from '../../core/db';
import { buildProtectionModel, rollingRadiusAtHeight } from '../../core/rollingSphere';
import { store } from '../../core/state';
import { badge, button, field, h, numberInput, statCard } from '../dom';
import type { PageHandle } from '../types';

export function reportPage(): PageHandle {
  const project = store.state!.current;
  let hx = 8;
  const canvas = h('canvas', { className: 'report-canvas', width: 1200, height: Math.round(1200 * project.site.depth / project.site.width + 90) }) as HTMLCanvasElement;
  const tableWrap = h('div', { className: 'table-wrap' });
  const summary = h('div', { className: 'grid cols-4' });

  function draw() {
    drawReportCanvas(canvas, hx);
    const stats = Object.values(store.state!.exposure);
    const exposed = stats.filter((s) => s.exposedRatio > 0.015);
    const area = stats.reduce((a, s) => a + s.exposedArea, 0);
    summary.replaceChildren(
      statCard('校核水平面 hx', `${hx.toFixed(1)} m`, `滚球半径 R=${project.site.lightning.rollingRadius}m`, 'info'),
      statCard('设备总数', String(project.equipment.length), `接闪器 ${project.terminals.length} 个`, 'info'),
      statCard('暴露设备', String(exposed.length), `总暴露面积 ${area.toFixed(1)}m²`, exposed.length ? 'bad' : 'ok'),
      statCard('IndexedDB', '已保存', '站址、模型和校核结果本地持久化', 'ok')
    );
    tableWrap.replaceChildren(
      h('table', { className: 'data' },
        h('thead', null, h('tr', null, h('th', null, '设备'), h('th', null, '间隔'), h('th', { class: 'num' }, '总面积/m²'), h('th', { class: 'num' }, '暴露/m²'), h('th', { class: 'num' }, '占比'), h('th', null, '结论'))),
        h('tbody', null, ...project.equipment.map((eq) => {
          const st = store.state!.exposure[eq.id];
          const ratio = st?.exposedRatio ?? 0;
          return h('tr', null,
            h('td', null, eq.name), h('td', null, eq.bay ?? ''),
            h('td', { className: 'num' }, st ? st.totalArea.toFixed(1) : '—'),
            h('td', { className: 'num' }, st ? st.exposedArea.toFixed(1) : '—'),
            h('td', { className: 'num' }, st ? `${(ratio * 100).toFixed(2)}%` : '采样中'),
            h('td', null, ratio > 0.08 ? badge('保护不足', 'bad') : ratio > 0.015 ? badge('局部暴露', 'warn') : badge('满足', 'ok'))
          );
        }))
      )
    );
  }

  const el = h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null, h('h2', { className: 'page-title' }, '校核报告与导出'), h('p', { className: 'page-desc' }, '按指定被保护高度 hx 切水平面；蓝色网格为核心保护高度场判定，圆为单针/单线解析半径。可导出保护图 PNG、暴露设备 CSV 和绕击次数 CSV。')),
      h('div', { className: 'flex flex-wrap' },
        field('hx/m', numberInput(hx, (v) => { hx = Math.max(0, v); draw(); }, 0.5, 0, 200)),
        button('导出保护范围 PNG', () => downloadCanvasPng(canvas, `protection-hx-${hx}m.png`), 'primary'),
        button('暴露设备 CSV', () => downloadText('exposed-equipment.csv', exposureCsv(project.equipment, store.state!.exposure)), 'primary'),
        button('绕击次数 CSV', () => {
          const lr = store.state!.lightningResult;
          if (!lr) { store.toast('请先在雷击风险页运行 EGM 校核'); return; }
          downloadText('lightning-failures.csv', lightningCsv(project.equipment, lr.equipmentStats));
        }),
        button('保存校核结果', () => void saveCheckResult(project.site.id, 'report', { hx, exposure: store.state!.exposure, savedAt: new Date().toISOString() }), 'ghost')
      )
    ),
    summary,
    h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, `${project.site.name} · ${hx}m 水平面保护范围`), canvas),
    h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, '暴露设备清单'), tableWrap)
  );

  return { el, mount: draw, destroy() {} };
}

function drawReportCanvas(canvas: HTMLCanvasElement, hx: number) {
  const project = store.state!.current;
  const R = project.site.lightning.rollingRadius;
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  const margin = 54;
  const plotW = W - margin * 2;
  const plotH = H - margin * 2 - 20;
  const scale = Math.min(plotW / project.site.width, plotH / project.site.depth);
  const cx = W / 2;
  const cy = margin + plotH / 2;
  const X = (x: number) => cx + x * scale;
  const Y = (z: number) => cy + z * scale;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(X(-project.site.width / 2), Y(-project.site.depth / 2), project.site.width * scale, project.site.depth * scale);
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
  ctx.strokeRect(X(-project.site.width / 2), Y(-project.site.depth / 2), project.site.width * scale, project.site.depth * scale);

  // Protected grid from the same core height field used by tests/shader data.
  const model = buildProtectionModel(project.terminals, R, { wireSamples: 16, maxBridges: 32 });
  const step = 1.5;
  const cell = step * scale + 0.5;
  for (let x = -project.site.width / 2; x <= project.site.width / 2; x += step) {
    for (let z = -project.site.depth / 2; z <= project.site.depth / 2; z += step) {
      let h = 0;
      for (const n of model.nodes) {
        const rho = Math.hypot(x - n.x, z - n.z);
        const hh = Math.min(n.h, R);
        const A = Math.sqrt(Math.max(0, hh * (2 * R - hh)));
        if (rho <= A) h = Math.max(h, R - Math.sqrt(Math.max(0, R * R - Math.max(0, A - rho) ** 2)));
      }
      if (h >= hx) {
        ctx.fillStyle = 'rgba(14,165,233,.20)';
        ctx.fillRect(X(x - step / 2), Y(z - step / 2), cell, cell);
      }
    }
  }

  // Equipment.
  for (const eq of project.equipment) {
    const L = eq.params.length ?? eq.params.span ?? eq.params.bayWidth ?? 12;
    const D = eq.params.width ?? eq.params.depth ?? 8;
    const st = store.state!.exposure[eq.id];
    const bad = (st?.exposedRatio ?? 0) > 0.08;
    ctx.save();
    ctx.translate(X(eq.x), Y(eq.z));
    ctx.rotate(eq.rotation);
    ctx.fillStyle = bad ? 'rgba(225,29,72,.22)' : 'rgba(71,85,105,.22)';
    ctx.strokeStyle = bad ? '#e11d48' : '#475569';
    ctx.lineWidth = 2;
    ctx.fillRect(-L * scale / 2, -D * scale / 2, L * scale, D * scale);
    ctx.strokeRect(-L * scale / 2, -D * scale / 2, L * scale, D * scale);
    ctx.restore();
    ctx.fillStyle = '#0f172a'; ctx.font = '18px Microsoft YaHei, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(eq.name, X(eq.x), Y(eq.z) - Math.max(D * scale / 2, 12) - 6);
  }

  // Analytic radii and terminals.
  for (const t of project.terminals) {
    if (t.type === 'needle') {
      const rx = rollingRadiusAtHeight(t.tipY, hx, R);
      ctx.beginPath(); ctx.arc(X(t.x), Y(t.z), Math.max(0, rx) * scale, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2,132,199,.08)'; ctx.fill();
      ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(X(t.x), Y(t.z), 6, 0, Math.PI * 2); ctx.fillStyle = '#f97316'; ctx.fill();
      ctx.fillStyle = '#9a3412'; ctx.font = '15px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(t.name, X(t.x) + 9, Y(t.z) - 8);
    } else {
      ctx.beginPath(); ctx.moveTo(X(t.start.x), Y(t.start.z)); ctx.lineTo(X(t.end.x), Y(t.end.z));
      ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = 4; ctx.stroke();
      for (const ep of [t.start, t.end]) { ctx.beginPath(); ctx.arc(X(ep.x), Y(ep.z), 5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#854d0e'; ctx.stroke(); }
    }
  }

  ctx.fillStyle = '#0f172a'; ctx.textAlign = 'left'; ctx.font = 'bold 28px Microsoft YaHei, sans-serif';
  ctx.fillText(`${project.site.name} — ${hx}m 水平面滚球保护范围`, 24, 38);
  ctx.font = '16px sans-serif'; ctx.fillStyle = '#475569';
  ctx.fillText(`R=${R}m · ${project.site.voltageLevel}kV · 蓝色区域为保护范围 · 红框为高暴露设备`, 24, H - 24);
}
