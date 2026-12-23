import { play } from './play';
import type { Temper } from '../src/sim/brain';
const [map, from, n] = [process.argv[2] as any, +process.argv[3], +process.argv[4]];
const T: Temper[] = ['freund', 'jaeger', 'profi', 'scheu', 'opportunist'];
for (let i = 0; i < n; i++) {
  const s = from + i, t = T[s % 5], r = play(map, s, t, s % 3 === 2 ? 'nacht' : 'klar');
  console.log(map.slice(0, 4), t.slice(0, 5), r.R.end?.how, r.R.end?.by, Math.round(r.R.time) + 's', 'loot', r.R.player.looted, r.ms.toFixed(2) + '/' + r.worst.toFixed(0) + 'ms', JSON.stringify(r.by), 'shot', r.ev.shot, 'spotted', r.ev.spotted, 'say', r.ev.say, 'called', r.ev.called);
}
