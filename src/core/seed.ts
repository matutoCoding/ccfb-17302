import { uid } from './standards';
import type { Equipment, ProjectRecord, Site, Terminal, WireSpan } from './types';

export function createDemoSite(): Site {
  const now = Date.now();
  return {
    id: 'site-yd220',
    name: '雷州东 220kV 变电站（示例·含扩建区）',
    code: 'YD-220-DEMO',
    voltageLevel: 220,
    region: '广东·雷州半岛',
    longitude: 110.08,
    latitude: 20.91,
    width: 220,
    depth: 170,
    lightning: {
      rollingRadius: 45,
      protectionClass: 'II',
      groundFlashDensity: 4.6,
      terrainFactor: 1.15,
      currentExponentDenominator: 88
    },
    remark: '第三期扩建东侧 GIS 出线构架；种子数据故意在扩建区北侧保留保护死角。',
    createdAt: now,
    updatedAt: now
  };
}

function eq(
  kind: Equipment['kind'],
  name: string,
  x: number,
  z: number,
  params: Record<string, number>,
  extra: Partial<Equipment> = {}
): Equipment {
  return {
    id: uid('eq'),
    siteId: 'site-yd220',
    kind,
    name,
    x,
    z,
    rotation: 0,
    params,
    ...extra
  };
}

function needle(
  name: string,
  x: number,
  z: number,
  tipY: number,
  kind: 'independent' | 'gantry' = 'independent',
  baseY = 0,
  mountedEquipmentId?: string
): Terminal {
  return {
    id: uid('nd'),
    siteId: 'site-yd220',
    type: 'needle',
    needleKind: kind,
    name,
    x,
    z,
    baseY,
    tipY,
    mountedEquipmentId
  };
}

function wire(
  name: string,
  start: WireSpan['start'],
  end: WireSpan['end'],
  tension = 42000,
  temperature = 35
): Terminal {
  return {
    id: uid('wr'),
    siteId: 'site-yd220',
    type: 'wire',
    name,
    start,
    end,
    tension,
    referenceTemperature: 15,
    temperature,
    unitWeight: 11.8,
    areaMm2: 185,
    elasticModulusGpa: 65,
    thermalExpansion: 0.000019
  };
}

export function createDemoProject(): ProjectRecord {
  const site = createDemoSite();
  const equipment: Equipment[] = [
    eq('transformer', '#1 主变压器', -58, 38, {}, { bay: '主变区' }),
    eq('transformer', '#2 主变压器', -24, 38, {}, { bay: '主变区' }),
    eq('gis', '一期 220kV GIS', -48, -18, { bays: 5, baySpacing: 7.6, length: 40, width: 3.6, height: 3.8, bushingHeight: 3.1 }, { bay: 'GIS室' }),
    eq('gis', '三期扩建 GIS（死角邻近）', 58, -18, { bays: 3, baySpacing: 7.4, length: 25, width: 3.6, height: 3.8, bushingHeight: 3.2 }, { bay: '扩建区', imported: true }),

    eq('outlet', '东一线路出线间隔', -76, -61, { bayWidth: 15, depth: 30, gantryHeight: 22, apparatusHeight: 5.2 }, { bay: '东线1' }),
    eq('outlet', '东二线路出线间隔', -40, -61, { bayWidth: 15, depth: 30, gantryHeight: 23, apparatusHeight: 5.4 }, { bay: '东线2' }),
    eq('outlet', '东三线路出线间隔', -4, -61, { bayWidth: 15, depth: 30, gantryHeight: 23, apparatusHeight: 5.4 }, { bay: '东线3' }),
    eq('outlet', '扩建 GIS 出线构架（未保护）', 80, -57, { bayWidth: 16, depth: 32, gantryHeight: 24.5, apparatusHeight: 5.6 }, { bay: '扩建区' }),

    eq('gantry', '#1 主变门型构架', -58, 12, { span: 24, height: 17.5, columnRadius: 0.38, beamHeight: 1.3, beamWidth: 1.0 }),
    eq('gantry', '#2 主变门型构架', -24, 12, { span: 24, height: 17.5, columnRadius: 0.38, beamHeight: 1.3, beamWidth: 1.0 }),
    eq('busbridge', '#1 主变—GIS 母线桥', -58, 10, { length: 25, width: 3.0, supportHeight: 8.2, busHeight: 1.0 }, { rotation: Math.PI / 2 }),
    eq('busbridge', '#2 主变—GIS 母线桥', -24, 10, { length: 25, width: 3.0, supportHeight: 8.2, busHeight: 1.0 }, { rotation: Math.PI / 2 }),
    eq('busbridge', '扩建 GIS 母线桥', 58, 4, { length: 22, width: 3.0, supportHeight: 8.6, busHeight: 1.0 }, { rotation: Math.PI / 2 }),

    eq('gantry', '南侧母线构架 A', -55, 58, { span: 70, height: 19, columnRadius: 0.42, beamHeight: 1.5, beamWidth: 1.2 }),
    eq('gantry', '南侧母线构架 B', 30, 58, { span: 60, height: 19, columnRadius: 0.42, beamHeight: 1.5, beamWidth: 1.2 })
  ];

  const terminals: Terminal[] = [
    // 12 independent needles around the existing yard; east-north support is intentionally far.
    needle('独立避雷针 P01 西北', -98, -70, 25),
    needle('独立避雷针 P02 北一', -55, -79, 24.5),
    needle('独立避雷针 P03 北二', 8, -79, 25),
    needle('独立避雷针 P04 扩建西南', 34, -66, 23.5),
    needle('独立避雷针 P05 东北远端', 101, -34, 22),
    needle('独立避雷针 P06 东围墙', 101, 18, 24),
    needle('独立避雷针 P07 东南', 86, 66, 24.5),
    needle('独立避雷针 P08 南二', 35, 76, 25),
    needle('独立避雷针 P09 南一', -24, 78, 24.5),
    needle('独立避雷针 P10 西南', -82, 72, 25),
    needle('独立避雷针 P11 西二', -101, 24, 24),
    needle('独立避雷针 P12 西一', -101, -24, 23.5),
    needle('GIS 西端辅助针 P13', -72, -18, 26),
    needle('GIS 东端辅助针 P14', -24, -18, 26),
    needle('#1 主变西侧针 P15', -76, 40, 27),
    needle('主变区联合针 P16', -41, 40, 28),
    needle('#2 主变东侧针 P17', -7, 40, 27),
    needle('GIS 中区辅助针 P18', -55, -42, 24),

    // Four gantry needles on existing north outlet frames.
    needle('构架避雷针 G01', -82, -61, 28.5, 'gantry', 22),
    needle('构架避雷针 G02', -69, -61, 28.5, 'gantry', 22),
    needle('构架避雷针 G03', -47, -61, 29.5, 'gantry', 23),
    needle('构架避雷针 G04', -33, -61, 29.5, 'gantry', 23),
    needle('构架避雷针 G05', -11, -61, 29.5, 'gantry', 23),
    needle('构架避雷针 G06', 3, -61, 29.5, 'gantry', 23),
    needle('南母线架 G07', -90, 58, 26.5, 'gantry', 20.5),
    needle('南母线架 G08', -55, 58, 26.5, 'gantry', 20.5),
    needle('南母线架 G09', -20, 58, 26.5, 'gantry', 20.5),
    needle('南母线架 G10', 0, 58, 26.5, 'gantry', 20.5),
    needle('南母线架 G11', 30, 58, 26.5, 'gantry', 20.5),
    needle('南母线架 G12', 60, 58, 26.5, 'gantry', 20.5),

    // Six shield-wire spans; catenary is calculated from tension/temperature.
    wire('避雷线 W1 北线一', { x: -82, z: -61, y: 23.2 }, { x: -33, z: -61, y: 24.2 }, 23000, 35),
    wire('避雷线 W2 北线二', { x: -47, z: -61, y: 24.2 }, { x: 3, z: -61, y: 24.2 }, 21500, 35),
    wire('避雷线 W3 中区联络', { x: -70, z: 12, y: 21.6 }, { x: -12, z: 12, y: 21.6 }, 17500, 38),
    wire('避雷线 W4 南侧母线', { x: -90, z: 58, y: 22.8 }, { x: -20, z: 58, y: 22.8 }, 24000, 36),
    wire('避雷线 W5 南母线东段', { x: -20, z: 58, y: 22.8 }, { x: 60, z: 58, y: 22.8 }, 22500, 36),
    wire('避雷线 W6 扩建侧临时避雷线', { x: 42, z: -48, y: 21.5 }, { x: 94, z: -48, y: 21.5 }, 18500, 39),
    wire('避雷线 W7 #1母线桥', { x: -58, z: -4, y: 14.6 }, { x: -58, z: 25, y: 14.6 }, 15000, 35),
    wire('避雷线 W8 #2母线桥', { x: -24, z: -4, y: 14.6 }, { x: -24, z: 25, y: 14.6 }, 15000, 35),
    wire('避雷线 W9 GIS 架顶', { x: -72, z: -18, y: 26.4 }, { x: -24, z: -18, y: 26.4 }, 20000, 35),
    wire('避雷线 W10 主变架顶', { x: -76, z: 40, y: 28.4 }, { x: -7, z: 40, y: 28.4 }, 21000, 35)
  ];

  return {
    schemaVersion: 1,
    site,
    equipment,
    terminals,
    sectionLine: { x1: -105, z1: -58, x2: 105, z2: -58 },
    updatedAt: Date.now()
  };
}

export function createBlankProject(name = '新变电站'): ProjectRecord {
  const now = Date.now();
  const site: Site = {
    ...createDemoSite(),
    id: uid('site'),
    name,
    code: 'NEW-220',
    region: '',
    createdAt: now,
    updatedAt: now
  };
  return { schemaVersion: 1, site, equipment: [], terminals: [], sectionLine: { x1: -60, z1: 0, x2: 60, z2: 0 }, updatedAt: now };
}
