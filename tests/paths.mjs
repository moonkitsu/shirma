// Обходит все достижимые состояния игры. Состояния, которые отличаются только переменными,
// ни на что больше не влияющими (анализ живых переменных), считаются одним.
import { ENGINE, STORY, nodes } from './load.mjs';
const bad = []; const fail = m => { if (bad.length < 40) bad.push(m); };
const ids = Object.keys(nodes);
const items = Object.keys(STORY.items).map(k => 'i_' + k), notes = Object.keys(STORY.notes).map(k => 'n_' + k);

// 1. Ссылки, улики, записи
const speakers = new Set();
for (const n of Object.values(nodes)) for (const p of n.pages) {
  for (const o of p.ops) {
    if (o.to && !nodes[o.to]) fail(`${n.id}: нет узла ${o.to}`);
    if (o.k === 'got' && !items.includes(o.key) && !notes.includes(o.key)) fail(`${n.id}: нет записи ${o.key}`);
    if (o.k === 'line') speakers.add(o.who);
    if (p.choices.length && o.k === 'got' && p.ops.some(q => q.cond?.flat().some(t => t.key === o.key))) fail(`${n.id}: страница с выбором меняется при возврате`);
  }
  for (const c of [...p.choices, ...p.readings]) if (c.to !== 'back' && !nodes[c.to]) fail(`${n.id}: нет узла ${c.to}`);
  if (p.readings.length && !p.ops.some(o => o.k === 'line' && o.text.includes('[['))) fail(`${n.id}: толкования без золотой строчки`);
}

const mention = { i_core: /огрыз/i, i_flake: /чешуйк/i, i_page: /вырванн\S+ лист/i, i_glass: /журавл\S* из пруда|стеклянн\S+ журавл/i, n_fan: /Фан[ьяею]/, n_blind: /министр\S* не видит|слеп/i };
const okBefore = { i_page: /^(c2\.book|c4\.ho|c5\.ho|e\.)/, i_glass: /^e\./, n_fan: /^(c4\.ho|c4\.lei|c5\.|e\.|show\.|c4\.hub)/, i_core: /^c1\./, i_flake: /^c2$/ };

// 2. Живые переменные: что ещё может прочитать игра, начиная с этой страницы
const pos = (n, p = 0) => n + '#' + p;
const reads = {}, writes = {}, succ = {}, tests = {};
for (const n of Object.values(nodes)) n.pages.forEach((p, i) => {
  const at = pos(n.id, i), r = reads[at] = new Set(), w = writes[at] = new Set(), s = succ[at] = new Set();
  const cond = c => c?.flat().forEach(t => { r.add(t.key); (tests[t.key] ||= new Map()).set(t.op + t.num, t); });
  const sets = l => l?.forEach(x => { if (x.op !== '=') w.add(x.key); });
  if (n.pages[i + 1]) s.add(pos(n.id, i + 1));
  // Условие у реплики меняет только слова, а не ход. Оно важно, лишь если без него страница может остаться пустой.
  const steady = p.ops.some(o => o.k === 'line' && !o.cond);
  for (const o of p.ops) {
    if (o.k !== 'line' || !steady) cond(o.cond);
    if (o.k === 'line') for (const k in mention) if (mention[k].test(o.text) && !okBefore[k]?.test(n.id)) { r.add(k); o.cond?.flat().forEach(t => r.add(t.key)); }
    sets(o.sets); if (o.to) s.add(pos(o.to));
    if (o.k === 'show') { for (const k of items) if (nodes[`show.${o.v}.${k.slice(2)}`]) s.add(pos(`show.${o.v}.${k.slice(2)}`)); s.add(pos(`show.${o.v}.any`)); }
  }
  for (const c of [...p.choices, ...p.readings]) { cond(c.cond); sets(c.sets); if (c.to !== 'back') s.add(pos(c.to)); }
});
const spread = src => {
  const out = Object.fromEntries(Object.keys(src).map(i => [i, new Set(src[i])]));
  for (let ch = true; ch;) { ch = false; for (const i in out) for (const j of succ[i]) for (const k of out[j] || []) if (!out[i].has(k)) { out[i].add(k); ch = true; } }
  return out;
};
const live = spread(reads), grows = spread(writes);
const must = ['i_core', 'i_cord', 'i_flake', 'i_whistle', 'n_start', 'n_blind', 'n_pear', 'n_granny'];
for (const i in live) if (i in live) must.forEach(k => live[i].add(k));

// Если переменная больше не растёт, важны только ответы на условия, а не само число.
const shape = (k, x, at) => grows[at].has(k) || !tests[k] ? x : [...tests[k].values()].map(t => +ENGINE.test([[{ ...t, not: false }]], { [k]: x })).join('');
const key = r => {
  const { n, p, ret } = r.state, v = r.view.v, here = pos(n, p), there = ret && pos(ret.n, ret.p);
  const keys = new Set([...live[here], ...(there ? live[there] : [])]);
  const at = there || here;
  return p + '|' + (there || '') + '|' + [...keys].sort().map(k => k + shape(k, v[k] || 0, at)).join(',');
};

// Улики, которые нужны только для показа, в состояние не входят; показать на странице можно всё,
// что вообще можно найти к этой главе. Так проверяется не меньше, чем бывает в игре.
const chapterOf = i => +(/^(?:show\.|c)(\d)/.exec(i)?.[1] || 5);
const firstGot = {};
for (const n of Object.values(nodes)) for (const p of n.pages) for (const o of p.ops) if (o.k === 'got') firstGot[o.key] = Math.min(firstGot[o.key] || 9, chapterOf(n.id));

// 3. Обход
const seen = {}; let states = 0;
const add = r => { const s = seen[r.state.n] ||= new Set(), k = key(r); if (s.has(k)) return false; s.add(k); states++; return true; };
const visited = new Set(), pagesSeen = new Set(), ends = {}, tail = {};
const from = ENGINE.open(nodes, ENGINE.start(STORY.start));
const queue = [from]; add(from); let edges = 0, atWrite = 0;
const choiceUsed = new Set();
while (queue.length) {
  const r = queue.pop(), { state, view } = r, v = view.v;
  visited.add(state.n); pagesSeen.add(state.n + '#' + state.p);
  if (state.n === 'w.who') { atWrite++; for (const k of must) if (!v[k]) fail(`перед ответом нет ${k}`); }
  for (const l of view.lines) for (const k in mention) if (mention[k].test(l.text) && !v[k] && !(okBefore[k]?.test(state.n))) fail(`${state.n}: «${l.text.slice(0, 50)}» раньше, чем ${k}`);
  if (view.end) { ends[view.end] = (ends[view.end] || 0) + 1; continue; }
  const out = [];
  const go = f => { try { out.push(f()); } catch (e) { fail(`${state.n}#${state.p}: ${e.message}`); } };
  if (view.choices.length) {
    for (const c of view.choices) { choiceUsed.add(state.n + c.text); go(() => ENGINE.choose(nodes, r, c)); }
    if (view.show) for (const i of items) if (live[pos(state.n, state.p)].has(i) ? v[i] : firstGot[i] <= chapterOf(state.n)) go(() => ENGINE.show(nodes, r, i.slice(2)));
  } else {
    for (const c of view.readings) { choiceUsed.add(state.n + c.text); go(() => ENGINE.choose(nodes, r, c)); }
    go(() => ENGINE.next(nodes, r));
  }
  for (const x of out) { edges++; visited.add(x.state.n); if (add(x)) queue.push(x); }
}
// узлы-переходники (только @if/@go) сами не показываются
const silent = i => nodes[i].pages.every(p => !p.ops.some(o => o.k === 'line'));
for (const i of ids) if (!visited.has(i) && !silent(i)) fail('недостижим узел ' + i);
for (const n of Object.values(nodes)) for (const p of n.pages) for (const c of [...p.choices, ...p.readings]) if (!choiceUsed.has(n.id + c.text)) fail(`${n.id}: никогда не доступен выбор «${c.text}»`);
const declared = new Set(ids.flatMap(i => nodes[i].pages.flatMap(p => p.ops.filter(o => o.k === 'end').map(o => o.v))));
for (const e of declared) if (!ends[e]) fail('недостижима концовка ' + e);

console.log(`узлов ${ids.length}, показано страниц ${pagesSeen.size}, состояний ${states}, переходов ${edges}`);
console.log(`концовок ${Object.keys(ends).length} из ${declared.size}; состояний перед ответом ${atWrite}, в каждом полный набор обязательных улик`);
if (bad.length) { console.log('ОШИБКИ:\n' + bad.join('\n')); process.exit(1); }
console.log('Всё в порядке.');
