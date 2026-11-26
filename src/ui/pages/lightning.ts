import { lightningCsv, downloadText } from '../../core/csv';
import { saveCheckResult } from '../../core/db';
import { runLightningMonteCarlo, strikingDistance } from '../../core/lightning';
import { formatNumber } from '../../core/standards';
import { store } from '../../core/state';
import { badge, button, h, numberInput, statCard } from '../dom';
import type { PageHandle } from '../types';

export function lightningPage(): PageHandle {
  const s = store.state!;
  let iterations = 300000;
  let running = false;
  const gpuCanvas = h('canvas', { className: 'heat-canvas', style: 'height:420px;background:#07111f' }) as HTMLCanvasElement;
  const heatCanvas = h('canvas', { className: 'heat-canvas' }) as HTMLCanvasElement;
  const resultBox = h('div', { className: 'grid' });

  function drawResult() {
    const result = store.state!.lightningResult;
    const p = store.state!.current;
    if (!result) {
      resultBox.replaceChildren(h('div', { className: 'callout' }, '尚未运行 EGM Monte Carlo。点击上方按钮；默认 30 万次，幅值按 lgP=-I/88 抽取，击距 rs=10·I^0.65。'));
      return;
    }
    drawHeatCanvas(heatCanvas);
    resultBox.replaceChildren(
      h('div', { className: 'grid cols-4' },
        statCard('模拟落点', result.iterations.toLocaleString(), 'CPU EGM 分类与年次数换算', 'info'),
        statCard('接闪器拦截', result.terminalStrikes.toLocaleString(), `${(result.terminalStrikes / result.iterations * 100).toFixed(2)}%`, 'ok'),
        statCard('设备绕击', result.equipmentStrikes.toLocaleString(), `${(result.equipmentStrikes / result.iterations * 100).toFixed(3)}%`, result.equipmentStrikes ? 'bad' : 'ok'),
        statCard('全站年绕击', result.totalShieldingFailuresPerYear.toFixed(5), '次/年', result.totalShieldingFailuresPerYear > 0.01 ? 'bad' : 'warn')
      ),
      h('section', { className: 'card card-pad' },
        h('h3', { className: 'card-title' }, '设备年绕击次数', button('导出绕击次数 CSV', () => downloadText('lightning-shielding-failures.csv', lightningCsv(p.equipment, result.equipmentStats)), 'primary', 'btn-sm')),
        h('div', { className: 'table-wrap' },
          h('table', { className: 'data' },
            h('thead', null, h('tr', null, h('th', null, '设备'), h('th', null, '类型'), h('th', { class: 'num' }, '模拟命中'), h('th', { class: 'num' }, '年绕击次数'), h('th', { class: 'num' }, '热力权重'))),
            h('tbody', null, ...p.equipment.map((eq) => {
              const st = result.equipmentStats[eq.id];
              return h('tr', null,
                h('td', null, eq.name), h('td', null, eq.kind),
                h('td', { className: 'num' }, String(st?.simulatedHits ?? 0)),
                h('td', { className: 'num mono tone-bad' }, st ? st.annualShieldingFailures.toExponential(3) : '0'),
                h('td', { className: 'num' }, st ? (st.heat * 1e6).toFixed(1) + ' ppm' : '0')
              );
            }))
          )
        )
      ),
      h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, '设备表面绕击热力'), heatCanvas)
    );
  }

  async function run() {
    if (running) return;
    running = true;
    runBtn.disabled = true;
    runBtn.textContent = 'EGM 计算中…';
    await new Promise((r) => setTimeout(r, 40));
    const p = store.state!.current;
    const result = runLightningMonteCarlo(p.site, p.equipment, p.terminals, iterations, 20261127);
    store.set({ lightningResult: result });
    await saveCheckResult(p.site.id, 'lightning', result);
    running = false;
    runBtn.disabled = false;
    runBtn.textContent = '重新运行 EGM 校核';
    drawResult();
    store.toast('雷击 Monte Carlo 与年绕击次数已保存 IndexedDB');
  }

  const runBtn = button('运行 30 万次 EGM 校核', () => void run(), 'primary');
  const el = h('div', { className: 'page' },
    h('div', { className: 'page-head' },
      h('div', null, h('h2', { className: 'page-title' }, '电气几何模型与雷击风险'), h('p', { className: 'page-desc' }, 'GPU 顶点着色器用 gl_VertexID + integer hash 直接撒 30 万个随机 prospective strikes；CPU EGM 按击距球判断接闪器、设备或大地先迎击，并结合地闪密度换算年绕击次数。')),
      h('div', { className: 'flex' },
        h('label', { className: 'flex small muted' }, '次数', numberInput(iterations, (v) => { iterations = Math.max(10000, Math.min(600000, Math.round(v / 10000) * 10000)); }, 50000, 10000, 600000)),
        runBtn
      )
    ),
    h('div', { className: 'callout' }, `当前 Ng=${s.current.site.lightning.groundFlashDensity} 次/(km²·a)，地形系数 ${s.current.site.lightning.terrainFactor}；示例：20kA 击距 ${formatNumber(strikingDistance(20), 1)}m，60kA 击距 ${formatNumber(strikingDistance(60), 1)}m，120kA 击距 ${formatNumber(strikingDistance(120), 1)}m。`),
    h('div', { className: 'grid cols-2' },
      h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, 'GPU 随机雷电流落点（300,000 vertices, zero buffers）', badge('WebGL2', 'ok')), gpuCanvas),
      h('section', { className: 'card card-pad' }, h('h3', { className: 'card-title' }, '模型说明'),
        h('div', { className: 'kv' },
          h('dt', null, '幅值分布'), h('dd', null, 'P(I>I₀)=10^(-I₀/88)，逆变换抽样并截断 300kA'),
          h('dt', null, '击距'), h('dd', { className: 'mono' }, 'r_s = 10 I^0.65 [m]'),
          h('dt', null, '迎击判据'), h('dd', null, '下行先导在距任一目标 rs 时迎击；迎击高度最高者命中'),
          h('dt', null, '年次数'), h('dd', { className: 'mono' }, 'N_eq = Ng·kd·A_site·(simulatedHits/N)'),
          h('dt', null, '热力'), h('dd', null, '仅把判定为设备绕击的接触点贴到设备附件/顶面采样位置')
        ),
        h('div', { className: 'callout bad mt-12' }, 'EGM 结果用于方案比选；工程设计仍应结合级距、保护角、海拔修正和院标公式。')
      )
    ),
    resultBox
  );

  function mount() {
    drawGpuStrikes(gpuCanvas, store.state!.current.site.width, store.state!.current.site.depth);
    drawResult();
  }
  return { el, mount, destroy() {} };
}

function drawHeatCanvas(canvas: HTMLCanvasElement) {
  const result = store.state?.lightningResult;
  const p = store.state!.current;
  if (!result) return;
  const parentW = canvas.parentElement?.clientWidth ?? 720;
  const w = Math.max(520, parentW - 34);
  const h = 380;
  const dpr = Math.min(devicePixelRatio, 2);
  canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const minX = -p.site.width / 2, minZ = -p.site.depth / 2;
  const sx = w / p.site.width;
  const sy = h / p.site.depth;
  const X = (x: number) => (x - minX) * sx;
  const Y = (z: number) => (z - minZ) * sy;
  ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#233753';
  for (let x = -p.site.width / 2; x <= p.site.width / 2; x += 20) { ctx.beginPath(); ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); ctx.stroke(); }
  for (let z = -p.site.depth / 2; z <= p.site.depth / 2; z += 20) { ctx.beginPath(); ctx.moveTo(0, Y(z)); ctx.lineTo(w, Y(z)); ctx.stroke(); }
  for (const eq of p.equipment) {
    const L = eq.params.length ?? eq.params.span ?? eq.params.bayWidth ?? 12;
    const W = eq.params.width ?? eq.params.depth ?? 8;
    ctx.fillStyle = 'rgba(96,165,250,.22)'; ctx.strokeStyle = '#7dd3fc';
    ctx.fillRect(X(eq.x - L / 2), Y(eq.z - W / 2), L * sx, W * sy);
    ctx.strokeRect(X(eq.x - L / 2), Y(eq.z - W / 2), L * sx, W * sy);
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const pt of result.points) {
    const t = Math.min(1, pt.current / 140);
    ctx.fillStyle = `rgba(255,${Math.round(220 - t * 180)},40,${0.25 + t * 0.5})`;
    ctx.beginPath(); ctx.arc(X(pt.x), Y(pt.z), 2.2 + t * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#e2e8f0'; ctx.font = '13px sans-serif'; ctx.fillText(`${result.points.length} 个设备绕击接触点（最多展示 18,000）`, 12, 20);
}

function drawGpuStrikes(canvas: HTMLCanvasElement, siteW: number, siteD: number) {
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl) return;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  canvas.width = canvas.clientWidth * dpr || 900;
  canvas.height = 420 * dpr;
  gl.viewport(0, 0, canvas.width, canvas.height);
  const vs = `#version 300 es
  precision highp float;
  out float vI;
  uint h1(uint n){ n=(n<<13u)^n; n=n*(n*n*1597334677u+60493u); return n & 0x00ffffffu; }
  float rf(uint n){ return float(h1(n))/16777215.0; }
  void main(){
    uint id=uint(gl_VertexID);
    float x=rf(id); float z=rf(id+101u); float u=max(1e-6, rf(id+9001u));
    float I=min(300.0,-88.0*log(u)/log(10.0)); vI=I;
    gl_Position=vec4((x-.5)*1.92, (z-.5)*1.92, 0,1);
    gl_PointSize=1.25;
  }`;
  const fs = `#version 300 es
  precision highp float; in float vI; out vec4 c;
  void main(){ vec2 q=gl_PointCoord-.5; if(dot(q,q)>.25) discard;
    float t=clamp(vI/160.0,0.,1.);
    vec3 col=mix(vec3(.1,.7,1.),vec3(1.,.25,.08),t);
    c=vec4(col,.55);
  }`;
  const compile = (type: number, src: string) => { const sh = gl.createShader(type)!; gl.shaderSource(sh, src); gl.compileShader(sh); return sh; };
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); gl.useProgram(p);
  gl.clearColor(0.03, 0.07, 0.12, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.drawArrays(gl.POINTS, 0, 300000);
  void siteW; void siteD;
}
