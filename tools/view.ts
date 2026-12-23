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
  /** A picture from inside the world, the way a person standing there would see it. */
  scene(pos: number[], at: number[], fov = 50, giant?: number[]) { const T = R.w.h.bind(R.w); V.debugFree = true; if (giant) { R.machines = R.machines.filter((m) => m.type !== 'ober'); R.map.giant.splice(0, 99, { x: giant[0], z: giant[1] }, { x: giant[0] + 3, z: giant[1] }); R.player.x = giant[0] + 60; const m = R.addGiant(); m.aim.x = at[0]; m.aim.z = at[2]; } api.tp(pos[0], pos[2]); S.focus.set(pos[0], 0, pos[2]);
    S.look.set(at[0] * 0.6 + pos[0] * 0.4, T(at[0], at[2]), at[2] * 0.6 + pos[2] * 0.4); S.cine = { pos: S.look.clone().set(pos[0], T(pos[0], pos[2]) + pos[1], pos[2]), at: S.look.clone().set(at[0], T(pos[0], pos[2]) + at[1], at[2]), k: 1, fov }; const f = V.frame.bind(V); (V as any).camera = (d: number) => { S.placeCamera(d); };
    return import('../src/view/mat').then(({ U }) => { for (let i = 0; i < 20; i++) { R.player.hp = 100; R.step(1 / 30, IDLE); const r = S.render; if (i < 19) (S as any).render = () => { (S as any).lights.length = 0; }; else { U.uCine.value = 1; U.uVisOn.value = 0; } f(1 / 30); if (i < 19) { S.render = r; U.uVisOn.value = 0; } } U.uVisOn.value = 0; U.uCine.value = 1; S.render(0.01, R.w.h(at[0], at[2])); return [T(pos[0], pos[2])]; }); },
  frames(n: number, cmd: Partial<Cmd> = {}, dt = 1 / 30) { for (let i = 0; i < n; i++) { R.player.hp = 100; R.step(dt, { ...IDLE, ...cmd }); const r = S.render; if (i < n - 1) (S as any).render = () => { (S as any).lights.length = 0; }; V.frame(dt); S.render = r; } return { calls: S.r.info.render.calls, tris: S.r.info.render.triangles }; },
};
(window as any).V = api;
