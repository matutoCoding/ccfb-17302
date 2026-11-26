import { buildProtectionModel, type ProtectionModel } from '../core/rollingSphere';
import type { ProjectRecord, Vec3 } from '../core/types';
import {
  envelopeFragmentShader,
  fullscreenVertexShader,
  lineFragmentShader,
  lineVertexShader,
  MAX_BRIDGES,
  MAX_PROTECTION_NODES,
  meshFragmentShader,
  meshVertexShader,
  pointFragmentShader,
  pointVertexShader,
  solidFragmentShader,
  solidVertexShader
} from './shaders';
import { buildEquipmentMesh, buildGroundLines, buildTerminalLines, type SceneMeshData } from './sceneMesh';
import { identity, invert, lookAt, multiply, perspective, transformVec4 } from './mat4';

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    console.error(log, source);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Program link failed: ${gl.getProgramInfoLog(p)}`);
  return p;
}

interface BufferSet {
  vao: WebGLVertexArrayObject;
  count: number;
  buffers: WebGLBuffer[];
}

export interface MarkerPoint extends Vec3 {
  color?: [number, number, number];
  size?: number;
}

export interface Viewer3DOptions {
  project: ProjectRecord;
  exposureOverlay?: boolean;
  envelope?: boolean;
  onSelectEquipment?: (id: string | undefined) => void;
  onFps?: (fps: number) => void;
}

export class Viewer3D {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  options: Viewer3DOptions;
  project: ProjectRecord;
  private meshProgram: WebGLProgram;
  private lineProgram: WebGLProgram;
  private pointProgram: WebGLProgram;
  private envelopeProgram: WebGLProgram;
  private solidProgram: WebGLProgram;
  private equipmentMesh?: BufferSet;
  private terminalLines?: BufferSet;
  private groundLines?: BufferSet;
  private markerSet?: BufferSet;
  private sphereSet?: BufferSet;
  private fbo!: WebGLFramebuffer;
  private colorTex!: WebGLTexture;
  private depthTex!: WebGLTexture;
  private fullscreenVao: WebGLVertexArrayObject;
  private protection!: ProtectionModel;
  private nodeData = new Float32Array(MAX_PROTECTION_NODES * 4);
  private bridgeAData = new Float32Array(MAX_BRIDGES * 4);
  private bridgeBData = new Float32Array(MAX_BRIDGES * 4);
  private nodeCount = 0;
  private bridgeCount = 0;
  private raf = 0;
  private resizeObs?: ResizeObserver;
  private destroyed = false;
  private yaw = -0.72;
  private pitch = 0.62;
  private distance = 245;
  private target: [number, number, number] = [0, 8, 0];
  private eye: [number, number, number] = [0, 80, 220];
  private viewProj = identity();
  private invViewProj = identity();
  private width = 1;
  private height = 1;
  private renderScale = 0.82;
  private lastFrame = performance.now();
  private fpsAcc = 0;
  private fpsFrames = 0;
  private selectedEquipmentId?: string;
  private markers: MarkerPoint[] = [];
  private ball: { center: Vec3; radius: number; visible: boolean } | null = null;
  private heatPoints: MarkerPoint[] = [];
  private pointer = { down: false, x: 0, y: 0, startX: 0, startY: 0, button: 0, moved: false };
  private onPointerDown: (e: PointerEvent) => void;
  private onPointerMove: (e: PointerEvent) => void;
  private onPointerUp: (e: PointerEvent) => void;
  private onWheel: (e: WheelEvent) => void;
  private onContextMenu: (e: Event) => void;

  constructor(canvas: HTMLCanvasElement, options: Viewer3DOptions) {
    this.canvas = canvas;
    this.options = options;
    this.project = options.project;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('当前浏览器不支持 WebGL2');
    this.gl = gl;
    this.meshProgram = createProgram(gl, meshVertexShader, meshFragmentShader);
    this.lineProgram = createProgram(gl, lineVertexShader, lineFragmentShader);
    this.pointProgram = createProgram(gl, pointVertexShader, pointFragmentShader);
    this.envelopeProgram = createProgram(gl, fullscreenVertexShader, envelopeFragmentShader);
    this.solidProgram = createProgram(gl, solidVertexShader, solidFragmentShader);
    this.fullscreenVao = gl.createVertexArray()!;
    this.sphereSet = this.createSphere(28, 18);

    this.onPointerDown = (e) => this.handleDown(e);
    this.onPointerMove = (e) => this.handleMove(e);
    this.onPointerUp = (e) => this.handleUp(e);
    this.onWheel = (e) => this.handleWheel(e);
    this.onContextMenu = (e) => e.preventDefault();
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.setProject(this.project);
    this.loop();
  }

  setSelectedEquipment(id?: string) {
    this.selectedEquipmentId = id;
  }

  setMarkers(points: MarkerPoint[]) {
    this.markers = points;
    this.rebuildMarkers();
  }

  setHeatPoints(points: MarkerPoint[]) {
    this.heatPoints = points;
    this.rebuildMarkers();
  }

  setBall(center: Vec3 | null, radius = this.project.site.lightning.rollingRadius) {
    this.ball = center ? { center, radius, visible: true } : null;
  }

  setEnvelopeVisible(v: boolean) {
    this.options.envelope = v;
  }

  setExposureOverlay(v: boolean) {
    this.options.exposureOverlay = v;
  }

  setProject(project: ProjectRecord) {
    this.project = project;
    this.protection = buildProtectionModel(project.terminals, project.site.lightning.rollingRadius, {
      wireSamples: 8,
      maxBridges: 12
    });
    this.nodeCount = Math.min(MAX_PROTECTION_NODES, this.protection.nodes.length);
    for (let i = 0; i < this.nodeCount; i++) {
      const n = this.protection.nodes[i];
      this.nodeData.set([n.x, n.z, n.h, n.kind === 'needle' ? 1 : 0], i * 4);
    }
    this.bridgeCount = Math.min(MAX_BRIDGES, this.protection.bridges.length);
    for (let i = 0; i < this.bridgeCount; i++) {
      const b = this.protection.bridges[i];
      this.bridgeAData.set([b.ax, b.az, b.bx, b.bz], i * 4);
      this.bridgeBData.set([b.cx, b.cz, b.cy, b.sphereRadius], i * 4);
    }
    this.equipmentMesh = this.uploadMeshData(buildEquipmentMesh(project.equipment));
    this.terminalLines = this.uploadLineData(buildTerminalLines(project.terminals));
    this.groundLines = this.uploadLineData(buildGroundLines(project.site.width, project.site.depth));
  }

  private uploadMeshData(data: SceneMeshData): BufferSet {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    const attribs: Array<[number, number[], number]> = [
      [0, data.positions, 3],
      [1, data.normals, 3],
      [2, data.colors, 3],
      [3, data.equipmentIds, 1]
    ];
    for (const [loc, arr, size] of attribs) {
      const buf = gl.createBuffer()!;
      buffers.push(buf);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    return { vao, count: data.positions.length / 3, buffers };
  }

  private uploadLineData(data: { positions: number[]; colors: number[] }): BufferSet {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    for (const [loc, arr, size] of [[0, data.positions, 3], [1, data.colors, 3]] as const) {
      const buf = gl.createBuffer()!;
      buffers.push(buf);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    return { vao, count: data.positions.length / 3, buffers };
  }

  private rebuildMarkers() {
    const all = [
      ...this.heatPoints.map((p) => ({ ...p, color: p.color ?? [1, 0.35, 0.05] as [number, number, number] })),
      ...this.markers.map((p) => ({ ...p, color: p.color ?? [1, 0.05, 0.05] as [number, number, number] }))
    ];
    const positions: number[] = [];
    const colors: number[] = [];
    for (const p of all) {
      positions.push(p.x, p.y + 0.15, p.z);
      colors.push(...(p.color ?? [1, 0, 0]));
    }
    this.markerSet?.buffers.forEach((b) => this.gl.deleteBuffer(b));
    if (this.markerSet) this.gl.deleteVertexArray(this.markerSet.vao);
    this.markerSet = positions.length ? this.uploadLineData({ positions, colors }) : undefined;
  }

  private createSphere(stacks: number, slices: number): BufferSet {
    const positions: number[] = [];
    const normals: number[] = [];
    for (let i = 0; i < stacks; i++) {
      const v0 = i / stacks;
      const v1 = (i + 1) / stacks;
      const p0 = v0 * Math.PI;
      const p1 = v1 * Math.PI;
      for (let j = 0; j < slices; j++) {
        const t0 = (j / slices) * Math.PI * 2;
        const t1 = ((j + 1) / slices) * Math.PI * 2;
        const verts = [
          [Math.sin(p0) * Math.cos(t0), Math.cos(p0), Math.sin(p0) * Math.sin(t0)],
          [Math.sin(p1) * Math.cos(t0), Math.cos(p1), Math.sin(p1) * Math.sin(t0)],
          [Math.sin(p1) * Math.cos(t1), Math.cos(p1), Math.sin(p1) * Math.sin(t1)],
          [Math.sin(p0) * Math.cos(t0), Math.cos(p0), Math.sin(p0) * Math.sin(t0)],
          [Math.sin(p1) * Math.cos(t1), Math.cos(p1), Math.sin(p1) * Math.sin(t1)],
          [Math.sin(p0) * Math.cos(t1), Math.cos(p0), Math.sin(p0) * Math.sin(t1)]
        ];
        for (const v of verts) {
          positions.push(...v);
          normals.push(...v);
        }
      }
    }
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    for (const [loc, arr] of [[0, positions], [1, normals]] as const) {
      const buf = gl.createBuffer()!;
      buffers.push(buf);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    return { vao, count: positions.length / 3, buffers };
  }

  private resize() {
    const parent = this.canvas.parentElement;
    const cssW = Math.max(1, parent?.clientWidth ?? this.canvas.clientWidth ?? 800);
    const cssH = Math.max(1, parent?.clientHeight ?? this.canvas.clientHeight ?? 520);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.floor(cssW * dpr * this.renderScale));
    const h = Math.max(1, Math.floor(cssH * dpr * this.renderScale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.width = w;
      this.height = h;
      this.createFramebuffer(w, h);
    }
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
  }

  private createFramebuffer(w: number, h: number) {
    const gl = this.gl;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.colorTex) gl.deleteTexture(this.colorTex);
    if (this.depthTex) gl.deleteTexture(this.depthTex);
    this.colorTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.depthTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      console.warn('Framebuffer incomplete; envelope depth compositing disabled');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private updateCamera() {
    const cp = Math.cos(this.pitch);
    this.eye = [
      this.target[0] + this.distance * cp * Math.sin(this.yaw),
      this.target[1] + this.distance * Math.sin(this.pitch),
      this.target[2] + this.distance * cp * Math.cos(this.yaw)
    ];
    const proj = perspective(Math.PI / 4.2, this.width / this.height, 0.1, 1200);
    const view = lookAt(this.eye, this.target, [0, 1, 0]);
    this.viewProj = multiply(proj, view);
    this.invViewProj = invert(this.viewProj);
  }

  private uploadProtection(prog: WebGLProgram) {
    const gl = this.gl;
    gl.uniform1f(gl.getUniformLocation(prog, 'uRollingR'), this.project.site.lightning.rollingRadius);
    gl.uniform1i(gl.getUniformLocation(prog, 'uNodeCount'), this.nodeCount);
    const nodesLoc = gl.getUniformLocation(prog, 'uNodes[0]');
    if (nodesLoc) gl.uniform4fv(nodesLoc, this.nodeData);
    gl.uniform1i(gl.getUniformLocation(prog, 'uBridgeCount'), this.bridgeCount);
    const ba = gl.getUniformLocation(prog, 'uBridgeA[0]');
    const bb = gl.getUniformLocation(prog, 'uBridgeB[0]');
    if (ba) gl.uniform4fv(ba, this.bridgeAData);
    if (bb) gl.uniform4fv(bb, this.bridgeBData);
  }

  private loop = () => {
    if (this.destroyed) return;
    this.render();
    this.raf = requestAnimationFrame(this.loop);
  };

  private render() {
    const gl = this.gl;
    this.resize();
    this.updateCamera();
    const now = performance.now();
    const dt = now - this.lastFrame;
    this.lastFrame = now;
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc > 700) {
      const fps = Math.round(1000 / (this.fpsAcc / this.fpsFrames));
      this.options.onFps?.(fps);
      if (fps < 30 && this.renderScale > 0.58) {
        this.renderScale = Math.max(0.58, this.renderScale - 0.08);
        this.resize();
      } else if (fps > 52 && this.renderScale < 1) {
        this.renderScale = Math.min(1, this.renderScale + 0.04);
        this.resize();
      }
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.035, 0.055, 0.075, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    gl.useProgram(this.meshProgram);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProgram, 'uViewProj'), false, this.viewProj);
    this.uploadProtection(this.meshProgram);
    gl.uniform1i(gl.getUniformLocation(this.meshProgram, 'uExposureOverlay'), this.options.exposureOverlay === false ? 0 : 1);
    const selectedIndex = this.project.equipment.findIndex((e) => e.id === this.selectedEquipmentId);
    gl.uniform1f(gl.getUniformLocation(this.meshProgram, 'uSelectedEquipment'), selectedIndex);
    gl.uniform1f(gl.getUniformLocation(this.meshProgram, 'uTime'), now / 1000);
    if (this.equipmentMesh) {
      gl.bindVertexArray(this.equipmentMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.equipmentMesh.count);
    }

    gl.useProgram(this.lineProgram);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.lineProgram, 'uViewProj'), false, this.viewProj);
    gl.lineWidth(2);
    if (this.groundLines) {
      gl.bindVertexArray(this.groundLines.vao);
      gl.drawArrays(gl.LINES, 0, this.groundLines.count);
    }
    if (this.terminalLines) {
      gl.bindVertexArray(this.terminalLines.vao);
      gl.drawArrays(gl.LINES, 0, this.terminalLines.count);
    }

    if (this.markerSet) {
      gl.useProgram(this.pointProgram);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.pointProgram, 'uViewProj'), false, this.viewProj);
      gl.uniform1f(gl.getUniformLocation(this.pointProgram, 'uPointSize'), 9 * Math.min(window.devicePixelRatio || 1, 1.5));
      gl.bindVertexArray(this.markerSet.vao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, this.markerSet.count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (this.ball?.visible && this.sphereSet) {
      gl.useProgram(this.solidProgram);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.solidProgram, 'uViewProj'), false, this.viewProj);
      gl.uniform3f(gl.getUniformLocation(this.solidProgram, 'uSolidColor'), 0.2, 0.85, 1);
      gl.uniform1f(gl.getUniformLocation(this.solidProgram, 'uOpacity'), 0.24);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(this.sphereSet.vao);
      const model = this.scaleTranslate(this.ball.center, this.ball.radius);
      const vpModel = multiply(this.viewProj, model);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.solidProgram, 'uViewProj'), false, vpModel);
      gl.drawArrays(gl.TRIANGLES, 0, this.sphereSet.count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.envelopeProgram);
    gl.bindVertexArray(this.fullscreenVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.uniform1i(gl.getUniformLocation(this.envelopeProgram, 'uSceneColor'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.uniform1i(gl.getUniformLocation(this.envelopeProgram, 'uSceneDepth'), 1);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.envelopeProgram, 'uInvViewProj'), false, this.invViewProj);
    gl.uniform3fv(gl.getUniformLocation(this.envelopeProgram, 'uEye'), this.eye);
    gl.uniform2f(gl.getUniformLocation(this.envelopeProgram, 'uResolution'), this.canvas.width, this.canvas.height);
    gl.uniform1f(gl.getUniformLocation(this.envelopeProgram, 'uEnabled'), this.options.envelope === false ? 0 : 1);
    gl.uniform1f(gl.getUniformLocation(this.envelopeProgram, 'uTime'), now / 1000);
    this.uploadProtection(this.envelopeProgram);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private scaleTranslate(c: Vec3, radius: number) {
    const m = new Float32Array([
      radius, 0, 0, 0,
      0, radius, 0, 0,
      0, 0, radius, 0,
      c.x, c.y, c.z, 1
    ]);
    return m;
  }

  private eventNdc(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: -(((e.clientY - rect.top) / rect.height) * 2 - 1),
      px: e.clientX - rect.left,
      py: e.clientY - rect.top
    };
  }

  private handleDown(e: PointerEvent) {
    this.pointer.down = true;
    this.pointer.button = e.button;
    this.pointer.x = this.pointer.startX = e.clientX;
    this.pointer.y = this.pointer.startY = e.clientY;
    this.pointer.moved = false;
    this.canvas.setPointerCapture?.(e.pointerId);
  }

  private handleMove(e: PointerEvent) {
    if (!this.pointer.down) return;
    const dx = e.clientX - this.pointer.x;
    const dy = e.clientY - this.pointer.y;
    if (Math.hypot(e.clientX - this.pointer.startX, e.clientY - this.pointer.startY) > 5) this.pointer.moved = true;
    if (this.pointer.button === 2 || e.shiftKey) {
      const scale = this.distance * 0.0016;
      const right: [number, number, number] = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
      this.target[0] -= right[0] * dx * scale;
      this.target[2] -= right[2] * dx * scale;
      this.target[1] = Math.max(2, this.target[1] + dy * scale * 0.6);
    } else {
      this.yaw -= dx * 0.006;
      this.pitch = Math.min(1.45, Math.max(0.12, this.pitch + dy * 0.005));
    }
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
  }

  private handleUp(e: PointerEvent) {
    if (this.pointer.down && !this.pointer.moved && this.pointer.button === 0) this.pick(e);
    this.pointer.down = false;
  }

  private handleWheel(e: WheelEvent) {
    e.preventDefault();
    this.distance = Math.min(520, Math.max(45, this.distance * Math.exp(e.deltaY * 0.001)));
  }

  private pick(e: PointerEvent) {
    const ndc = this.eventNdc(e);
    const clip = [ndc.x, ndc.y, -1, 1] as [number, number, number, number];
    const far = [ndc.x, ndc.y, 1, 1] as [number, number, number, number];
    const nearW = this.clipToWorld(clip);
    const farW = this.clipToWorld(far);
    const dir = [farW[0] - nearW[0], farW[1] - nearW[1], farW[2] - nearW[2]];
    const len = Math.hypot(...dir) || 1;
    dir.forEach((_, i) => (dir[i] /= len));
    let best: { id?: string; t: number } = { t: Infinity };
    this.project.equipment.forEach((eq) => {
      const radius = Math.max(8, getRadius(eq));
      const center: [number, number, number] = [eq.x, getTop(eq) * 0.45, eq.z];
      const t = raySphere(this.eye, dir as [number, number, number], center, radius);
      if (t !== null && t < best.t) best = { id: eq.id, t };
    });
    this.selectedEquipmentId = best.id;
    this.options.onSelectEquipment?.(best.id);
  }

  private clipToWorld(clip: [number, number, number, number]): [number, number, number] {
    const w = transformVec4(this.invViewProj, clip);
    return [w[0] / w[3], w[1] / w[3], w[2] / w[3]];
  }

  dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }
}

function raySphere(o: number[], d: number[], c: number[], r: number): number | null {
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  const b = ox * d[0] + oy * d[1] + oz * d[2];
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : null;
}

function getRadius(eq: ProjectRecord['equipment'][number]): number {
  const p = eq.params;
  return Math.max(p.length ?? p.span ?? p.bayWidth ?? 10, p.width ?? p.depth ?? 8) * 0.65;
}

function getTop(eq: ProjectRecord['equipment'][number]): number {
  const p = eq.params;
  return p.gantryHeight ?? p.height ?? p.bodyHeight ?? 8;
}
