export type ID = string;

export type ProtectionClass = 'I' | 'II' | 'III' | 'custom';

export type EquipmentKind =
  | 'transformer'
  | 'gis'
  | 'gantry'
  | 'busbridge'
  | 'outlet';

export interface SiteLightningConfig {
  /** 滚球半径，m */
  rollingRadius: number;
  protectionClass: ProtectionClass;
  /** 当地地闪密度 次/(km²·a) */
  groundFlashDensity: number;
  /** 校正系数 kd / 地形雷击选择性系数 */
  terrainFactor: number;
  /** 雷电流概率公式指数分母，平原常用 88 */
  currentExponentDenominator: number;
}

export interface Site {
  id: ID;
  name: string;
  code: string;
  voltageLevel: 35 | 110 | 220 | 330 | 500;
  region: string;
  longitude?: number;
  latitude?: number;
  /** 站区尺寸，m */
  width: number;
  depth: number;
  lightning: SiteLightningConfig;
  remark?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Equipment {
  id: ID;
  siteId: ID;
  kind: EquipmentKind;
  name: string;
  bay?: string;
  x: number;
  z: number;
  rotation: number;
  /** 参数化尺寸，单位 m */
  params: Record<string, number>;
  imported?: boolean;
}

export type NeedleKind = 'independent' | 'gantry';

export interface Needle {
  id: ID;
  siteId: ID;
  type: 'needle';
  needleKind: NeedleKind;
  name: string;
  x: number;
  z: number;
  /** 安装基础/构架顶标高，m */
  baseY: number;
  /** 针尖绝对标高，m */
  tipY: number;
  mountedEquipmentId?: ID;
}

export interface WireSpan {
  id: ID;
  siteId: ID;
  type: 'wire';
  name: string;
  start: { x: number; z: number; y: number };
  end: { x: number; z: number; y: number };
  /** 水平初张力，N */
  tension: number;
  /** 初张力状态温度，℃ */
  referenceTemperature: number;
  /** 校核温度，℃ */
  temperature: number;
  /** 导线单位长度重力，N/m */
  unitWeight: number;
  /** 截面积，mm² */
  areaMm2: number;
  /** 弹性模量，GPa */
  elasticModulusGpa: number;
  /** 线膨胀系数，1/℃ */
  thermalExpansion: number;
  mountedStartEquipmentId?: ID;
  mountedEndEquipmentId?: ID;
}

export type Terminal = Needle | WireSpan;

export interface SectionLine {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface ExposureStat {
  equipmentId: ID;
  totalArea: number;
  exposedArea: number;
  protectedArea: number;
  exposedRatio: number;
  sampleCount: number;
  exposedCount: number;
  protectingTerminalIds: ID[];
  terminalContributions: Array<{ terminalId: ID; count: number; ratio: number }>;
  worstPoint?: Vec3;
}

export interface LightningEquipmentStat {
  equipmentId: ID;
  annualShieldingFailures: number;
  simulatedHits: number;
  heat: number;
  medianCurrent?: number;
}

export interface ProjectRecord {
  schemaVersion: 1;
  site: Site;
  equipment: Equipment[];
  terminals: Terminal[];
  sectionLine?: SectionLine;
  updatedAt: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CatenaryPoint extends Vec3 {
  /** 距起点弧长，m */
  s: number;
}

export interface SurfaceSample {
  p: Vec3;
  normal: Vec3;
  area: number;
  equipmentId?: ID;
}

export interface CsvImportRow {
  kind?: string;
  name?: string;
  bay?: string;
  x: number;
  z: number;
  rotation?: number;
  length?: number;
  width?: number;
  height?: number;
}
