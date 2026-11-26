import { deleteProject, duplicateProject } from '../../core/db';
import { CLASS_LABEL, ROLLING_RADIUS_BY_CLASS } from '../../core/standards';
import { createBlankProject } from '../../core/seed';
import { store } from '../../core/state';
import type { ProtectionClass, Site } from '../../core/types';
import { badge, button, field, h, numberInput, selectInput, textInput } from '../dom';

export function sitesPage(): HTMLElement {
  const s = store.state!;
  const site = s.current.site;

  const list = h('div', { className: 'list' },
    ...s.projects.map((p) => h('button', {
      className: `list-item ${p.site.id === site.id ? 'selected' : ''}`,
      onclick: () => void store.selectProject(p.site.id)
    },
      h('div', { className: 'title-line' }, p.site.name, badge(`${p.site.voltageLevel}kV`, 'info')),
      h('div', { className: 'sub' }, `${p.site.code} · ${p.site.region || '未填地区'} · 更新 ${new Date(p.updatedAt).toLocaleString('zh-CN')}`)
    ))
  );

  const form = h('div', { className: 'form-grid' },
    field('站址名称', textInput(site.name, (v) => store.commit((p) => { p.site.name = v; }, { exposureDelay: 0 }))),
    field('工程编号', textInput(site.code, (v) => store.commit((p) => { p.site.code = v; }, { exposureDelay: 0 }))),
    field('电压等级/kV', selectInput(site.voltageLevel, ([35, 110, 220, 330, 500] as const).map((v) => ({ value: v, label: `${v} kV` })), (v) => store.commit((p) => { p.site.voltageLevel = v; }, { exposureDelay: 0 }))),
    field('地区', textInput(site.region, (v) => store.commit((p) => { p.site.region = v; }, { exposureDelay: 0 }))),
    field('站区宽度/m', numberInput(site.width, (v) => store.commit((p) => { p.site.width = v; }), 1, 20, 1000)),
    field('站区深度/m', numberInput(site.depth, (v) => store.commit((p) => { p.site.depth = v; }), 1, 20, 1000)),
    field('防雷类别', selectInput<ProtectionClass>(site.lightning.protectionClass, (Object.keys(CLASS_LABEL) as ProtectionClass[]).map((v) => ({ value: v, label: CLASS_LABEL[v] })), (v) => {
      store.commit((p) => {
        p.site.lightning.protectionClass = v;
        if (v !== 'custom') p.site.lightning.rollingRadius = ROLLING_RADIUS_BY_CLASS[v];
      });
    })),
    field('滚球半径 R/m（可手填）', numberInput(site.lightning.rollingRadius, (v) => store.commit((p) => { p.site.lightning.rollingRadius = v; p.site.lightning.protectionClass = 'custom'; }), 0.5, 5, 200)),
    field('地闪密度 Ng/[次·km⁻²·a⁻¹]', numberInput(site.lightning.groundFlashDensity, (v) => store.commit((p) => { p.site.lightning.groundFlashDensity = v; }), 0.05, 0, 30)),
    field('地形/选择性系数', numberInput(site.lightning.terrainFactor, (v) => store.commit((p) => { p.site.lightning.terrainFactor = v; }), 0.01, 0.1, 5)),
    h('div', { className: 'full' }, field('备注', textInput(site.remark ?? '', (v) => store.commit((p) => { p.site.remark = v; }))))
  );

  return h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null, h('h2', { className: 'page-title' }, '站址台账'), h('p', { className: 'page-desc' }, '多站址保存在浏览器 IndexedDB `substation-rolling-sphere`；滚球半径、地闪密度和校核系数随站址持久化。')),
      h('div', { className: 'flex' },
        button('新建空白站', () => {
          const p = createBlankProject();
          void store.createProject(p);
        }, 'primary'),
        button('复制当前站', async () => {
          const copy = await duplicateProject(store.state!.current);
          store.state!.projects.unshift(copy);
          store.set({ projects: store.state!.projects, current: copy });
          store.toast('已复制并保存到站址台账');
        }),
        button('删除当前站', async () => {
          if (!window.confirm('确认从 IndexedDB 删除当前站址？此操作不可恢复。')) return;
          await deleteProject(site.id);
          const projects = store.state!.projects.filter((p) => p.site.id !== site.id);
          store.set({ projects, current: projects[0] ?? store.state!.current });
          store.toast('已删除');
        }, 'danger')
      )
    ),
    h('div', { className: 'layout-1-3' },
      h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, '站址列表'), list),
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, '建档与防雷参数', h('span', { className: 'spacer' }), badge('IndexedDB 自动保存', 'ok')),
        form,
        h('div', { className: 'callout mt-12' }, '雷电流幅值采用工程概率式 lgP=-I/88；如院标使用 IEEE 对数正态或其他地区公式，可在 `core/lightning.ts` 替换采样器。')
      )
    )
  );
}

export type { Site };
