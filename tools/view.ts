/** Test bench: renders single frames of a raid without the game around it. */
import { Raid } from '../src/sim/raid';
import { IDLE, simpleKit, type Cmd } from '../src/sim/raider';
import { mk } from '../src/sim/inv';
import { GameView } from '../src/view/game3d';
import { Stage } from '../src/view/stage';
const S = new Stage(document.getElementById('c') as HTMLCanvasElement); S.auto = false;
let R: Raid, V: GameView;
const api = {
  S, get R() { return R; }, get V() { return V; },
  load(map: any, cond: any, seed = 1, q = 1) {
    if (V) V.dispose(); S.setQuality(q); S.resize(innerWidth, innerHeight, true);
    const t = performance.now(); R = new Raid({ map, cond, seed, kit: simpleKit('kardan', 40, [mk('verband', 2)], 'schild1', 'sack2'), rep: 0, canary: 1 }); const t1 = performance.now();
    V = new GameView(S); for (const _ of V.load(R)) void _; V.intro = 0; return [t1 - t, performance.now() - t1].map(Math.round);
  },
  tp(x: number, z: number, yaw = 0) { const p = R.player, f = R.w.nearestFree(x, z, 1) ?? { x, z }; p.x = f.x; p.z = f.z; p.y = R.w.h(f.x, f.z); p.yaw = p.moveYaw = yaw; (V as any).lx = f.x; (V as any).lz = f.z; (V as any).ly = p.y; p.hp = 100; return [f.x, p.y, f.z]; },
  sim(sec: number, cmd: Partial<Cmd> = {}, god = true) { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { if (god) { R.player.hp = 100; R.player.downed = false; } R.step(1 / 30, { ...IDLE, ...cmd }); } R.events.splice(0, Math.max(0, R.events.length - 60)); },
  cam(x: number, y: number, z: number, d: number, pitch = 0.6) { V.debugFree = true; S.look.set(x, y, z); S.dist = d; S.pitch = pitch; },
  frames(n: number, cmd: Partial<Cmd> = {}, dt = 1 / 30) { for (let i = 0; i < n; i++) { R.player.hp = 100; R.step(dt, { ...IDLE, ...cmd }); const r = S.render; if (i < n - 1) (S as any).render = () => { (S as any).lights.length = 0; }; V.frame(dt); S.render = r; } return { calls: S.r.info.render.calls, tris: S.r.info.render.triangles }; },
};
(window as any).V = api;
