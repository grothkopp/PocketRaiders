/** Texts are [English, German]. English is the default. */
export type Tx = readonly [en: string, de: string];
export type Lang = 'en' | 'de';
let li: 0 | 1 = 0;
export const setLang = (l: Lang) => { li = l === 'de' ? 1 : 0; };
export const getLang = (): Lang => (li ? 'de' : 'en');
export const tr = (t: Tx): string => t[li];
/** Replaces {0}, {1} … in a translated text. */
export const trf = (t: Tx, ...a: (string | number)[]) => t[li].replace(/\{(\d)\}/g, (_, i) => String(a[+i]));
