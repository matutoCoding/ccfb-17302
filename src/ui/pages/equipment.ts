import { PLAN_CSV_TEMPLATE, parseSitePlanCsv } from '../../core/csv';
import { defaultEquipmentParams } from '../../core/equipmentModel';
import { store } from '../../core/state';
import { uid } from '../../core/standards';
import type { Equipment, EquipmentKind } from '../../core/types';
import { badge, button, field, h, numberInput, textInput } from '../dom';

const KIND_LABEL: Record<EquipmentKind, string> = {
  transformer: '主变压器',
  gis: 'GIS',
  gantry: '门型构架',
  busbridge: '母线桥',
  outlet: '出线间隔'
};

export function equipmentPage(rerender: () => void): HTMLElement {
  const s = store.state!;
  const project = s.current;
  const selected = project.equipment.find((e) => e.id === s.selectedEquipmentId) ?? project.equipment[0];
  if (selected && s.selectedEquipmentId !== selected.id) store.set({ selectedEquipmentId: selected.id });

  const addEquipment = (kind: EquipmentKind) => {
    const eq: Equipment = {
      id: uid('eq'),
      siteId: project.site.id,
      kind,
      name: `${KIND_LABEL[kind]} ${project.equipment.filter((e) => e.kind === kind).length + 1}`,
      bay: '新增间隔',
      x: Math.round((Math.random() - 0.5) * 80),
      z: Math.round((Math.random() - 0.5) * 70),
      rotation: 0,
      params: defaultEquipmentParams(kind)
    };
    store.commit((p) => p.equipment.push(eq));
    store.set({ selectedEquipmentId: eq.id });
    rerender();
  };

  const updateParam = (key: string, value: number) => {
    if (!selected) return;
    store.commit((p) => {
      const eq = p.equipment.find((e) => e.id === selected.id);
      if (eq) eq.params[key] = value;
    });
  };

  const editor = selected ? h('div', null,
    h('div', { className: 'form-grid' },
      field('设备名称', textInput(selected.name, (v) => store.commit((p) => { const e = p.equipment.find((x) => x.id === selected.id); if (e) e.name = v; }, { exposureDelay: 0 }))),
      field('间隔/回路', textInput(selected.bay ?? '', (v) => store.commit((p) => { const e = p.equipment.find((x) => x.id === selected.id); if (e) e.bay = v; }, { exposureDelay: 0 }))),
      field('平面 X/m', numberInput(selected.x, (v) => store.commit((p) => { const e = p.equipment.find((x) => x.id === selected.id); if (e) e.x = v; }), 0.5, -500, 500)),
      field('平面 Z/m', numberInput(selected.z, (v) => store.commit((p) => { const e = p.equipment.find((x) => x.id === selected.id); if (e) e.z = v; }), 0.5, -500, 500)),
      field('水平转角/rad', numberInput(selected.rotation, (v) => store.commit((p) => { const e = p.equipment.find((x) => x.id === selected.id); if (e) e.rotation = v; }), 0.01, -Math.PI * 2, Math.PI * 2))
    ),
    h('h4', { className: 'mt-16' }, '参数化尺寸'),
    h('div', { className: 'form-grid' },
      ...Object.entries(selected.params).map(([key, val]) => field(paramLabel(key), numberInput(val, (v) => updateParam(key, v), 0.1, 0, 300)))
    ),
    button('删除该设备', () => {
      if (!window.confirm(`删除 ${selected.name}？`)) return;
      store.commit((p) => { p.equipment = p.equipment.filter((e) => e.id !== selected.id); });
      store.set({ selectedEquipmentId: undefined });
      rerender();
    }, 'danger mt-12')
  ) : h('div', { className: 'callout' }, '暂无设备，请从上方添加或导入 CSV。');

  let csvText = PLAN_CSV_TEMPLATE;
  const csvArea = h('textarea', { className: 'input', value: csvText, oninput: (e: Event) => { csvText = (e.target as HTMLTextAreaElement).value; } }) as HTMLTextAreaElement;
  const fileInput = h('input', {
    type: 'file', accept: '.csv,text/csv',
    onchange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      csvText = await file.text();
      csvArea.value = csvText;
    }
  }) as HTMLInputElement;

  return h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null, h('h2', { className: 'page-title' }, '设备建模与总平面导入'), h('p', { className: 'page-desc' }, '设备区由参数化间隔拼装；表面采样与 WebGL 逐像素校核共用同一组尺寸。CSV 坐标单位为 m，支持中英文表头。')),
      h('div', { className: 'flex flex-wrap' },
        ...(Object.keys(KIND_LABEL) as EquipmentKind[]).map((k) => button(`+ ${KIND_LABEL[k]}`, () => addEquipment(k), 'primary'))
      )
    ),
    h('div', { className: 'layout-1-3' },
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, `设备清单（${project.equipment.length}）`),
        h('div', { className: 'table-wrap' },
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, '名称'), h('th', null, '类型'), h('th', null, '间隔'), h('th', { class: 'num' }, 'X'), h('th', { class: 'num' }, 'Z'), h('th', null, '暴露'))),
            h('tbody', null, ...project.equipment.map((eq) => {
              const st = s.exposure[eq.id];
              return h('tr', { className: eq.id === selected?.id ? 'selected' : '', onclick: () => { store.set({ selectedEquipmentId: eq.id }); rerender(); }, style: 'cursor:pointer' },
                h('td', null, eq.name, eq.imported ? badge('CSV', 'info') : null),
                h('td', null, KIND_LABEL[eq.kind]),
                h('td', null, eq.bay ?? ''),
                h('td', { className: 'num mono' }, eq.x.toFixed(1)),
                h('td', { className: 'num mono' }, eq.z.toFixed(1)),
                h('td', null, st ? badge(`${(st.exposedRatio * 100).toFixed(1)}%`, st.exposedRatio > 0.08 ? 'bad' : st.exposedRatio > 0.015 ? 'warn' : 'ok') : '计算中')
              );
            }))
          )
        )
      ),
      h('div', { className: 'grid' },
        h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, '参数编辑'), editor),
        h('section', { className: 'card card-pad' },
          h('h3', { className: 'card-title' }, '总平面 CSV 坐标直接摆放'),
          h('div', { className: 'flex' }, fileInput, button('导入文本/文件 CSV', () => {
            try {
              const rows = parseSitePlanCsv(csvText, project.site.id);
              if (!rows.length) throw new Error('未解析到有效 x,z 行');
              store.commit((p) => p.equipment.push(...rows));
              store.toast(`已导入 ${rows.length} 台/组设备`);
              rerender();
            } catch (err) {
              window.alert(`CSV 导入失败：${(err as Error).message}`);
            }
          }, 'primary')),
          h('div', { className: 'mt-12' }, csvArea),
          h('p', { className: 'hint mt-8' }, '无表头列序：name,kind,x,z,rotation,length,width,height。类型可写“主变/GIS/构架/母线桥/出线”。')
        )
      )
    )
  );
}

function paramLabel(key: string): string {
  const map: Record<string, string> = {
    length: '长度/m', width: '宽度/m', depth: '纵深/m', height: '高度/m', bodyHeight: '本体高度/m',
    bushingHeight: '套管高度/m', bays: '间隔数', baySpacing: '间隔间距/m', span: '构架跨度/m',
    columnRadius: '立柱半径/m', beamHeight: '横梁高度/m', beamWidth: '横梁宽度/m',
    supportHeight: '支架高度/m', busHeight: '管母高度/m', bayWidth: '间隔宽度/m',
    gantryHeight: '构架顶高/m', apparatusHeight: '设备高度/m', radiatorDepth: '散热器厚度/m', radiatorHeight: '散热器高度/m'
  };
  return map[key] ?? key;
}
