import { calculateAllExposure } from './exposure';
import type { LightningResult } from './lightning';
import { listProjects, saveCheckResult, saveProject } from './db';
import type { ExposureStat, ProjectRecord } from './types';

export type PageKey = 'dashboard' | 'sites' | 'equipment' | 'terminals' | 'view3d' | 'section' | 'lightning' | 'report';

export interface AppState {
  projects: ProjectRecord[];
  current: ProjectRecord;
  page: PageKey;
  selectedEquipmentId?: string;
  selectedTerminalId?: string;
  exposure: Record<string, ExposureStat>;
  lightningResult?: LightningResult;
  exposureBusy: boolean;
  compareBaseline?: ProjectRecord;
  compareEnabled: boolean;
  envelopeVisible: boolean;
  heatmapVisible: boolean;
  exposureOverlay: boolean;
  fps: number;
  toast?: string;
}

type Listener = () => void;

class Store {
  state: AppState | null = null;
  private listeners = new Set<Listener>();
  private saveTimer: number | undefined;
  private exposureTimer: number | undefined;

  async init() {
    const projects = await listProjects();
    this.state = {
      projects,
      current: projects[0],
      page: 'dashboard',
      exposure: {},
      exposureBusy: false,
      compareEnabled: false,
      envelopeVisible: true,
      heatmapVisible: true,
      exposureOverlay: true,
      fps: 0
    };
    this.scheduleExposure(0);
    this.emit();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn();
  }

  set(patch: Partial<AppState>) {
    if (!this.state) return;
    Object.assign(this.state, patch);
    this.emit();
  }

  toast(message: string) {
    this.set({ toast: message });
    window.setTimeout(() => {
      if (this.state?.toast === message) this.set({ toast: undefined });
    }, 2600);
  }

  async selectProject(siteId: string) {
    const current = this.state!.projects.find((p) => p.site.id === siteId);
    if (!current) return;
    this.set({ current, selectedEquipmentId: undefined, selectedTerminalId: undefined, compareBaseline: undefined, compareEnabled: false });
    this.scheduleExposure(0);
  }

  async createProject(project: ProjectRecord) {
    await saveProject(project);
    this.state!.projects = [project, ...this.state!.projects];
    this.set({ current: project, page: 'equipment' });
    this.scheduleExposure(0);
  }

  /** Mutate current project, persist to IndexedDB and refresh derived stats. */
  commit(mutator?: (draft: ProjectRecord) => void, options: { exposureDelay?: number; silent?: boolean } = {}) {
    if (!this.state) return;
    mutator?.(this.state.current);
    this.state.current.updatedAt = Date.now();
    const idx = this.state.projects.findIndex((p) => p.site.id === this.state!.current.site.id);
    if (idx >= 0) this.state.projects[idx] = this.state.current;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void saveProject(this.state!.current), 250);
    this.scheduleExposure(options.exposureDelay ?? 260);
    if (!options.silent) this.emit();
  }

  scheduleExposure(delay = 260) {
    if (!this.state) return;
    window.clearTimeout(this.exposureTimer);
    this.set({ exposureBusy: true });
    this.exposureTimer = window.setTimeout(() => {
      if (!this.state) return;
      const { equipment, terminals, site } = this.state.current;
      this.state.exposure = calculateAllExposure(equipment, terminals, site.lightning.rollingRadius, 430);
      this.state.exposureBusy = false;
      this.emit();
      void saveCheckResult(site.id, 'exposure', this.state.exposure);
    }, delay) as unknown as number;
  }

  enableCompare() {
    if (!this.state) return;
    this.set({ compareEnabled: true, compareBaseline: structuredClone(this.state.current) });
  }

  disableCompare() {
    this.set({ compareEnabled: false, compareBaseline: undefined });
  }
}

export const store = new Store();
