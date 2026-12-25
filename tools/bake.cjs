// Usage: npx vite --port 5173 & node tools/bake.cjs [items|machines|home|maps]
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const what = process.argv.slice(2), all = !what.length, out = __dirname + '/../src/assets/', tmp = '/tmp/bake/'; fs.mkdirSync(tmp, { recursive: true });
const webp = (p, name, q) => execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).save(sys.argv[2],quality=int(sys.argv[3]),method=6)', p, out + name + '.webp', String(q)]);
// written at the end: the dev server reloads the page when an asset changes
const todo = []; const save = (url, name, q) => { fs.writeFileSync(tmp + name + '.png', Buffer.from(url.split(',')[1], 'base64')); todo.push([tmp + name + '.png', name, q]); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage(); p.on('pageerror', (e) => console.log(e.stack)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 900)); });
  await p.goto('http://localhost:5173/tools/bake.html'); await p.waitForFunction('window.B');
  if (all || what.includes('items')) save(await p.evaluate('B.items()'), 'items', 88);
  if (all || what.includes('machines')) for (const t of await p.evaluate('B.types')) save(await p.evaluate(`B.machine('${t}',560,560)`), 'm_' + t, 84);
  if (all || what.includes('home')) save(await p.evaluate('B.home(1600,740)'), 'home', 74);
  if (all || what.includes('maps')) {
    const q = await b.newPage({ viewport: { width: 1600, height: 740 } }); await q.goto('http://localhost:5173/tools/view.html'); await q.waitForFunction('window.V');
    for (const [id, js] of [['restloch', "V.scene([-10,2.2,48],[-22,11,-6],58,[-8,26])"], ['ebbe', "V.scene([-44,2,62],[4,8,33],55,[2,6])"], ['siedlung', "V.scene([40,2,-40],[8,9,-76],58,[-20,-60])"]]) { await q.evaluate(`V.load('${id}','klar',1,2)`); await q.evaluate(js); const f = tmp + 'map_' + id + '.png'; await q.screenshot({ path: f }); todo.push([f, 'map_' + id, 72]); }
  }
  await b.close(); for (const t of todo) webp(...t);
})();
