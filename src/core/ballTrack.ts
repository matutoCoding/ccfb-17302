import { sampleEquipmentSurfaces } from './equipmentModel';
import { buildProtectionNodes } from './rollingSphere';
import type { ProjectRecord, Vec3 } from './types';

export interface BallContact {
  step: number;
  point: Vec3;
  equipmentId: string;
}

export interface BallTrack {
  centers: Vec3[];
  contacts: BallContact[];
  durationMs: number;
}

/**
 * 2D-section rolling disk lifted to 3D. The centre stays R above ground and on
 * upper circles around every receiver point; equipment samples touched by the
 * sphere become pinned contact points.
 */
export function buildBallTrack(project: ProjectRecord, steps = 260): BallTrack {
  const { sectionLine, site, terminals, equipment } = project;
  const line = sectionLine ?? { x1: -site.width / 2, z1: 0, x2: site.width / 2, z2: 0 };
  const dx = line.x2 - line.x1;
  const dz = line.z2 - line.z1;
  const len = Math.max(1, Math.hypot(dx, dz));
  const ux = dx / len;
  const uz = dz / len;
  const R = site.lightning.rollingRadius;
  const receivers = buildProtectionNodes(terminals, 22);

  const centers: Vec3[] = [];
  const contacts: BallContact[] = [];
  const pinnedEquipment = new Set<string>();

  const sampledEquipment = equipment.map((eq) => ({
    id: eq.id,
    points: sampleEquipmentSurfaces(eq, 180).map((s) => s.p)
  }));

  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * len;
    const x = line.x1 + ux * s;
    const z = line.z1 + uz * s;
    let y = R;
    for (const n of receivers) {
      const along = (n.x - line.x1) * ux + (n.z - line.z1) * uz;
      if (along < -R || along > len + R) continue;
      const px = line.x1 + ux * along;
      const pz = line.z1 + uz * along;
      const perp2 = (n.x - px) ** 2 + (n.z - pz) ** 2;
      const alongFromPos = s - along;
      const h2 = R * R - alongFromPos * alongFromPos - perp2;
      if (h2 >= 0) y = Math.max(y, n.h + Math.sqrt(h2));
    }
    const center = { x, y, z };
    centers.push(center);

    for (const eq of sampledEquipment) {
      if (pinnedEquipment.has(eq.id) && contacts.filter((c) => c.equipmentId === eq.id).length >= 8) continue;
      for (const p of eq.points) {
        const d = Math.hypot(p.x - x, p.y - y, p.z - z);
        if (d <= R + 0.08 && d >= R - 2.2) {
          contacts.push({ step: i, point: p, equipmentId: eq.id });
          pinnedEquipment.add(eq.id);
          break;
        }
      }
    }
  }

  // Thin repeated contacts, keeping a visible trail rather than thousands.
  const dedup: BallContact[] = [];
  for (const c of contacts) {
    if (!dedup.some((d) => d.equipmentId === c.equipmentId && Math.hypot(d.point.x - c.point.x, d.point.y - c.point.y, d.point.z - c.point.z) < 1.2)) {
      dedup.push(c);
    }
  }
  return { centers, contacts: dedup.slice(0, 180), durationMs: 9000 };
}
