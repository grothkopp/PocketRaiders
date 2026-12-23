import { describe, expect, it } from 'vitest';
import { buildMap, type MapId } from '../src/sim/mapgen';

describe.each(['restloch', 'ebbe', 'siedlung'] as MapId[])('Karte %s', (id) => {
  const t = performance.now(), m = buildMap(id), ms = performance.now() - t;
  it('hat Startpunkte, Beute und Ausgänge', () => {
    console.log(id, ms.toFixed(0) + 'ms', 'colliders', m.world.colliders.length, 'loot', m.loot.length, 'spawns', m.spawns.length, 'props', m.props.length, 'bushes', m.bushes.length, 'free', m.world.blocked.filter((b) => !b).length);
    expect(m.spawns.length).toBeGreaterThanOrEqual(10);
    expect(m.loot.length).toBeGreaterThan(50);
  });
  it('verbindet jeden Start mit jedem Ausgang und jeder Kiste', () => {
    const s = m.spawns[0], w = m.world, bad: string[] = [];
    const reach = (x: number, z: number, what: string) => {
      const p = w.path(s.x, s.z, x, z), e = p?.[p.length - 1];
      if (!e || Math.hypot(e.x - x, e.z - z) > 2.6) bad.push(`${what} ${x.toFixed(0)},${z.toFixed(0)}`);
    };
    for (const q of m.spawns) reach(q.x, q.z, 'start');
    for (const q of m.exits) reach(q.x, q.z, q.name);
    for (const q of m.loot) reach(q.x, q.z, 'loot ' + q.type);
    expect(bad).toEqual([]);
  });
});
