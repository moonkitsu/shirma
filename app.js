// Экран: рисует страницу, которую отдаёт движок, и запоминает место после каждого нажатия.
(() => {
  const KEY = 'shirma.save', PAUSE = 450, LOG = 60;
  const $ = s => document.querySelector(s);
  const nodes = ENGINE.parse(STORY.text);
  const NAMES = { ho: 'Матушка Хо', yun: 'Госпожа Юнь', su: 'Су', czo: 'Министр Цзо', lei: 'Капитан Лэй', dou: 'Доу', whisper: 'Шёпот', sluga: 'Слуга', cook: 'Повариха', guest: 'Гость', ma: 'Сержант Ма', pisar: 'Писец' };
  const TONES = { 'прямо': ['Прямо', 't1'], 'поклон': ['С поклоном', 't2'], 'молча': ['Молча', 't3'] };
  const WATCH = ['', ['Стража первая', '一更'], ['Стража вторая', '二更'], ['Стража третья', '三更'], ['Стража четвёртая', '四更'], ['Стража пятая', '五更']];

  // Короткие слова не остаются в конце строки, тире не начинает новую
  const LINK = new Set('что как или без для при над под про где ещё уже'.split(' ')), NAME = new Set(['Хо', 'Су', 'Ма']);
  const tidy = s => {
    const w = s.trim().split(/\s+/), last = w.length - 1;
    return w.map((x, i) => {
      if (i === last) return x;
      const bare = x.replace(/^[«(…]+/, '');
      const hold = w[i + 1] === '—' || (/^[а-яё]{1,2}$/i.test(bare) && !NAME.has(bare)) || LINK.has(bare.toLowerCase()) || (i === last - 1 && w[last].length < 5);
      return x + (hold ? '\u00a0' : ' ');
    }).join('').replace(/([а-яё])-(?=[а-яё]{1,4}(?![а-яё]))/gi, '$1-\u2060');
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', guard(fn)); return b; };

  let cur = null, log = [], drawn = '', shownAt = 0, downAt = 0;

  // Второе касание двойного нажатия приходится на уже новую страницу: его пропускаем
  addEventListener('pointerdown', e => { downAt = e.timeStamp; }, true);
  const fresh = () => { shownAt = performance.now(); document.body.classList.add('wait'); setTimeout(() => document.body.classList.remove('wait'), PAUSE - 120); };
  const early = e => performance.now() - shownAt < PAUSE || (e.detail > 0 && downAt && downAt < shownAt);
  const guard = fn => e => { e.stopPropagation(); if (!early(e)) fn(e); };

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ state: cur.state, log })); } catch { /* приватный режим: играем без сохранения */ } };
  const load = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (!s?.state) return null;
      const at = state => ({ r: ENGINE.open(nodes, state), log: s.log || [] });
      // Если сюжет с тех пор поправили и этого места больше нет, стража начнётся сначала
      try { return at(s.state); } catch { return at({ ...ENGINE.start('c' + (s.state.v?.ch || 1)), v: s.state.v || {} }); }
    } catch { return null; }
  };

  // ————— страница —————
  function draw(view) {
    const key = view.place + '|' + view.who.join(' ');
    if (key === drawn) return;
    drawn = key;
    const stage = $('#stage'), old = [...stage.children];
    stage.insertAdjacentHTML('beforeend', ART.draw(view.place, view.who));
    setTimeout(() => old.forEach(x => x.remove()), 750);
  }

  function lineNode(l, readings) {
    const p = el('p', l.who ? 'say' : '');
    if (l.who) p.append(el('b', '', NAMES[l.who] + '. '));
    const m = /^(.*?)\[\[(.+?)\]\](.*)$/.exec(l.text);
    if (!m) { p.append(tidy(l.text)); return p; }
    if (m[1]) p.append(tidy(m[1]) + ' ');
    if (readings) p.append(btn('phrase', tidy(m[2]), () => ask(l, m[2])));
    else p.append(tidy(m[2]));
    if (m[3].trim()) p.append(tidy(m[3]));
    return p;
  }

  function render(first) {
    const { view } = cur, text = $('#text'), acts = $('#acts');
    if (first !== 'load') view.lines.forEach(l => log.push([l.who, l.text.replace(/\[\[|\]\]/g, '')]));
    log = log.slice(-LOG); save();
    draw(view); fresh();
    document.body.classList.toggle('wide', !!(view.rest || view.end));
    text.replaceChildren(...view.lines.map(l => lineNode(l, view.readings.length)));
    acts.replaceChildren();

    for (const k of view.got) {
      const item = k.startsWith('i_') && STORY.items[k.slice(2)], g = el('div', 'got');
      if (item) g.innerHTML = ART.icon(k.slice(2)); else g.classList.add('plain');
      const t = el('span'); t.append(el('i', '', item ? 'В свитке: ' : 'Записано в свиток'), item ? tidy(item[0].toLowerCase()) : ''); g.append(t); text.append(g);
    }
    if (view.hint) text.append(el('div', 'hint', tidy(view.hint)));

    if (view.end) {
      const n = el('div', 'endname'); n.append(el('small', '', 'Конец'), '«' + view.end + '»'); acts.append(n);
      acts.append(btn('act go', 'Начать другую ночь', () => begin()), btn('act quiet', 'К заставке', cover));
    } else if (view.rest) {
      acts.append(el('div', 'note', tidy('Хорошее место, чтобы закрыть телефон. Ночь подождёт.')), btn('act go', 'Следующая стража', forward));
    } else if (view.choices.length) {
      for (const c of view.choices) {
        const b = btn('act', '', () => pick(c)), t = TONES[c.tone];
        if (t) b.append(el('span', 'tone ' + t[1], t[0].replace(' ', ' ') + '. '));
        b.append(tidy(c.text)); acts.append(b);
      }
    } else acts.append(btn('act go', 'Дальше', forward));

    const bag = $('#bag'), can = view.show && Object.keys(STORY.items).some(k => view.v['i_' + k]);
    bag.textContent = can ? 'Показать улику' : 'Свиток'; bag.classList.toggle('lit', !!can);
    text.scrollTop = 0; fade();
    if (!first) text.focus({ preventScroll: true });
    if (view.chapter && first !== 'load') watch(view.chapter);
  }
  const fade = () => { const t = $('#text'); t.classList.toggle('more', t.scrollHeight - t.scrollTop - t.clientHeight > 6); };

  const go = r => { cur = r; render(); };
  // Если текст не поместился, «Дальше» сначала дочитывает его, а потом листает
  const unread = () => { const t = $('#text'); if (!t.classList.contains('more')) return false; t.scrollBy({ top: t.clientHeight - 40, behavior: 'smooth' }); fresh(); return true; };
  const forward = () => { if (!unread()) go(ENGINE.next(nodes, cur)); };
  const pick = c => { const t = TONES[c.tone]; log.push(['me', (t ? t[0] + '. ' : '') + c.text]); go(ENGINE.choose(nodes, cur, c)); };

  // Можно нажать не только кнопку: страница без выбора листается касанием картинки или текста
  const tap = guard(() => { const v = cur?.view; if (v && !v.choices.length && !v.rest && !v.end && !String(getSelection())) forward(); });
  $('#stage').addEventListener('click', tap); $('#text').addEventListener('click', tap);
  $('#text').addEventListener('scroll', fade, { passive: true }); addEventListener('resize', fade);

  // ————— листы —————
  const sheet = $('#sheet');
  sheet.addEventListener('click', e => { if (e.target === sheet && !early(e)) sheet.close(); });
  function openSheet(title, body, foot = []) {
    const h = el('h2', '', tidy(title)), f = el('div', 'foot'); h.id = 'sheet-title';
    f.append(...foot, btn('act quiet', 'Закрыть', () => sheet.close()));
    sheet.replaceChildren(h, ...body, f); fresh();
    if (!sheet.open) sheet.showModal();
  }
  function ask(l, phrase) {
    const box = el('div', 'foot');
    for (const c of cur.view.readings) box.append(btn('act', tidy(c.text), () => { sheet.close(); log.push(['me', c.text + '.']); go(ENGINE.choose(nodes, cur, c)); }));
    openSheet('Что за этим стоит?', [el('p', 'phrase-big', '«' + tidy(phrase.replace(/\.$/, '')) + '»'), box]);
  }
  function bag() {
    const { view } = cur, to = view.show, v = view.v, box = el('div', 'scroll');
    const have = Object.keys(v).filter(k => k.startsWith('i_')).map(k => k.slice(2)), notes = Object.keys(STORY.notes).filter(k => v['n_' + k]);
    for (const k of have) {
      const [name, about] = STORY.items[k];
      const row = to ? btn('thing', '', () => { sheet.close(); log.push(['me', 'Показать: ' + name.toLowerCase() + '.']); go(ENGINE.show(nodes, cur, k)); }) : el('div', 'thing');
      row.insertAdjacentHTML('afterbegin', ART.icon(k));
      const d = el('div'); d.append(el('b', '', tidy(name)), el('span', '', tidy(about))); row.append(d); box.append(row);
    }
    if (notes.length) { box.append(el('h3', '', 'Что рассказали')); notes.forEach(k => box.append(el('p', 'rec', tidy(STORY.notes[k])))); }
    if (!have.length && !notes.length) box.append(el('p', 'rec', tidy('Пока пусто. Ночь только началась.')));
    openSheet(to && have.length ? 'Что показать?' : 'Свиток', [box], to ? [] : [btn('act quiet', 'К заставке', () => { sheet.close(); cover(); })]);
  }
  function again() {
    const box = el('div', 'scroll log');
    for (const [who, t] of log) {
      const p = el('p', who === 'me' ? 'me' : who ? 'say' : '');
      if (who && who !== 'me') p.append(el('b', '', NAMES[who] + '. '));
      p.append(tidy(t)); box.append(p);
    }
    openSheet('Что было сказано', [box]); box.scrollTop = box.scrollHeight;
  }
  $('#bag').addEventListener('click', guard(bag)); $('#again').addEventListener('click', guard(again));

  // ————— карточка стражи и заставка —————
  const card = $('#card'), closeCard = () => { card.hidden = true; $('#panel').inert = false; fresh(); $('#text').focus({ preventScroll: true }); };
  const openCard = cls => { card.className = cls; card.hidden = false; $('#panel').inert = true; fresh(); };
  function watch({ n, title }) {
    const [name, mark] = WATCH[n], s = el('div', 'stamp', mark); s.lang = 'zh-Hant'; s.setAttribute('aria-hidden', 'true');
    card.replaceChildren(s, el('p', '', name), el('h2', '', tidy(title)), btn('act go', 'Войти', closeCard)); openCard('watch');
  }
  function begin() { log = []; cur = ENGINE.open(nodes, ENGINE.start(STORY.start)); card.hidden = true; $('#panel').inert = false; render(); }
  function cover() {
    const s = load(), pic = el('div', 'pic'), plate = el('div', 'plate');
    pic.innerHTML = ART.draw('cover').replace('xMidYMin', 'xMidYMid');
    plate.append(el('h1', '', 'Шёпот за ширмой'), el('p', '', tidy('Придворная интрига на одну ночь. Место сохраняется само, закрыть можно на любой реплике.')));
    if (s) plate.append(btn('act go', 'Продолжить', () => { cur = s.r; log = s.log; closeCard(); render('load'); }), btn('act quiet', 'Начать сначала', () => openSheet('Начать ночь заново?', [el('p', '', tidy('Место, где ты остановилась, пропадёт.'))], [btn('act go', 'Начать заново', () => { sheet.close(); begin(); })])));
    else plate.append(btn('act go', 'Начать ночь', begin));
    card.replaceChildren(pic, plate); openCard('cover');
  }

  $('#defs').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${ART.defs}</svg>`;
  cover();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
