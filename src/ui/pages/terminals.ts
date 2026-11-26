import { catenaryGeometry, horizontalSpan, tensionAtTemperature } from '../../core/catenary';
import { rollingRadiusAtHeight } from '../../core/rollingSphere';
import { store } from '../../core/state';
import { uid } from '../../core/standards';
import type { Needle, Terminal, WireSpan } from '../../core/types';
import { badge, button, field, h, numberInput } from '../dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...children: Array<SVGElement | string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K];
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k === 'className' ? 'class' : k, String(v));
  el.append(...children);
  return el;
}

function clientToWorld(svgEl: SVGSVGElement, e: { clientX: number; clientY: number }): { x: number; z: number } {
  const pt = new DOMPoint(e.clientX, e.clientY);
  const ctm = svgEl.getScreenCTM();
  const p = ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
  return { x: p.x, z: p.y };
}

export function terminalsPage(rerender: () => void): HTMLElement {
  const project = store.state!.current;
  const R = project.site.lightning.rollingRadius;
  const selectedId = store.state!.selectedTerminalId ?? project.terminals[0]?.id;
  const selected = project.terminals.find((t) => t.id === selectedId);

  const svgPlan = createPlanSvg(rerender, selectedId);

  const terminalList = h('div', { className: 'list' },
    ...project.terminals.map((t) => h('button', {
      className: `list-item ${t.id === selectedId ? 'selected' : ''}`,
      onclick: () => { store.set({ selectedTerminalId: t.id }); rerender(); }
    },
      h('div', { className: 'title-line' }, t.name, t.type === 'needle' ? badge(t.needleKind === 'independent' ? '独立针' : '构架针', t.needleKind === 'independent' ? 'info' : 'warn') : badge('避雷线', 'ok')),
      h('div', { className: 'sub' }, describeTerminal(t))
    ))
  );

  const editor = selected ? terminalEditor(selected, rerender) : h('div', { className: 'callout' }, '请选择或新增接闪器。');

  return h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null, h('h2', { className: 'page-title' }, '接闪器布置'), h('p', { className: 'page-desc' }, '在平面上直接拖动针位或线端点；右侧改针尖标高、档距、张力和温度。避雷线按悬链线 `y=a·cosh((x-x0)/a)+c` 计算，温度通过导线状态方程改变有效张力与弧垂。')),
      h('div', { className: 'flex' },
        button('+ 独立避雷针', () => addNeedle('independent', rerender), 'primary'),
        button('+ 构架避雷针', () => addNeedle('gantry', rerender)),
        button('+ 避雷线档', () => addWire(rerender), 'primary')
      )
    ),
    h('div', { className: 'layout-3-1' },
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, '平面布置（拖拽圆形针位 / 线端白点）', h('span', { className: 'spacer' }), badge(`R=${R}m · hx=8m 参考圆`, 'info')),
        h('div', { className: 'plan-wrap' }, svgPlan)
      ),
      h('div', { className: 'grid' },
        h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, `接闪器清单（${project.terminals.length}）`), terminalList),
        h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, '参数'), editor)
      )
    )
  );
}

function createPlanSvg(rerender: () => void, selectedId?: string): SVGSVGElement {
  const project = store.state!.current;
  const { width, depth } = project.site;
  const R = project.site.lightning.rollingRadius;
  const plan = svg('svg', { className: 'plan', viewBox: `${-width / 2 - 28} ${-depth / 2 - 28} ${width + 56} ${depth + 56}`, role: 'img' });

  plan.append(
    svg('rect', { x: -width / 2, y: -depth / 2, width, height: depth, fill: '#0d1b2e', stroke: '#31507a', 'stroke-width': 2 }),
    svg('text', { x: -width / 2 + 8, y: -depth / 2 + 18 }, `N ↑  ${project.site.name}`)
  );

  for (const eq of project.equipment) {
    const L = eq.params.length ?? eq.params.span ?? eq.params.bayWidth ?? 12;
    const W = eq.params.width ?? eq.params.depth ?? 8;
    const g = svg('g', { transform: `translate(${eq.x} ${eq.z}) rotate(${(eq.rotation * 180) / Math.PI})` });
    g.append(svg('rect', { x: -L / 2, y: -W / 2, width: L, height: W, rx: 3, class: 'equip' }));
    g.append(svg('text', { x: 0, y: 4, 'text-anchor': 'middle' }, eq.name.slice(0, 12)));
    plan.append(g);
  }

  // Wires.
  for (const t of project.terminals) {
    if (t.type !== 'wire') continue;
    const selected = t.id === selectedId;
    const line = svg('line', { x1: t.start.x, y1: t.start.z, x2: t.end.x, y2: t.end.z, class: 'wire', 'stroke-width': selected ? 5 : 3 });
    plan.append(line);
    const hit = svg('line', { x1: t.start.x, y1: t.start.z, x2: t.end.x, y2: t.end.z, stroke: 'transparent', 'stroke-width': 16, style: 'cursor:move' });
    hit.addEventListener('pointerdown', (e) => dragWireWhole(e, t, line, hit));
    plan.append(hit);
    for (const endpoint of ['start', 'end'] as const) {
      const handle = svg('circle', { cx: t[endpoint].x, cy: t[endpoint].z, r: 5.5, fill: '#fff', stroke: '#0f172a', 'stroke-width': 2, style: 'cursor:grab' });
      handle.addEventListener('pointerdown', (e) => dragWireEndpoint(e, t, endpoint, handle, line, hit));
      plan.append(handle);
    }
    plan.append(svg('text', { x: (t.start.x + t.end.x) / 2, y: (t.start.z + t.end.z) / 2 - 7, 'text-anchor': 'middle', fill: '#fde68a' }, t.name));
  }

  // Needles with hx=8 reference protection circles.
  for (const t of project.terminals) {
    if (t.type !== 'needle') continue;
    const rx = rollingRadiusAtHeight(t.tipY, 8, R);
    const g = svg('g', { transform: `translate(${t.x} ${t.z})` });
    const circle = svg('circle', { r: rx, class: 'radius' });
    const hit = svg('circle', { r: 11, class: 'hit' });
    const icon = svg('path', { d: 'M0,-10 L5,8 L0,5 L-5,8 Z', class: 'needle' });
    if (t.id === selectedId) icon.setAttribute('stroke', '#22d3ee'), icon.setAttribute('stroke-width', '2.5');
    g.append(circle, icon, hit);
    g.append(svg('text', { x: 9, y: -9 }, t.name));
    hit.addEventListener('pointerdown', (e) => dragNeedle(e, t, g, circle));
    plan.append(g);
  }

  // Section line.
  if (project.sectionLine) {
    const l = project.sectionLine;
    plan.append(svg('line', { x1: l.x1, y1: l.z1, x2: l.x2, y2: l.z2, class: 'section' }));
    plan.append(svg('text', { x: l.x2, y: l.z2 - 8, fill: '#67e8f9' }, 'A—A 剖面'));
  }

  plan.addEventListener('dblclick', (e) => {
    if (!(e.target instanceof SVGSVGElement)) return;
    const p = clientToWorld(plan, e);
    addNeedleAt(p.x, p.z, rerender);
  });
  return plan;
}

function dragNeedle(e: PointerEvent, n: Needle, g: SVGGElement, circle: SVGCircleElement) {
  e.preventDefault();
  e.stopPropagation();
  const svgEl = g.ownerSVGElement!;
  const move = (ev: PointerEvent) => {
    const p = clientToWorld(svgEl, ev);
    n.x = Math.round(p.x * 10) / 10;
    n.z = Math.round(p.z * 10) / 10;
    g.setAttribute('transform', `translate(${n.x} ${n.z})`);
    circle.setAttribute('r', String(rollingRadiusAtHeight(n.tipY, 8, store.state!.current.site.lightning.rollingRadius)));
    store.commit(undefined, { exposureDelay: 120 });
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    store.commit();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function dragWireEndpoint(e: PointerEvent, w: WireSpan, which: 'start' | 'end', handle: SVGCircleElement, line: SVGLineElement, hit: SVGLineElement) {
  e.preventDefault();
  e.stopPropagation();
  const svgEl = handle.ownerSVGElement!;
  const move = (ev: PointerEvent) => {
    const p = clientToWorld(svgEl, ev);
    w[which].x = Math.round(p.x * 10) / 10;
    w[which].z = Math.round(p.z * 10) / 10;
    handle.setAttribute('cx', String(w[which].x));
    handle.setAttribute('cy', String(w[which].z));
    for (const el of [line, hit]) {
      el.setAttribute('x1', String(w.start.x)); el.setAttribute('y1', String(w.start.z));
      el.setAttribute('x2', String(w.end.x)); el.setAttribute('y2', String(w.end.z));
    }
    store.commit(undefined, { exposureDelay: 160 });
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); store.commit(); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function dragWireWhole(e: PointerEvent, w: WireSpan, line: SVGLineElement, hit: SVGLineElement) {
  e.preventDefault();
  e.stopPropagation();
  const svgEl = line.ownerSVGElement!;
  let last = clientToWorld(svgEl, e);
  const move = (ev: PointerEvent) => {
    const p = clientToWorld(svgEl, ev);
    const dx = p.x - last.x;
    const dz = p.z - last.z;
    for (const ep of [w.start, w.end]) ep.x += dx, ep.z += dz;
    last = p;
    for (const el of [line, hit]) {
      el.setAttribute('x1', String(w.start.x)); el.setAttribute('y1', String(w.start.z));
      el.setAttribute('x2', String(w.end.x)); el.setAttribute('y2', String(w.end.z));
    }
    store.commit(undefined, { exposureDelay: 160 });
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); store.commit(); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function terminalEditor(t: Terminal, rerender: () => void): HTMLElement {
  const commit = () => store.commit();
  if (t.type === 'needle') {
    return h('div', null,
      h('div', { className: 'form-grid' },
        namedInput('名称', t.name, (v) => { t.name = v; commit(); }),
        namedInput('类型', t.needleKind === 'independent' ? '独立避雷针' : '构架避雷针', () => {}, true),
        field('平面 X/m', numberInput(t.x, (v) => { t.x = v; commit(); rerender(); })),
        field('平面 Z/m', numberInput(t.z, (v) => { t.z = v; commit(); rerender(); })),
        field('基础/构架顶标高/m', numberInput(t.baseY, (v) => { t.baseY = v; commit(); })),
        field('针尖绝对标高/m', numberInput(t.tipY, (v) => { t.tipY = Math.max(t.baseY + 0.5, v); commit(); }))
      ),
      button('删除该接闪器', () => {
        if (!window.confirm(`删除 ${t.name}？`)) return;
        store.commit((p) => { p.terminals = p.terminals.filter((x) => x.id !== t.id); });
        store.set({ selectedTerminalId: undefined });
        rerender();
      }, 'danger')
    );
  }
  const geo = catenaryGeometry(t, 48);
  return h('div', null,
    h('div', { className: 'callout ok' }, `档距 ${horizontalSpan(t).toFixed(2)} m；校核温度下水平张力 ${(geo.effectiveTension / 1000).toFixed(2)} kN；弧垂 ${geo.sag.toFixed(3)} m；悬链线长 ${geo.length.toFixed(2)} m。`),
    h('div', { className: 'form-grid mt-12' },
      namedInput('名称', t.name, (v) => { t.name = v; commit(); }),
      field('起点 X/m', numberInput(t.start.x, (v) => { t.start.x = v; commit(); rerender(); })),
      field('起点 Z/m', numberInput(t.start.z, (v) => { t.start.z = v; commit(); rerender(); })),
      field('起点标高/m', numberInput(t.start.y, (v) => { t.start.y = v; commit(); })),
      field('终点 X/m', numberInput(t.end.x, (v) => { t.end.x = v; commit(); rerender(); })),
      field('终点 Z/m', numberInput(t.end.z, (v) => { t.end.z = v; commit(); rerender(); })),
      field('终点标高/m', numberInput(t.end.y, (v) => { t.end.y = v; commit(); })),
      field('初张力/N', numberInput(t.tension, (v) => { t.tension = v; commit(); })),
      field('校核温度/℃', numberInput(t.temperature, (v) => { t.temperature = v; commit(); })),
      field('参考温度/℃', numberInput(t.referenceTemperature, (v) => { t.referenceTemperature = v; commit(); })),
      field('单位重力/(N/m)', numberInput(t.unitWeight, (v) => { t.unitWeight = v; commit(); })),
      field('截面积/mm²', numberInput(t.areaMm2, (v) => { t.areaMm2 = v; commit(); })),
      field('弹性模量/GPa', numberInput(t.elasticModulusGpa, (v) => { t.elasticModulusGpa = v; commit(); })),
      field('线膨胀系数/℃⁻¹', numberInput(t.thermalExpansion, (v) => { t.thermalExpansion = v; commit(); }, 0.000001))
    ),
    button('删除该避雷线档', () => {
      if (!window.confirm(`删除 ${t.name}？`)) return;
      store.commit((p) => { p.terminals = p.terminals.filter((x) => x.id !== t.id); });
      store.set({ selectedTerminalId: undefined });
      rerender();
    }, 'danger')
  );
}

function namedInput(label: string, value: string, oninput: (v: string) => void, readOnly = false) {
  const input = h('input', { className: 'input', value, readOnly, oninput: (e: Event) => oninput((e.target as HTMLInputElement).value) }) as HTMLInputElement;
  return field(label, input);
}

function describeTerminal(t: Terminal): string {
  if (t.type === 'needle') return `(${t.x.toFixed(1)}, ${t.z.toFixed(1)}) 针尖 ${t.tipY.toFixed(1)}m / 基础 ${t.baseY.toFixed(1)}m`;
  return `档距 ${horizontalSpan(t).toFixed(1)}m · ${t.temperature}℃ · 弧垂 ${catenaryGeometry(t, 24).sag.toFixed(2)}m · 张力 ${(tensionAtTemperature(t) / 1000).toFixed(1)}kN`;
}

function addNeedle(kind: 'independent' | 'gantry', rerender: () => void) {
  addNeedleAt(0, 0, rerender, kind);
}

function addNeedleAt(x: number, z: number, rerender: () => void, kind: 'independent' | 'gantry' = 'independent') {
  const n: Needle = {
    id: uid('nd'), siteId: store.state!.current.site.id, type: 'needle', needleKind: kind,
    name: `${kind === 'independent' ? '独立针' : '构架针'} ${store.state!.current.terminals.length + 1}`,
    x: Math.round(x), z: Math.round(z), baseY: kind === 'gantry' ? 20 : 0, tipY: kind === 'gantry' ? 25 : 24
  };
  store.commit((p) => p.terminals.push(n));
  store.set({ selectedTerminalId: n.id });
  rerender();
}

function addWire(rerender: () => void) {
  const p = store.state!.current;
  const w: WireSpan = {
    id: uid('wr'), siteId: p.site.id, type: 'wire', name: `避雷线 W${p.terminals.filter((t) => t.type === 'wire').length + 1}`,
    start: { x: -20, z: 0, y: 22 }, end: { x: 20, z: 0, y: 22 },
    tension: 22000, referenceTemperature: 15, temperature: 35, unitWeight: 11.8,
    areaMm2: 185, elasticModulusGpa: 65, thermalExpansion: 0.000019
  };
  store.commit((proj) => proj.terminals.push(w));
  store.set({ selectedTerminalId: w.id });
  rerender();
}
