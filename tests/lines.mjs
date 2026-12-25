// Случайные прохождения: каждая реплика, у которой есть условие, должна хоть раз прозвучать.
import { ENGINE, STORY, nodes } from './load.mjs';
let seed = 20261225; const rnd = n => (seed = seed * 48271 % 2147483647) % n;
const all = new Set(), seen = new Set();
for (const n of Object.values(nodes)) for (const p of n.pages) for (const o of p.ops) if (o.k === 'line') { o.id = n.id + ': ' + o.text; all.add(o.id); }
const runs = +process.argv[2] || 60000;
const items = Object.keys(STORY.items);
for (let i = 0; i < runs && seen.size < all.size; i++) {
  let r = ENGINE.open(nodes, ENGINE.start(STORY.start));
  for (let step = 0; step < 900 && !r.view.end; step++) {
    r.view.lines.forEach(l => seen.add(l.id));
    const v = r.view.v, have = items.filter(k => v['i_' + k]);
    if (r.view.show && have.length && rnd(3) === 0) r = ENGINE.show(nodes, r, have[rnd(have.length)]);
    else if (r.view.choices.length) r = ENGINE.choose(nodes, r, r.view.choices[rnd(r.view.choices.length)]);
    else if (r.view.readings.length && rnd(4)) r = ENGINE.choose(nodes, r, r.view.readings[rnd(r.view.readings.length)]);
    else r = ENGINE.next(nodes, r);
  }
  r.view.lines.forEach(l => seen.add(l.id));
}
const lost = [...all].filter(x => !seen.has(x));
console.log(`реплик ${all.size}, прозвучало ${seen.size}`);
if (lost.length) { console.log(lost.join('\n')); process.exit(1); }
