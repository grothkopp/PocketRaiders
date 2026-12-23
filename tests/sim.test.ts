import { describe, expect, it } from 'vitest';
import { play } from '../tools/play';
import type { Temper } from '../src/sim/brain';
import type { MapId } from '../src/sim/mapgen';

describe('whole raids', () => {
  for (const map of ['restloch', 'ebbe', 'siedlung'] as MapId[]) it('run to the end on ' + map, () => {
    const T: Temper[] = ['freund', 'jaeger', 'profi', 'scheu'];
    T.forEach((t, i) => {
      const r = play(map, 11 + i, t, i === 3 ? 'nacht' : 'klar');
      expect(r.R.end).not.toBeNull();
    });
  });
});
