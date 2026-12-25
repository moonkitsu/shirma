// Движок: разбирает текст сюжета и ведёт по нему. Ничего не знает ни о сюжете, ни об экране.
(root => {
  const MIN = -2, MAX = 3;
  const PEOPLE = new Set(['ho', 'yun', 'su', 'czo', 'dou', 'lei']); // отношения героев держим в границах

  // Условие: слова через пробел — «и», через | — «или». Пример: «blind=1 !i_page lei>=3»
  const term = t => {
    const m = /^(!?)([a-z_]\w*)(?:(!=|>=|<=|=|<|>)(-?\d+))?$/.exec(t);
    if (!m) throw new Error('Непонятное условие: ' + t);
    return { not: !!m[1], key: m[2], op: m[3], num: +m[4] };
  };
  const parseCond = s => s.trim().split(/\s+/).map(part => part.split('|').map(term));
  const one = (t, v) => {
    const x = v[t.key] || 0;
    const r = !t.op ? x !== 0 : t.op === '=' ? x === t.num : t.op === '!=' ? x !== t.num
      : t.op === '>=' ? x >= t.num : t.op === '<=' ? x <= t.num : t.op === '<' ? x < t.num : x > t.num;
    return t.not ? !r : r;
  };
  const test = (cond, v) => !cond || cond.every(any => any.some(t => one(t, v)));

  const parseSet = s => s.trim().split(/\s+/).map(x => {
    const m = /^([a-z_]\w*)([=+-])(\d+)$/.exec(x);
    if (!m) throw new Error('Непонятное изменение: ' + x);
    return { key: m[1], op: m[2], num: +m[3] };
  });
  const apply = (sets, v) => {
    for (const { key, op, num } of sets || []) {
      let x = op === '=' ? num : (v[key] || 0) + (op === '+' ? num : -num);
      if (PEOPLE.has(key)) x = Math.max(MIN, Math.min(MAX, x));
      if (x) v[key] = x; else delete v[key];
    }
    return v;
  };

  function parse(text) {
    const nodes = {}; let node = null, page = null;
    const flush = () => { if (page && (page.ops.length || page.choices.length || page.readings.length)) node.pages.push(page); page = null; };
    text.split('\n').forEach((raw, i) => {
      let line = raw.trim();
      const where = `строка ${i + 1}: `;
      try {
        if (line.startsWith('== ')) {
          if (node) flush();
          const id = line.slice(3).trim();
          if (nodes[id]) throw new Error('повтор узла ' + id);
          node = nodes[id] = { id, pages: [] }; return;
        }
        if (!line) { if (node) flush(); return; }
        if (!node) throw new Error('текст вне узла');
        page ||= { ops: [], choices: [], readings: [] };
        let m;
        if (line.startsWith('* ')) {
          m = /^\* (\S*?)\s*\| (.+?) (->|=>)\s*(\S+)(?:\s+\{([^}]+)\})?(?:\s+\[([^\]]+)\])?$/.exec(line);
          if (!m) throw new Error('непонятный выбор: ' + line);
          page.choices.push({ tone: m[1], text: m[2], call: m[3] === '=>', to: m[4], cond: m[5] && parseCond(m[5]), sets: m[6] && parseSet(m[6]) });
          return;
        }
        if (line.startsWith('~ ')) {
          m = /^~ (.+?) ->\s*(\S+)(?:\s+\[([^\]]+)\])?$/.exec(line);
          if (!m) throw new Error('непонятное толкование: ' + line);
          page.readings.push({ text: m[1], to: m[2], sets: m[3] && parseSet(m[3]) });
          return;
        }
        let cond;
        if ((m = /^\{([^}]+)\}\s*(.*)$/.exec(line))) { cond = parseCond(m[1]); line = m[2]; }
        if ((m = /^@(\w+)\s*(.*)$/.exec(line))) {
          const [, k, rest] = m, op = { k, cond };
          if (k === 'if') {
            const q = /^(.+?) ->\s*(\S+)$/.exec(rest);
            op.cond = parseCond(q[1]); op.to = q[2]; op.k = 'go';
          } else if (k === 'go') op.to = rest;
          else if (k === 'fresh') op.k = 'fresh';
          else if (k === 'set') op.sets = parseSet(rest);
          else if (k === 'give') { op.k = 'got'; op.key = 'i_' + rest; }
          else if (k === 'note') { op.k = 'got'; op.key = 'n_' + rest; }
          else if (k === 'who') op.v = rest.split(' ');
          else if (k === 'chapter') { op.n = parseInt(rest, 10); op.v = rest.replace(/^\d+\s*/, ''); }
          else if (['place', 'hint', 'show', 'rest', 'back', 'end'].includes(k)) op.v = rest || true;
          else throw new Error('непонятная команда @' + k);
          page.ops.push(op); return;
        }
        m = /^([a-z]+): (.+)$/.exec(line);
        page.ops.push({ k: 'line', cond, who: m ? m[1] : '', text: m ? m[2] : line });
      } catch (e) { e.message = where + e.message; throw e; }
    });
    if (node) flush();
    return nodes;
  }

  // Положение в игре: узел n, страница p, переменные v (какими они были ДО страницы), сцена, адрес возврата.
  const start = id => ({ n: id, p: 0, v: {}, place: '', who: ['none'], ret: null });

  // Открывает страницу. Возвращает { state, view }: state годится для сохранения, view — для показа.
  function open(nodes, state, got = [], chapter = null) {
    for (let guard = 0; guard < 200; guard++) {
      const node = nodes[state.n];
      if (!node) throw new Error('нет узла ' + state.n);
      const page = node.pages[state.p];
      if (!page) {
        if (state.ret) { state = back(state); continue; }
        throw new Error(`узел ${state.n} обрывается`);
      }
      const v = { ...state.v };
      const view = { lines: [], got: [], after: [], choices: [], readings: page.readings, chapter, place: state.place, who: state.who, v };
      let jump = null;
      for (const op of page.ops) {
        if (op.k !== 'go' && !test(op.cond, v)) continue;
        if (op.k === 'line') view.lines.push(op);
        else if (op.k === 'go' || op.k === 'back') {
          if (view.lines.length) view.after.push(op);
          else if (test(op.cond, v)) { jump = op; break; }
        }
        else if (op.k === 'fresh') state = { ...state, ret: null };
        else if (op.k === 'set') apply(op.sets, v);
        else if (op.k === 'got') { if (!v[op.key]) { v[op.key] = 1; view.got.push(op.key); } }
        else if (op.k === 'chapter') { v.ch = op.n; view.chapter = { n: op.n, title: op.v }; }
        else view[op.k] = op.v;
      }
      const here = { ...state, place: view.place, who: view.who, v };
      if (jump) {
        state = jump.k === 'back' ? back(here) : { ...here, n: jump.to, p: 0 };
        got = got.concat(view.got); chapter = view.chapter; continue;
      }
      view.choices = page.choices.filter(c => test(c.cond, v));
      if (!view.lines.length && !view.choices.length && !view.end) {
        state = { ...here, p: state.p + 1 }; got = got.concat(view.got); chapter = view.chapter; continue;
      }
      if (page.choices.length && !view.choices.length) throw new Error(`узел ${state.n}: ни одного доступного выбора`);
      view.got = got.concat(view.got);
      return { state, view };
    }
    throw new Error('круг без текста около ' + state.n);
  }

  const back = s => {
    if (!s.ret) throw new Error('некуда вернуться из ' + s.n);
    return { n: s.ret.n, p: s.ret.p, place: s.ret.place, who: s.ret.who, v: s.v, ret: null };
  };
  const after = (state, view) => ({ ...state, v: view.v, place: view.place, who: view.who });

  function next(nodes, { state, view }) {
    const s = after(state, view);
    for (const op of view.after) {
      if (!test(op.cond, s.v)) continue;
      return open(nodes, op.k === 'back' ? back(s) : { ...s, n: op.to, p: 0 });
    }
    return open(nodes, { ...s, p: s.p + 1 });
  }
  function choose(nodes, { state, view }, choice) {
    const s = after(state, view);
    s.v = apply(choice.sets, { ...s.v });
    if (choice.to === 'back') return open(nodes, back(s));
    if (choice.call) s.ret = { n: s.n, p: s.p, place: s.place, who: s.who };
    return open(nodes, { ...s, n: choice.to, p: 0 });
  }
  function show(nodes, { state, view }, item) {
    const s = after(state, view), id = `show.${view.show}.${item}`;
    s.ret = { n: s.n, p: s.p, place: s.place, who: s.who };
    const r = open(nodes, { ...s, n: nodes[id] ? id : `show.${view.show}.any`, p: 0 });
    return r;
  }

  root.ENGINE = { parse, test, start, open, next, choose, show };
})(typeof window !== 'undefined' ? window : globalThis);
