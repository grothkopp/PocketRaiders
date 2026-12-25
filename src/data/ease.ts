/** 0 = hard shift (the original, merciless tuning), 1 = normal, 2 = quiet shift for the first returns and after a bad streak. */
export type Ease = 0 | 1 | 2;
export interface EaseDef {
  /** damage taken by the player, and the most a single blow may take */ hurt: number; cap: number;
  /** damage dealt by the player */ hit: number;
  /** how well machines notice the player */ view: number;
  /** length of every warning before an attack, and how far shots at the player stray */ tell: number; stray: number;
  /** machines at the start, the big ones among them, free space around the player, at most this many later on, pause between newcomers */ machines: number; big: number; start: number; crowd: number; wave: number;
  /** other raiders at the start, at most, how hostile, how much later they shoot at the player, seconds without a fight */ raiders: number; people: number; hostile: number; late: number; grace: number;
  /** health per second after a calm moment, times to get up again, seconds until a pillbug lets go by itself, its damage */ regen: number; ups: number; hold: number; drill: number;
  /** half angle of the aim help, seconds between bell and lift, when the lifts stop (share of the raid) */ assist: number; call: number; closes: number[];
  /** a weapon close to the start, share of found ammunition that fits the own weapons */ gift: boolean; fit: number;
}
export const EASE: Record<Ease, EaseDef> = {
  0: { hurt: 1, cap: 999, hit: 1, view: 1, tell: 1, stray: 1, machines: 1, big: 1, start: 26, crowd: 17, wave: 1, raiders: 5, people: 7, hostile: 1, late: 0, grace: 60, regen: 0, ups: 0, hold: 1e9, drill: 11, assist: 1, call: 20, closes: [0.55, 0.75, 1, 1], gift: false, fit: 0 },
  1: { hurt: 0.72, cap: 38, hit: 1.25, view: 0.75, tell: 1.35, stray: 1.4, machines: 0.9, big: 0.7, start: 32, crowd: 12, wave: 1.6, raiders: 4, people: 5, hostile: 0.6, late: 0.3, grace: 90, regen: 5, ups: 1, hold: 4.5, drill: 7, assist: 1.5, call: 14, closes: [0.75, 0.9, 1, 1], gift: true, fit: 0.55 },
  2: { hurt: 0.48, cap: 28, hit: 1.4, view: 0.6, tell: 1.6, stray: 1.8, machines: 0.65, big: 0.25, start: 36, crowd: 9, wave: 2, raiders: 3, people: 4, hostile: 0.3, late: 0.5, grace: 120, regen: 8, ups: 2, hold: 3.5, drill: 6, assist: 1.7, call: 12, closes: [0.85, 1, 1, 1], gift: true, fit: 0.7 },
};
