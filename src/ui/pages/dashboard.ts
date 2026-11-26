import { compareSingleMethod } from '../../core/rollingSphere';
import { formatNumber } from '../../core/standards';
import { store, type PageKey } from '../../core/state';
import { badge, button, h, statCard } from '../dom';

export function dashboardPage(go: (p: PageKey) => void): HTMLElement {
  const s = store.state!;
  const p = s.current;
  const stats = Object.values(s.exposure);
  const exposed = stats.filter((x) => x.exposedRatio > 0.015);
  const worst = [...stats].sort((a, b) => b.exposedRatio - a.exposedRatio)[0];
  const radiusCheck = compareSingleMethod([2, 5, 8, 12, 16, 20], 25, p.site.lightning.rollingRadius);
  const maxErr = Math.max(...radiusCheck.map((r) => r.rayMarchErrorCm));

  return h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null,
        h('h2', { className: 'page-title' }, '防雷校核总览'),
        h('p', { className: 'page-desc' }, '参数化建模、WebGL2 隐式滚球包络、逐像素暴露判定、剖面折线法对比、GPU 随机雷击与 IndexedDB 本地台账均在浏览器内完成。')
      ),
      h('div', { className: 'flex' },
        button('进入 3D 校核', () => go('view3d'), 'primary'),
        button('生成报告', () => go('report'))
      )
    ),
    h('div', { className: 'grid cols-4' },
      statCard('建档站址', String(s.projects.length), 'IndexedDB 本地持久化', 'info'),
      statCard('设备对象', String(p.equipment.length), '主变 / GIS / 构架 / 母线桥 / 出线', 'info'),
      statCard('接闪器', String(p.terminals.length), `针 ${p.terminals.filter((t) => t.type === 'needle').length} · 线 ${p.terminals.filter((t) => t.type === 'wire').length}`, 'info'),
      statCard('暴露设备', String(exposed.length), worst ? `最严重 ${(worst.exposedRatio * 100).toFixed(1)}%` : '正在计算…', exposed.length ? 'bad' : 'ok')
    ),
    h('div', { className: 'grid cols-2' },
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, '精度自检：单针光线步进 vs 规范公式', badge(maxErr <= 5 ? `最大误差 ${maxErr.toFixed(2)} cm` : `误差 ${maxErr.toFixed(2)} cm`, maxErr <= 5 ? 'ok' : 'bad')),
        h('div', { className: 'table-wrap' },
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, 'hx/m'), h('th', { class: 'num' }, '公式 rx/m'), h('th', { class: 'num' }, 'CPU镜像步进/m'), h('th', { class: 'num' }, '误差/cm'), h('th', { class: 'num' }, '折线法/m'))),
            h('tbody', null, ...radiusCheck.map((r) => h('tr', null,
              h('td', null, formatNumber(r.hx, 0)),
              h('td', { className: 'num mono' }, formatNumber(r.formula, 4)),
              h('td', { className: 'num mono' }, formatNumber(r.marched, 4)),
              h('td', { className: `num ${r.rayMarchErrorCm <= 5 ? 'tone-ok' : 'tone-bad'}` }, r.rayMarchErrorCm.toFixed(3)),
              h('td', { className: 'num mono' }, formatNumber(r.brokenLine, 2))
            )))
          )
        ),
        h('p', { className: 'hint mt-12' }, 'WebGL 片元着色器使用同一解析包络 height-field 与符号二分；Vitest 中保留 5cm 容差回归测试。')
      ),
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, '当前工程风险'),
        worst ? h('div', { className: `callout ${worst.exposedRatio > 0.08 ? 'bad' : 'ok'}` },
          h('strong', null, p.equipment.find((e) => e.id === worst.equipmentId)?.name ?? worst.equipmentId),
          h('div', { className: 'mt-8' }, `暴露面积 ${worst.exposedArea.toFixed(1)} m² / ${worst.totalArea.toFixed(1)} m²，占比 ${(worst.exposedRatio * 100).toFixed(2)}%。采样 ${worst.sampleCount} 点，未保护 ${worst.exposedCount} 点。`)
        ) : h('div', { className: 'callout' }, '暴露统计采样计算中…'),
        h('div', { className: 'list mt-12' },
          ...[...stats].sort((a, b) => b.exposedRatio - a.exposedRatio).slice(0, 6).map((st) => {
            const eq = p.equipment.find((e) => e.id === st.equipmentId);
            return h('button', { className: 'list-item', onclick: () => { store.set({ selectedEquipmentId: eq?.id }); go('view3d'); } },
              h('div', { className: 'title-line' }, eq?.name ?? st.equipmentId, badge(`${(st.exposedRatio * 100).toFixed(1)}%`, st.exposedRatio > 0.08 ? 'bad' : st.exposedRatio > 0.015 ? 'warn' : 'ok')),
              h('div', { className: 'sub' }, `${eq?.bay ?? '未分间隔'} · 暴露 ${st.exposedArea.toFixed(1)} m² · 保护接闪器 ${st.protectingTerminalIds.length} 个`)
            );
          })
        )
      )
    ),
    h('section', { className: 'card card-pad' },
      h('h3', { className: 'card-title' }, '工作流'),
      h('div', { className: 'grid cols-4' },
        ...([
          ['sites', '1 站址台账', '电压等级、地闪密度、防雷类别和滚球半径'],
          ['equipment', '2 设备建模', '参数化间隔与总平面 CSV 坐标导入'],
          ['terminals', '3 接闪器布置', '平面拖拽针位，悬链线弧垂随张力温度刷新'],
          ['report', '4 校核报告', 'hx 水平面、暴露清单、绕击次数与 PNG/CSV']
        ] as Array<[PageKey, string, string]>).map(([key, title, desc]) =>
          h('button', { className: 'list-item', onclick: () => go(key) }, h('strong', null, title), h('span', { className: 'sub' }, desc))
        )
      )
    )
  );
}
