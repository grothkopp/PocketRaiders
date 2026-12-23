type Kid = Node | string | number | null | undefined | false | Kid[];
type Props = Record<string, any>;
/** Tiny element builder: h('button.big', { onclick }, 'text'). */
export function h(sel: string, props?: Props | Kid, ...kids: Kid[]): HTMLElement {
  const [tag, ...cls] = sel.split('.'), e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' ');
  if (props !== undefined && (props === null || props === false || typeof props !== 'object' || Array.isArray(props) || props instanceof Node)) { kids.unshift(props as Kid); props = undefined; }
  if (props) for (const [k, v] of Object.entries(props as Props)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k === 'class') e.className += ' ' + v; else e.setAttribute(k, v === true ? '' : String(v)); }
  add(e, kids); return e;
}
function add(e: Node, k: Kid) { if (k === null || k === undefined || k === false) return; if (Array.isArray(k)) for (const q of k) add(e, q); else e.appendChild(k instanceof Node ? k : document.createTextNode(String(k))); }
export const clear = (e: Element) => { while (e.firstChild) e.firstChild.remove(); return e; };
export function svg(path: string, box = 24, w = 1.8) { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`; return t.content.firstChild as SVGElement; }
/** Line icons, all drawn for this game. */
export const IC = {
  roll: '<path d="M4 15a8 8 0 1 1 5 5"/><path d="M4 9v6h6"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
  crouch: '<circle cx="14" cy="7" r="2.4"/><path d="M5 20h5l1-5 5 1v4h3"/><path d="M8 14c0-3 2-4 6-3l3 3"/>', stand: '<circle cx="12" cy="4.6" r="2.4"/><path d="M12 8v7M8 11l4-2 4 2M9 21l3-6 3 6"/>',
  reload: '<path d="M8 4h7l1 13H7z"/><path d="M8 8h7M8 12h8"/><path d="M4 20h15"/>', hand: '<path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11m0-6a1.5 1.5 0 0 1 3 0v6m0-4.500a1.500 1.500 0 0 1 3 0V15c0 4-2 6-5 6s-4-1-6-4l-2.500-4c.6-1.500 2-1.300 3 0z"/>',
  bag: '<path d="M7 9a5 5 0 0 1 10 0v11H7z"/><path d="M9.500 13h5v4h-5zM10 5a2 2 0 0 1 4 0"/>', talk: '<path d="M4 5h16v11h-9l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/>', lamp: '<path d="M8 3h8l-1 6v11H9V9z"/><path d="M8.500 9h7M12 12v3"/>',
  map: '<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z"/><path d="M9 4v14M15 6v14"/>', pause: '<path d="M8 5v14M16 5v14"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', next: '<path d="M5 12h13M13 6l6 6-6 6"/>', lock: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
  lift: '<path d="M4 21h16M8 21V11h8v10M12 11V7M7 7l5-4 5 4M12 11v10"/>', bird: '<path d="M4 15c4 3 10 2 12-3l1-4 3-1-3-2c-3-1-5 1-5 4-3 0-6 2-8 6z"/><path d="M10 18v3M13 17v4"/>', skull: '<path d="M6 11a6 6 0 1 1 12 0v4l-2 1v3H8v-3l-2-1z"/><circle cx="9.700" cy="11.500" r="1.200" fill="currentColor"/><circle cx="14.300" cy="11.500" r="1.200" fill="currentColor"/>',
  coin: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="7.500" r="1.100"/><path d="M8.500 13h7M9.500 16h5"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200"/>', check: '<path d="M5 13l4 4L19 7"/>', drop: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>', eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.500"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', heal: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z"/>', bang: '<circle cx="12" cy="14" r="6"/><path d="M12 8V5h4M17 3l1.500 1.500"/>',
} as const;
