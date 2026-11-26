import './styles.css';
import { store, type PageKey } from './core/state';
import { h } from './ui/dom';
import type { PageHandle } from './ui/types';
import { dashboardPage } from './ui/pages/dashboard';
import { sitesPage } from './ui/pages/sites';
import { equipmentPage } from './ui/pages/equipment';
import { terminalsPage } from './ui/pages/terminals';
import { view3dPage } from './ui/pages/view3d';
import { sectionPage } from './ui/pages/section';
import { lightningPage } from './ui/pages/lightning';
import { reportPage } from './ui/pages/report';

const NAV: Array<{ key: PageKey; icon: string; label: string; sub: string }> = [
  { key: 'dashboard', icon: '📊', label: '总览', sub: '精度自检与风险摘要' },
  { key: 'sites', icon: '🏢', label: '站址台账', sub: '电压等级 / Ng / R' },
  { key: 'equipment', icon: '🧩', label: '设备建模', sub: '参数化间隔 / CSV' },
  { key: 'terminals', icon: '⚡', label: '接闪器布置', sub: '针 / 避雷线 / 弧垂' },
  { key: 'view3d', icon: '🌐', label: '保护预览', sub: 'WebGL2 光线步进' },
  { key: 'section', icon: '📐', label: '剖面对比', sub: '滚球法 / 折线法' },
  { key: 'lightning', icon: '🌩️', label: '雷击风险', sub: 'GPU 落点 / EGM' },
  { key: 'report', icon: '📄', label: '校核报告', sub: 'hx 平面 / CSV / PNG' }
];

let currentHandle: PageHandle | null = null;

async function bootstrap() {
  const app = document.querySelector<HTMLDivElement>('#app')!;
  app.innerHTML = '<div style="display:grid;place-items:center;height:100%;color:#8ea6c8;font-size:15px">正在打开 IndexedDB 并生成示例 220kV 扩建站…</div>';
  await store.init();
  renderShell(app);
}

function renderShell(app: HTMLDivElement) {
  const s = store.state!;
  const content = h('main', { className: 'content', id: 'page-content' });
  const title = h('h1', null, NAV.find((n) => n.key === s.page)?.label ?? '');
  const projectSelect = h('select', {
    className: 'input project-select',
    onchange: (e: Event) => void store.selectProject((e.target as HTMLSelectElement).value).then(renderPage)
  } as Partial<HTMLSelectElement>,
    ...s.projects.map((p) => h('option', { value: p.site.id, selected: p.site.id === s.current.site.id }, p.site.name))
  ) as HTMLSelectElement;

  const topbar = h('header', { className: 'topbar' },
    title,
    projectSelect,
    h('div', { className: 'top-actions' },
      h('span', { className: 'chip' }, h('span', { className: 'storage-dot' }), 'IndexedDB 本地存储'),
      h('span', { className: 'chip' }, `R=${s.current.site.lightning.rollingRadius}m`)
    )
  );

  const nav = h('nav', { className: 'nav' },
    ...NAV.map((item) => h('button', {
      className: `nav-item ${s.page === item.key ? 'active' : ''}`,
      onclick: () => go(item.key)
    },
      h('span', { className: 'nav-icon' }, item.icon),
      h('span', { className: 'nav-label' }, h('strong', null, item.label), h('div', { className: 'small muted' }, item.sub))
    ))
  );

  const sidebar = h('aside', { className: 'sidebar' },
    h('div', { className: 'brand' }, h('div', { className: 'brand-mark' }, '滚'), h('div', { className: 'brand-text' }, h('div', { className: 'brand-title' }, '变电站防雷校核'), h('div', { className: 'brand-sub' }, 'Rolling Sphere Studio'))),
    nav,
    h('div', { className: 'side-foot' }, '单针单线精度目标：各 hx 半径误差 ≤ 5cm。性能目标：30 针 + 10 线 1080p ≥ 30fps，渲染器自动降分辨率保帧率。')
  );

  const shell = h('div', { className: 'app-shell' }, sidebar, h('div', { className: 'main' }, topbar, content));
  const toast = h('div', { className: 'toast hidden' });
  app.replaceChildren(shell, toast);

  let dashboardStatsRendered = false;
  store.subscribe(() => {
    const msg = store.state?.toast;
    toast.textContent = msg ?? '';
    toast.classList.toggle('hidden', !msg);
    if (store.state?.page !== 'dashboard') {
      dashboardStatsRendered = false;
    } else if (
      !dashboardStatsRendered &&
      !store.state.exposureBusy &&
      Object.keys(store.state.exposure).length > 0
    ) {
      dashboardStatsRendered = true;
      renderPage();
    }
  });

  function go(page: PageKey) {
    store.set({ page });
    dashboardStatsRendered = page === 'dashboard' && Object.keys(store.state!.exposure).length > 0;
    title.textContent = NAV.find((n) => n.key === page)?.label ?? '';
    document.querySelectorAll('.nav-item').forEach((el, i) => el.classList.toggle('active', NAV[i].key === page));
    renderPage();
  }

  function renderPage() {
    currentHandle?.destroy?.();
    content.replaceChildren();
    const page = store.state!.page;
    let handle: PageHandle;
    if (page === 'dashboard') handle = { el: dashboardPage(go) };
    else if (page === 'sites') handle = { el: sitesPage() };
    else if (page === 'equipment') handle = { el: equipmentPage(renderPage) };
    else if (page === 'terminals') handle = { el: terminalsPage(renderPage) };
    else if (page === 'view3d') handle = view3dPage();
    else if (page === 'section') handle = sectionPage();
    else if (page === 'lightning') handle = lightningPage();
    else handle = reportPage();
    currentHandle = handle;
    content.append(handle.el);
    handle.mount?.();
  }

  renderPage();
}

bootstrap().catch((err) => {
  console.error(err);
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `<pre style="padding:24px;color:#fecdd3">启动失败：${(err as Error).message}\n${(err as Error).stack ?? ''}</pre>`;
});
