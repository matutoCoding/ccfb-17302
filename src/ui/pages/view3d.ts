import { buildBallTrack, type BallTrack } from '../../core/ballTrack';
import { saveCheckResult } from '../../core/db';
import { runLightningMonteCarlo } from '../../core/lightning';
import { store } from '../../core/state';
import { uid } from '../../core/standards';
import type { ProjectRecord } from '../../core/types';
import { Viewer3D, type MarkerPoint } from '../../render/Viewer3D';
import { badge, button, h } from '../dom';
import type { PageHandle } from '../types';

export function view3dPage(): PageHandle {
  const initial = store.state!;
  let viewer: Viewer3D | null = null;
  let compareLeft: Viewer3D | null = null;
  let compareRight: Viewer3D | null = null;
  let baseline: ProjectRecord | null = null;
  let compare = false;
  let ballTrack: BallTrack | null = null;
  let ballRaf = 0;
  let ballStart = 0;
  let playing = false;
  const unsubs: Array<() => void> = [];

  const fpsChip = h('span', { className: 'chip fps-good' }, 'FPS —');
  const modeChip = h('span', { className: 'chip' }, 'WebGL2 光线步进');
  const statusChip = h('span', { className: 'chip' }, `滚球 R=${initial.current.site.lightning.rollingRadius}m`);

  const toolbar = h('div', { className: 'viewer-toolbar' });
  const overlay = h('div', { className: 'viewer-overlay' }, modeChip, statusChip, fpsChip);
  const legend = h('div', { className: 'viewer-legend' },
    h('span', { className: 'chip' }, '🔵 滚球包络'),
    h('span', { className: 'chip' }, '🔴 未保护表面'),
    h('span', { className: 'chip' }, '🟡 避雷线/针'),
    h('span', { className: 'chip' }, '鼠标左键旋转 · 滚轮缩放 · Shift/右键平移 · 点设备')
  );

  const canvas = h('canvas') as HTMLCanvasElement;
  const singleShell = h('div', { className: 'viewer-shell' }, canvas, overlay, toolbar, legend);
  const compareWrap = h('div', { className: 'compare-grid hidden' });
  const stage = h('div', null, singleShell, compareWrap);

  const side = h('div', { className: 'grid' });
  const root = h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null, h('h2', { className: 'page-title' }, '保护范围 3D 光线步进校核'), h('p', { className: 'page-desc' }, '包络不生成三角网格：片元着色器对针/悬链线采样点和双联桥拱执行隐式曲面光线步进，并通过场景深度纹理处理前后遮挡。')),
    ),
    h('div', { className: 'layout-3-1' }, stage, side)
  );

  function refreshToolbar() {
    toolbar.replaceChildren(
      button(initial.envelopeVisible === false ? '显示包络' : '隐藏包络', () => {
        const v = !(store.state!.envelopeVisible);
        store.set({ envelopeVisible: v });
        viewer?.setEnvelopeVisible(v); compareRight?.setEnvelopeVisible(v); compareLeft?.setEnvelopeVisible(v);
        refreshToolbar();
      }, store.state!.envelopeVisible ? 'primary' : 'ghost', 'btn-sm'),
      button(store.state!.exposureOverlay ? '关闭描红' : '开启描红', () => {
        const v = !store.state!.exposureOverlay;
        store.set({ exposureOverlay: v });
        viewer?.setExposureOverlay(v); compareRight?.setExposureOverlay(v); compareLeft?.setExposureOverlay(v);
        refreshToolbar();
      }, store.state!.exposureOverlay ? 'danger' : 'ghost', 'btn-sm'),
      button('放滚球动画', startBall, 'primary', 'btn-sm'),
      button('清除接触点', clearBall, 'ghost', 'btn-sm'),
      button('GPU/EGM 雷击热力', toggleHeat, store.state!.heatmapVisible ? 'primary' : 'ghost', 'btn-sm'),
      button(compare ? '退出左右对比' : '改前/改后对比', toggleCompare, compare ? 'primary' : 'ghost', 'btn-sm'),
      button('死角 +1 针', addDeadCornerNeedle, 'ghost', 'btn-sm'),
      button('构架针 +2m', raiseGantryNeedles, 'ghost', 'btn-sm'),
      button('挪扩建线', moveExpansionWire, 'ghost', 'btn-sm')
    );
  }

  function refreshSide() {
    const s = store.state!;
    const p = s.current;
    const selected = p.equipment.find((e) => e.id === s.selectedEquipmentId);
    const stat = selected ? s.exposure[selected.id] : undefined;
    const terminalName = (id: string) => p.terminals.find((t) => t.id === id)?.name ?? id;
    const worst = Object.values(s.exposure).sort((a, b) => b.exposedRatio - a.exposedRatio).slice(0, 8);

    side.replaceChildren(
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, selected ? selected.name : '设备保护归属'),
        selected ? h('div', null,
          h('div', { className: 'kv' },
            h('dt', null, '类型/间隔'), h('dd', null, `${kindLabel(selected.kind)} · ${selected.bay ?? '—'}`),
            h('dt', null, '坐标'), h('dd', { className: 'mono' }, `X ${selected.x.toFixed(1)} / Z ${selected.z.toFixed(1)}`),
            h('dt', null, '暴露占比'), h('dd', null, stat ? badge(`${(stat.exposedRatio * 100).toFixed(2)}%`, stat.exposedRatio > 0.08 ? 'bad' : stat.exposedRatio > 0.015 ? 'warn' : 'ok') : '采样中'),
            h('dt', null, '暴露面积'), h('dd', null, stat ? `${stat.exposedArea.toFixed(2)} / ${stat.totalArea.toFixed(2)} m²` : '—')
          ),
          h('h4', null, '命中保护的接闪器'),
          stat?.protectingTerminalIds.length ? h('div', { className: 'list' },
            ...stat.terminalContributions.slice(0, 8).map((c) => h('div', { className: 'list-item' },
              h('div', { className: 'title-line' }, terminalName(c.terminalId), badge(`${(c.ratio * 100).toFixed(0)}% 采样`, 'info')),
              h('div', { className: 'progress' }, h('i', { style: `width:${Math.min(100, c.ratio * 100)}%` }))
            ))
          ) : h('div', { className: 'callout bad' }, '没有任何针/线包络覆盖该设备表面，属于保护死角。')
        ) : h('div', { className: 'callout' }, '在 3D 视图中点击设备，查看暴露面积和是哪几根针/线提供保护。')
      ),
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, '暴露排行'),
        h('div', { className: 'list' }, ...worst.map((st) => {
          const eq = p.equipment.find((e) => e.id === st.equipmentId);
          return h('button', { className: `list-item ${eq?.id === selected?.id ? 'selected' : ''}`, onclick: () => { store.set({ selectedEquipmentId: eq?.id }); viewer?.setSelectedEquipment(eq?.id); refreshSide(); } },
            h('div', { className: 'title-line' }, eq?.name ?? st.equipmentId, badge(`${(st.exposedRatio * 100).toFixed(1)}%`, st.exposedRatio > 0.08 ? 'bad' : 'warn')),
            h('div', { className: `progress ${st.exposedRatio > 0.08 ? 'bad' : ''}` }, h('i', { style: `width:${Math.max(2, st.exposedRatio * 100)}%` }))
          );
        }))
      )
    );
  }

  function mount() {
    refreshToolbar();
    refreshSide();
    viewer = new Viewer3D(canvas, {
      project: store.state!.current,
      envelope: store.state!.envelopeVisible,
      exposureOverlay: store.state!.exposureOverlay,
      onSelectEquipment: (id) => { store.set({ selectedEquipmentId: id }); viewer?.setSelectedEquipment(id); refreshSide(); },
      onFps: (fps) => {
        fpsChip.textContent = `${fps} FPS · 自适应分辨率`;
        fpsChip.className = `chip ${fps >= 30 ? 'fps-good' : fps >= 24 ? 'fps-mid' : 'fps-bad'}`;
      }
    });
    if (store.state!.selectedEquipmentId) viewer.setSelectedEquipment(store.state!.selectedEquipmentId);
    applyHeatToViewer(viewer);
    unsubs.push(store.subscribe(() => refreshSide()));
  }

  function applyHeatToViewer(v: Viewer3D) {
    const lr = store.state?.lightningResult;
    if (lr && store.state!.heatmapVisible) {
      const maxI = Math.max(...lr.points.map((p) => p.current), 40);
      const pts: MarkerPoint[] = lr.points.map((p) => ({
        x: p.x, y: p.y + 0.4, z: p.z,
        color: heatColor(p.current / maxI)
      }));
      v.setHeatPoints(pts);
    } else v.setHeatPoints([]);
  }

  async function toggleHeat() {
    const s = store.state!;
    if (!s.lightningResult) {
      store.toast('正在 GPU/EGM 模型中生成 240,000 个落点…');
      await new Promise((r) => setTimeout(r, 30));
      const result = runLightningMonteCarlo(s.current.site, s.current.equipment, s.current.terminals, 240000);
      store.set({ lightningResult: result });
      void saveCheckResult(s.current.site.id, 'lightning', result);
      store.toast(`完成：设备绕击 ${result.equipmentStrikes} 次，年总绕击 ${result.totalShieldingFailuresPerYear.toFixed(4)}`);
    }
    store.set({ heatmapVisible: !s.heatmapVisible });
    if (viewer) applyHeatToViewer(viewer);
    if (compareRight) applyHeatToViewer(compareRight);
    refreshToolbar();
  }

  function startBall() {
    if (!viewer) return;
    ballTrack = buildBallTrack(store.state!.current);
    playing = true;
    ballStart = performance.now();
    cancelAnimationFrame(ballRaf);
    const tick = () => {
      if (!playing || !ballTrack || !viewer) return;
      const elapsed = performance.now() - ballStart;
      const f = Math.min(1, elapsed / ballTrack.durationMs);
      const idx = Math.floor(f * (ballTrack.centers.length - 1));
      viewer.setBall(ballTrack.centers[idx]);
      const pinned = ballTrack.contacts.filter((c) => c.step <= idx).map((c) => ({ ...c.point, color: [1, 0.08, 0.12] as [number, number, number], size: 12 }));
      viewer.setMarkers(pinned);
      if (f < 1) ballRaf = requestAnimationFrame(tick);
      else playing = false;
    };
    ballRaf = requestAnimationFrame(tick);
  }

  function clearBall() {
    playing = false;
    cancelAnimationFrame(ballRaf);
    viewer?.setBall(null);
    viewer?.setMarkers([]);
  }

  function toggleCompare() {
    compare = !compare;
    compareWrap.classList.toggle('hidden', !compare);
    singleShell.classList.toggle('hidden', compare);
    if (compare) {
      baseline = structuredClone(store.state!.current);
      compareWrap.replaceChildren();
      const leftCanvas = h('canvas') as HTMLCanvasElement;
      const rightCanvas = h('canvas') as HTMLCanvasElement;
      compareWrap.append(
        h('div', { className: 'compare-pane' }, h('div', { className: 'compare-label' }, '改前'), leftCanvas),
        h('div', { className: 'compare-pane' }, h('div', { className: 'compare-label' }, '改后（当前）'), rightCanvas)
      );
      requestAnimationFrame(() => {
        compareLeft = new Viewer3D(leftCanvas, { project: baseline!, envelope: true, exposureOverlay: true });
        compareRight = new Viewer3D(rightCanvas, { project: store.state!.current, envelope: true, exposureOverlay: true });
      });
    } else {
      compareLeft?.dispose(); compareRight?.dispose();
      compareLeft = compareRight = null;
    }
    refreshToolbar();
  }

  function mutate(fn: (p: ProjectRecord) => void, message: string) {
    store.commit(fn);
    viewer?.setProject(store.state!.current);
    compareRight?.setProject(store.state!.current);
    window.setTimeout(refreshSide, 360);
    store.toast(message);
  }

  function addDeadCornerNeedle() {
    const n = {
      id: uid('nd'), siteId: store.state!.current.site.id, type: 'needle' as const, needleKind: 'independent' as const,
      name: '扩建死角补针 P-NEW', x: 88, z: -36, baseY: 0, tipY: 27
    };
    mutate((p) => p.terminals.push(n), '已在扩建死角增加 27m 避雷针，包络与暴露统计刷新');
  }

  function raiseGantryNeedles() {
    mutate((p) => {
      for (const t of p.terminals) if (t.type === 'needle' && t.needleKind === 'gantry') t.tipY += 2;
      for (const e of p.equipment) if (e.kind === 'outlet' || e.kind === 'gantry') e.params.gantryHeight = (e.params.gantryHeight ?? e.params.height ?? 20) + 2;
    }, '所有构架针升高 2m');
  }

  function moveExpansionWire() {
    mutate((p) => {
      const w = p.terminals.find((t) => t.type === 'wire' && t.name.includes('扩建'));
      if (w?.type === 'wire') { w.start.z += 6; w.end.z += 6; }
    }, '扩建侧避雷线整体平移 6m，悬链线重新计算');
  }

  return {
    el: root,
    mount,
    destroy: () => {
      playing = false;
      cancelAnimationFrame(ballRaf);
      unsubs.forEach((u) => u());
      viewer?.dispose();
      compareLeft?.dispose();
      compareRight?.dispose();
    }
  };
}

function heatColor(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  if (x < 0.5) return [0.2 + x * 1.2, 0.9, 0.9 - x * 1.4];
  return [0.8 + x * 0.4, 0.9 - x * 1.4, 0.1];
}

function kindLabel(kind: string) {
  return ({ transformer: '主变压器', gis: 'GIS', gantry: '门型构架', busbridge: '母线桥', outlet: '出线间隔' } as Record<string, string>)[kind] ?? kind;
}

// Keep saveCheckResult referenced for future explicit persistence of 3D checks.
void saveCheckResult;
