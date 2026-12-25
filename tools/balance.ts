// How raids end for a clumsy player: bun tools/balance.ts [seeds] [raid options as JSON] [first seed]
import { playClumsy } from './play';
import type { MapId } from '../src/sim/mapgen';
const n = +(process.argv[2] ?? 12), more = JSON.parse(process.argv[3] ?? '{}'), from = +(process.argv[4] ?? 1);
let home = 0, all = 0, t = 0, kills = 0, downs = 0, latched = 0, loot = 0; const by: Record<string, number> = {}, early: number[] = [];
for (const map of ['restloch', 'ebbe', 'siedlung'] as MapId[]) for (let s = from; s < from + n; s++) {
  const r = playClumsy(map, s, more), e = r.R.end; all++; t += r.R.time; kills += r.kills; downs += r.downs; latched += r.latched; loot += r.R.player.looted;
  if (e?.how === 'lift' || e?.how === 'hatch') home++; else { const k = e ? (e.by.startsWith('@') ? e.by : e.by ? 'raider' : e.how) : '?'; by[k] = (by[k] ?? 0) + 1; early.push(Math.round(r.R.time)); }
}
console.log(JSON.stringify(more), `home ${home}/${all} = ${Math.round((home / all) * 100)} %`, 'avg', Math.round(t / all) + 's', 'kills', (kills / all).toFixed(1), 'downs', (downs / all).toFixed(1), 'latched', (latched / all).toFixed(1) + 's', 'boxes', (loot / all).toFixed(1), JSON.stringify(by), 'died at', early.sort((a, b) => a - b).join(' '));
