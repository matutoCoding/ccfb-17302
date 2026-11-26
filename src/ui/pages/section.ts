import { brokenLineRadius, buildProtectionModel } from '../../core/rollingSphere';
import { heightCorrectionP } from '../../core/standards';
import { store } from '../../core/state';
import type { ProjectRecord, SectionLine } from '../../core/types';
import { badge, button, field, h, numberInput } from '../dom';
import type { PageHandle } from '../types';

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string | number> = {}, ...children: Array<SVGElement | string>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k === 'className' ? 'class' : k, String(v));
  }
  el.append(...children);
  return el;
}

export function sectionPage(): PageHandle {
  const project = store.state!.current;
  if (!project.sectionLine) project.sectionLine = { x1: -project.site.width / 2, z1: -50, x2: project.site.width / 2, z2: -50 };
  const line = project.sectionLine;
  const canvas = h('canvas', { className: 'profile-canvas' }) as HTMLCanvasElement;
  const diffBox = h('div', { className: 'grid cols-3 mt-12' });
  const planCard = h('section', { className: 'card card-pad' });
  let dragMode: 'start' | 'end' | 'new' | null = null;

  function worldFromEvent(e: PointerEvent, target: SVGSVGElement): { x: number; z: number } {
    const pt = new DOMPoint(e.clientX, e.clientY);
    const ctm = target.getScreenCTM();
    const p = ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
    return { x: p.x, z: p.y };
  }

  function renderPlan() {
    const { width, depth } = project.site;
    const plan = svg('svg', { className: 'plan', viewBox: `${-width / 2 - 24} ${-depth / 2 - 24} ${width + 48} ${depth + 48}`, style: 'max-height:430px' }) as SVGSVGElement;
    plan.append(svg('rect', { x: -width / 2, y: -depth / 2, width, height: depth, fill: '#0d1b2e', stroke: '#31507a', 'stroke-width': 2 }));
    for (const eq of project.equipment) {
      const L = eq.params.length ?? eq.params.span ?? eq.params.bayWidth ?? 12;
      const W = eq.params.width ?? eq.params.depth ?? 8;
      const g = svg('g', { transform: `translate(${eq.x} ${eq.z})` });
      g.append(svg('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 3, class: 'equip' }));
      plan.append(g);
    }
    for (const t of project.terminals) {
      if (t.type === 'needle') plan.append(svg('circle', { cx: t.x, cy: t.z, r: 5, fill: '#fb923c', stroke: '#fff' }));
      else plan.append(svg('line', { x1: t.start.x, y1: t.start.z, x2: t.end.x, y2: t.end.z, stroke: '#facc15', 'stroke-width': 3 }));
    }
    const lineEl = svg('line', { x1: line.x1, y1: line.z1, x2: line.x2, y2: line.z2, class: 'section', 'stroke-width': 4 }) as SVGLineElement;
    const h1 = svg('circle', { cx: line.x1, cy: line.z1, r: 8, fill: '#22d3ee', stroke: '#06222b', 'stroke-width': 2, style: 'cursor:grab' }) as SVGCircleElement;
    const h2 = svg('circle', { cx: line.x2, cy: line.z2, r: 8, fill: '#22d3ee', stroke: '#06222b', 'stroke-width': 2, style: 'cursor:grab' }) as SVGCircleElement;
    plan.append(lineEl, h1, h2);
    plan.append(svg('text', { x: line.x1, y: line.z1 - 12, fill: '#67e8f9', 'text-anchor': 'middle' }, 'A'));
    plan.append(svg('text', { x: line.x2, y: line.z2 - 12, fill: '#67e8f9', 'text-anchor': 'middle' }, 'B'));

    const bindHandle = (which: 'x1' | 'x2') => {
      const handle = which === 'x1' ? h1 : h2;
      handle.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        dragMode = which === 'x1' ? 'start' : 'end';
        const move = (ev: PointerEvent) => {
          const p = worldFromEvent(ev, plan);
          line[which] = Math.round(p.x * 10) / 10;
          line[which === 'x1' ? 'z1' : 'z2'] = Math.round(p.z * 10) / 10;
          syncLine();
        };
        const up = () => { dragMode = null; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); store.commit(); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      });
    };
    bindHandle('x1'); bindHandle('x2');

    plan.addEventListener('pointerdown', (e) => {
      if (e.target !== plan && !(e.target instanceof SVGRectElement)) return;
      const p = worldFromEvent(e, plan);
      line.x1 = line.x2 = p.x; line.z1 = line.z2 = p.z;
      dragMode = 'new';
      syncLine();
      const move = (ev: PointerEvent) => {
        const q = worldFromEvent(ev, plan);
        line.x2 = q.x; line.z2 = q.z;
        syncLine();
      };
      const up = () => { dragMode = null; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); store.commit(); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });

    function syncLine() {
      lineEl.setAttribute('x1', String(line.x1)); lineEl.setAttribute('y1', String(line.z1));
      lineEl.setAttribute('x2', String(line.x2)); lineEl.setAttribute('y2', String(line.z2));
      h1.setAttribute('cx', String(line.x1)); h1.setAttribute('cy', String(line.z1));
      h2.setAttribute('cx', String(line.x2)); h2.setAttribute('cy', String(line.z2));
      drawProfile();
    }

    planCard.replaceChildren(
      h('h3', { className: 'card-title' }, '平面剖切线', h('span', { className: 'spacer' }), badge('空白处按下拖动可重画', 'info')),
      h('div', { className: 'plan-wrap' }, plan),
      h('div', { className: 'form-grid mt-12' },
        field('A 点 X', numberInput(line.x1, (v) => { line.x1 = v; renderPlan(); })),
        field('A 点 Z', numberInput(line.z1, (v) => { line.z1 = v; renderPlan(); })),
        field('B 点 X', numberInput(line.x2, (v) => { line.x2 = v; renderPlan(); })),
        field('B 点 Z', numberInput(line.z2, (v) => { line.z2 = v; renderPlan(); }))
      )
    );
  }

  function drawProfile() {
    const R = project.site.lightning.rollingRadius;
    const model = buildProtectionModel(project.terminals, R, { wireSamples: 24, maxBridges: 40 });
    const L = Math.max(1, Math.hypot(line.x2 - line.x1, line.z2 - line.z1));
    const ux = (line.x2 - line.x1) / L;
    const uz = (line.z2 - line.z1) / L;
    const N = 260;
    const roll: number[] = [];
    const broken: number[] = [];
    const delta: number[] = [];
    let maxAbs = 0;
    let sumSq = 0;
    let sumDelta = 0;

    for (let i = 0; i <= N; i++) {
      const s = (i / N) * L;
      const x = line.x1 + ux * s;
      const z = line.z1 + uz * s;
      let rh = 0;
      for (const n of model.nodes) {
        const rho = Math.hypot(x - n.x, z - n.z);
        const A = Math.sqrt(Math.max(0, Math.min(n.h, R) * (2 * R - Math.min(n.h, R))));
        if (rho <= A) {
          const u = A - rho;
          rh = Math.max(rh, R - Math.sqrt(Math.max(0, R * R - u * u)));
        }
      }
      for (const b of model.bridges) {
        // Section uses exact bridge axis when close to pair line.
        const ddx = b.bx - b.ax, ddz = b.bz - b.az;
        const bl = Math.hypot(ddx, ddz);
        const t = ((x - b.ax) * ddx + (z - b.az) * ddz) / (bl * bl);
        if (t >= 0 && t <= 1) {
          const px = b.ax + ddx * t, pz = b.az + ddz * t;
          if (Math.hypot(x - px, z - pz) < 1.2) rh = Math.max(rh, b.cy - Math.sqrt(Math.max(0, b.sphereRadius ** 2 - (Math.abs(t - 0.5) * bl) ** 2)));
        }
      }
      let bh = 0;
      for (const t of project.terminals) {
        if (t.type !== 'needle') continue;
        const rho = Math.hypot(x - t.x, z - t.z);
        bh = Math.max(bh, brokenLineEnvelopeHeight(t.tipY, rho));
      }
      roll.push(rh); broken.push(bh);
      const d = rh - bh;
      delta.push(d); maxAbs = Math.max(maxAbs, Math.abs(d)); sumSq += d * d; sumDelta += d;
    }
    const rms = Math.sqrt(sumSq / delta.length);
    const mean = sumDelta / delta.length;
    diffBox.replaceChildren(
      stat('最大方法差', `${maxAbs.toFixed(2)} m`, maxAbs > 1 ? 'warn' : 'ok'),
      stat('均方根差', `${rms.toFixed(2)} m`, 'info'),
      stat('平均滚球−折线', `${mean >= 0 ? '+' : ''}${mean.toFixed(2)} m`, mean >= 0 ? 'ok' : 'bad')
    );
    drawCanvas(canvas, L, roll, broken, project, line, ux, uz);
  }

  renderPlan();
  drawProfile();

  const redrawBtn = button('重算剖面', () => { store.commit(); drawProfile(); }, 'primary');
  const exportBtn = button('导出剖面 PNG', () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'rolling-sphere-section.png';
    a.click();
  });

  const el = h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null, h('h2', { className: 'page-title' }, '任意剖面：滚球法 × 折线法'), h('p', { className: 'page-desc' }, '在平面图空白处按下并拖出剖切线，或拖动 A/B 端点。蓝色为滚球包络剖面，橙色虚线为同位置折线法；两者差值直接标在图上。')),
      h('div', { className: 'flex' }, redrawBtn, exportBtn)
    ),
    diffBox,
    h('div', { className: 'grid cols-2' },
      planCard,
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, '剖面曲线（高程 m）'),
        canvas,
        h('div', { className: 'flex mt-12 flex-wrap' },
          h('span', { className: 'badge badge-info' }, '蓝实线：滚球法'),
          h('span', { className: 'badge badge-warn' }, '橙虚线：折线法'),
          h('span', { className: 'badge badge-bad' }, '红区：设备超出包络')
        )
      )
    )
  );

  return { el, destroy() {} };
}

function brokenLineEnvelopeHeight(h: number, rho: number): number {
  const p = heightCorrectionP(h);
  const rHalf = 0.5 * h * p;
  const rGround = 1.5 * h * p;
  if (rho <= rHalf) return Math.max(0, h - rho / p);
  if (rho <= rGround) return Math.max(0, 0.75 * h - rho / (2 * p));
  return 0;
}

function drawCanvas(canvas: HTMLCanvasElement, L: number, roll: number[], broken: number[], project: ProjectRecord, line: SectionLine, ux: number, uz: number) {
  const parentW = canvas.parentElement?.clientWidth ?? 760;
  const w = Math.max(640, parentW - 36);
  const h = 430;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr; canvas.height = h * dpr;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
  const ml = 54, mr = 18, mt = 24, mb = 42;
  const pw = w - ml - mr, ph = h - mt - mb;
  const yMax = Math.max(35, ...roll, ...broken, ...project.terminals.filter((t) => t.type === 'needle').map((t) => t.tipY)) * 1.12;
  const X = (s: number) => ml + (s / L) * pw;
  const Y = (y: number) => mt + ph - (y / yMax) * ph;

  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
  ctx.fillStyle = '#475569'; ctx.font = '12px sans-serif'; ctx.textAlign = 'right';
  for (let y = 0; y <= yMax; y += 5) {
    ctx.beginPath(); ctx.moveTo(ml, Y(y)); ctx.lineTo(w - mr, Y(y)); ctx.stroke();
    ctx.fillText(String(y), ml - 8, Y(y) + 4);
  }
  ctx.textAlign = 'center';
  for (let i = 0; i <= 8; i++) {
    const s = (i / 8) * L;
    ctx.fillText(`${s.toFixed(0)}`, X(s), h - mb + 18);
  }
  ctx.fillText('剖面水平距离 / m', ml + pw / 2, h - 8);

  // Equipment projected onto section.
  for (const eq of project.equipment) {
    const s = (eq.x - line.x1) * ux + (eq.z - line.z1) * uz;
    if (s < -12 || s > L + 12) continue;
    const ew = Math.max(8, (eq.params.length ?? eq.params.span ?? eq.params.bayWidth ?? 12) * (pw / L));
    const top = eq.params.gantryHeight ?? eq.params.height ?? eq.params.bodyHeight ?? 7;
    ctx.fillStyle = 'rgba(100,116,139,.28)';
    ctx.strokeStyle = '#64748b';
    ctx.fillRect(X(s) - ew / 2, Y(top), ew, Y(0) - Y(top));
    ctx.strokeRect(X(s) - ew / 2, Y(top), ew, Y(0) - Y(top));
    ctx.save(); ctx.translate(X(s), Y(top) - 5); ctx.rotate(-0.18); ctx.fillStyle = '#334155'; ctx.font = '11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(eq.name.slice(0, 14), 0, 0); ctx.restore();
  }

  // Difference fill.
  ctx.beginPath();
  roll.forEach((v, i) => i ? ctx.lineTo(X((i / (roll.length - 1)) * L), Y(v)) : ctx.moveTo(X(0), Y(v)));
  broken.forEach((v, i) => { const x = X((i / (broken.length - 1)) * L); i ? ctx.lineTo(x, Y(v)) : ctx.moveTo(x, Y(v)); });
  ctx.closePath(); ctx.fillStyle = 'rgba(251,191,36,.16)'; ctx.fill();

  plot(ctx, roll, L, X, Y, '#0284c7', 3);
  ctx.setLineDash([9, 6]); plot(ctx, broken, L, X, Y, '#d97706', 2.5); ctx.setLineDash([]);

  // Annotate max difference.
  let mi = 0;
  roll.forEach((v, i) => { if (Math.abs(v - broken[i]) > Math.abs(roll[mi] - broken[mi])) mi = i; });
  const sm = (mi / (roll.length - 1)) * L;
  const x = X(sm);
  const y1 = Y(roll[mi]);
  const y2 = Y(broken[mi]);
  ctx.strokeStyle = '#e11d48'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y2); ctx.stroke();
  ctx.fillStyle = '#e11d48'; ctx.textAlign = 'left'; ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`差 ${(roll[mi] - broken[mi] >= 0 ? '+' : '')}${(roll[mi] - broken[mi]).toFixed(2)}m`, x + 8, (y1 + y2) / 2);

  ctx.fillStyle = '#0f172a'; ctx.textAlign = 'left'; ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`滚球 R=${project.site.lightning.rollingRadius}m`, ml + 8, mt + 4);
}

function plot(ctx: CanvasRenderingContext2D, arr: number[], L: number, X: (s: number) => number, Y: (y: number) => number, color: string, width: number) {
  ctx.beginPath();
  arr.forEach((v, i) => {
    const x = X((i / (arr.length - 1)) * L);
    if (i === 0) ctx.moveTo(x, Y(v)); else ctx.lineTo(x, Y(v));
  });
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

function stat(label: string, value: string, tone: 'ok' | 'warn' | 'bad' | 'info') {
  return h('div', { className: `stat-card tone-${tone}` }, h('div', { className: 'stat-label' }, label), h('div', { className: 'stat-value', style: 'font-size:23px' }, value));
}

void brokenLineRadius;
