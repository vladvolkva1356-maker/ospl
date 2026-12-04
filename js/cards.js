'use strict';
/* Карточки слов и тренажёры артиклей и форм. */

function modeFor(w, c) {
  if (c.known) return 'ru-de';
  if (c.b <= 1) return 'de-ru';
  if (c.b === 2) return 'ru-de';
  if (c.b >= 4 && c.n % 2 === 0) {
    if (w.art && w.art !== 'pl' && w.plural) return 'noun';
    if (w.forms) return 'verb';
  }
  return 'type';
}
function distractors(w, n = 4) {
  const seen = new Set([w.word, trText(w)]);
  const pools = [DATA.words.filter((x) => x.pos === w.pos && x.level === (w.level || 1)), DATA.words.filter((x) => x.pos === w.pos), DATA.words];
  const out = [];
  for (const p of pools) for (const x of shuffle(p)) {
    if (out.length >= n) return out;
    if (!seen.has(x.word) && !seen.has(trText(x))) { seen.add(x.word); seen.add(trText(x)); out.push(x); }
  }
  return out;
}
function ruleFor(w) {
  if (w.art && w.art !== 'pl') {
    const r = DATA.trainers.genderRules.find((g) => g.art === w.art && g.suffix && new RegExp(g.suffix + '$', 'i').test(w.word));
    if (r) return r.text;
  }
  if (w.gov) return 'Запомни управление: ' + w.gov;
  if (w.prefix) return `Приставка ${w.prefix}- отделяется: ${w.forms ? w.forms[0] : ''}`;
  return '';
}
function wordInfoHTML(w) {
  const reg = registerFor(w);
  return `<div class="winfo">
    <div class="word">${wordHTML(w)} ${sayBtn(wordPlain(w))}</div>
    ${translit(w.word) ? `<div class="forms">${esc(translit(w.word))}</div>` : ''}<div class="tr">${esc(trText(w))}</div>
    ${formsHTML(w) ? `<div class="forms">${formsHTML(w)}</div>` : ''}
    ${w.ex ? `<div class="ex"><div>${tappable(w.ex)} ${sayBtn(w.ex, 'mini')}</div><small>${esc(translit(w.ex))}</small><small>${esc(w.exru || '')}</small></div>` : ''}
    ${w.note ? `<div class="note">${esc(w.note)}</div>` : ''}
    ${reg ? registerHTML(reg) : ''}
  </div>`;
}
const answerBlock = (w) => { const r = ruleFor(w); return `${wordInfoHTML(w)}${r ? `<div class="rule">${esc(r)}</div>` : ''}`; };

/* ---------- учебная сессия ---------- */
function startSession(opt) {
  go('session', opt);
}
function sessionView(main, opt) {
  const sid = Date.now();
  const quick = opt.mode === 'quick';
  let queue = [], total = 0, answered = 0, right = 0, finished = false;
  const endAt = quick ? Date.now() + 5 * 60000 : 0;

  if (opt.mode === 'folder') {
    const ids = shuffle(Object.keys(S.words).filter((id) => S.words[id].folder === opt.folder && S.words[id].learn));
    queue = ids.map((id) => ({ id, kind: S.cards[id] ? 'quiz' : 'intro' }));
  } else {
    let due = dueList(sid);
    if (quick) {
      due = due.slice(0, 40);
      if (!due.length) due = shuffle(Object.keys(S.cards).filter(learnable)).sort((a, b) => S.cards[a].b - S.cards[b].b).slice(0, 15);
    }
    queue = due.map((id) => ({ id, kind: 'quiz' }));
    if (!quick) {
      const fresh = newCandidates().slice(0, opt.extra || isStudyDay() ? newLeft() : 0);   // в будни — только по кнопке
      for (let i = 0; i < fresh.length; i += 5) {          // пятёрками: сначала показ, потом вопросы
        const g = fresh.slice(i, i + 5);
        queue.push(...g.map((id) => ({ id, kind: 'intro' })), ...shuffle(g).map((id) => ({ id, kind: 'quiz' })));
      }
    }
  }
  total = queue.length;

  const timer = quick ? setInterval(() => {
    const left = Math.max(0, endAt - Date.now()), el = $('#clock');
    if (el) el.textContent = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
  }, 500) : null;

  function frame() {
    main.innerHTML = `<div class="study-top"><button class="icon" data-go="home">✕</button>
      <div class="progress"><i style="width:${total ? Math.round((100 * (total - queue.length)) / total) : 100}%"></i></div>
      <span id="clock">${quick ? '' : queue.length}</span></div><div id="q"></div>`;
    return $('#q', main);
  }
  function finish() {
    finished = true; clearInterval(timer);
    const left = dueList(sid).length;
    if (isDe() && !quick && opt.mode !== 'folder' && answered >= 10 && !newLeft() && !left) { day().done = 1; save(); checkWeekGoal(); }
    const box = frame();
    $('.progress i', main).style.width = '100%';
    box.innerHTML = `<div class="done"><div class="big-emoji">${answered ? '🎉' : '👌'}</div>
      <h2>${answered ? 'Сессия закончена' : 'Сейчас повторять нечего'}</h2>
      ${answered ? `<p>Правильно: ${right} из ${answered}</p>` : ''}
      <button class="btn" data-go="home">На главную</button></div>`;
    if (answered >= 10 && right / answered > 0.8) confetti();
  }
  function next() {
    if (finished) return;
    if (!queue.length || (quick && Date.now() >= endAt)) return finish();
    const item = queue.shift();
    const w = getWord(item.id);
    if (!w) return next();
    if (item.kind === 'intro') return intro(item, w);
    if (!S.cards[item.id]) return next();
    quiz(item, w);
  }
  function intro(item, w) {
    if (S.cards[item.id]) return next();
    const box = frame();
    box.innerHTML = `<div class="tag">Новое слово · ${POS_RU[w.pos] || ''}</div>${wordInfoHTML(w)}
      <button class="btn ok">Понятно, дальше</button><button class="btn ghost known">Уже знаю это слово</button>`;
    $('.ok', box).onclick = () => { introduce(item.id); next(); };
    $('.known', box).onclick = () => {
      markKnown(item.id);
      queue = queue.filter((q) => q.id !== item.id);
      if (opt.mode !== 'folder') {                          // «знакомое» слово не занимает дневную норму — берём другое
        const more = newCandidates().find((id) => !queue.some((q) => q.id === id));
        if (more) queue.unshift({ id: more, kind: 'intro' }, { id: more, kind: 'quiz' });
      }
      next();
    };
  }
  function result(item, w, ok, extra = '') {
    answered++; if (ok) right++;
    answerCard(item.id, ok, sid);
    if (!ok) { queue.splice(Math.min(4, queue.length), 0, { id: item.id, kind: 'quiz' }); total++; }
    feedback($('#q', main), ok, ok ? `<div class="mini-ans">${wordHTML(w)} — ${esc(trText(w))} ${sayBtn(wordPlain(w), 'mini')}</div>` : extra + answerBlock(w), next);
  }
  function quiz(item, w) {
    const c = S.cards[item.id], mode = modeFor(w, c), box = frame();
    if (mode === 'de-ru' || mode === 'ru-de') {
      const deRu = mode === 'de-ru';
      const opts = shuffle([w, ...distractors(w)]);
      box.innerHTML = `<div class="tag">${deRu ? 'Выбери перевод' : 'Выбери слово'}</div>
        <div class="prompt">${deRu ? `${wordHTML(w)} ${sayBtn(wordPlain(w))}<small>${esc(translit(w.word))}</small>` : esc(trText(w))}</div>
        <div class="opts">${opts.map((o, i) => `<button class="opt" data-i="${i}">${deRu ? esc(trText(o)) : wordHTML(o)}</button>`).join('')}</div>
        <button class="btn ghost idk">Не знаю</button>`;
      const choose = (i) => {
        const ok = i >= 0 && opts[i] === w;
        $$('.opt', box).forEach((b, j) => { b.disabled = true; if (opts[j] === w) b.classList.add('good'); else if (j === i) b.classList.add('bad'); });
        $('.idk', box).remove();
        result(item, w, ok);
      };
      $$('.opt', box).forEach((b) => (b.onclick = () => choose(+b.dataset.i)));
      $('.idk', box).onclick = () => choose(-1);
      return;
    }
    if (mode === 'noun') {
      const noPl = w.plural === '—';
      box.innerHTML = `<div class="tag">Артикль и множественное число</div>
        <div class="prompt">${esc(w.word)}<small>${esc(trText(w))}</small></div>
        <div class="arts">${['der', 'die', 'das'].map((a) => `<button class="artbtn art-${a}" data-a="${a}">${a}</button>`).join('')}</div>
        ${noPl ? '<p class="hint">У этого слова нет множественного числа — выбери только артикль.</p>' : inputHTML('Множественное число (без артикля)') + umlautsHTML()}
        <button class="btn check">Проверить</button><button class="btn ghost idk">Не знаю</button>`;
      let art = null;
      $$('.artbtn', box).forEach((b) => (b.onclick = () => { art = b.dataset.a; $$('.artbtn', box).forEach((x) => x.classList.toggle('sel', x === b)); }));
      const check = (idk) => {
        const val = noPl ? '' : $('input', box).value.trim().replace(/^die /i, '');
        if (!idk && (!art || (!noPl && !val))) return toast(!art ? 'Выбери артикль' : 'Напиши множественное число');
        const ok = !idk && art === w.art && (noPl || val.toLowerCase() === w.plural.toLowerCase());
        $$('button.check, .idk, .artbtn', box).forEach((x) => (x.disabled = true));
        if (!noPl) { $('input', box).disabled = true; $('input', box).classList.add(ok ? 'good' : 'bad'); }
        $('.check', box).remove(); $('.idk', box).remove();
        result(item, w, ok);
      };
      return bindCheck(box, check);
    }
    let ask, expected, ph;
    if (mode === 'verb') {
      const which = c.n % 4 === 0 ? 1 : 2;
      ask = which === 1 ? 'Напиши Präteritum (er/sie/es)' : 'Напиши Perfekt (hat/ist + причастие)';
      expected = [w.forms[which]]; ph = which === 1 ? 'Präteritum' : 'Perfekt';
    } else {
      ask = 'Напиши ' + L().say + (w.art ? ' (артикль по желанию)' : '');
      expected = [w.word, w.word.replace(/^sich /, '')]; ph = 'Слово';
    }
    box.innerHTML = `<div class="tag">${ask}</div>
      <div class="prompt">${mode === 'verb' ? `${esc(w.word)}<small>${esc(trText(w))}</small>` : esc(trText(w))}</div>
      ${inputHTML(ph)}${umlautsHTML()}<button class="btn check">Проверить</button><button class="btn ghost idk">Не знаю</button>`;
    bindCheck(box, (idk) => {
      const input = $('input', box);
      let val = norm(input.value);
      if (!idk && !val) return toast('Напиши ответ или нажми «Не знаю»');
      let wrongArt = false;
      const m = val.match(/^(der|die|das) (.+)/);
      if (mode === 'type' && w.art && m) { wrongArt = m[1] !== artText(w.art); val = m[2]; }
      const ok = !idk && !wrongArt && expected.some((x) => norm(x) === val);
      input.disabled = true; input.classList.add(ok ? 'good' : 'bad');
      $('.check', box).remove(); $('.idk', box).remove();
      const fold = (s) => s.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
      let extra = '';
      if (!ok && !idk) extra = wrongArt ? '<div class="rule">Слово верное, но артикль другой.</div>' : expected.some((x) => fold(norm(x)) === fold(val)) ? '<div class="rule">Почти! Проверь ä ö ü ß.</div>' : '';
      if (mode === 'verb') extra += `<div class="rule">Правильно: <b>${esc(expected[0])}</b></div>`;
      result(item, w, ok, extra);
    });
  }
  function bindCheck(box, check) {
    $('.check', box).onclick = () => check(false);
    $('.idk', box).onclick = () => check(true);
    const i = $('input', box);
    if (i) i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if ($('.check', box)) check(false); } };
  }
  next();
  return () => clearInterval(timer);
}

/* ---------- артикль-турбо ---------- */
function nounPool() {
  return PACKS.de.words.concat(Object.values(S.words)).filter((w) => w.art && w.art !== 'pl');
}
function rulesSheet() {
  sheet(`<h2>Подсказки: род по окончанию</h2>${DATA.trainers.genderRules.map((r) => `<p class="rule-line"><b class="art-${r.art}">${r.art}</b> ${esc(r.text)}</p>`).join('')}`);
}
function turboView(main) {
  let score = 0, miss = [], left = 60, tick = null, cur = null, bag = [];
  const stop = () => { clearInterval(tick); stopTimers(); };
  const intro = () => {
    main.innerHTML = `<div class="study-top"><button class="icon" data-go="train">✕</button><h2>Артикль-турбо</h2></div>
      <div class="done"><div class="big-emoji">⚡</div><p>60 секунд. Жми <b class="art-der">der</b>, <b class="art-die">die</b> или <b class="art-das">das</b>.</p>
      <p>Рекорд: <b>${S.best.turbo}</b></p><button class="btn start">Старт</button><button class="btn ghost rules">Правила рода</button></div>`;
    $('.rules', main).onclick = rulesSheet;
    $('.start', main).onclick = run;
  };
  function run() {
    score = 0; miss = []; left = 60;
    tick = setInterval(() => { left -= 0.5; const el = $('#clock'); if (el) el.textContent = Math.ceil(left); if (left <= 0) end(); }, 500);
    ask();
  }
  function ask() {
    if (!bag.length) bag = shuffle(nounPool());
    cur = bag.pop();
    main.innerHTML = `<div class="study-top"><button class="icon" data-go="train">✕</button><div class="score">Очки: ${score}</div><span id="clock">${Math.ceil(left)}</span></div>
      <div class="prompt turbo">${esc(cur.word)}<small>${esc(trText(cur))}</small></div>
      <div class="arts big">${['der', 'die', 'das'].map((a) => `<button class="artbtn solid art-${a}" data-a="${a}">${a}</button>`).join('')}</div><div id="tfb"></div>`;
    $$('.artbtn', main).forEach((b) => (b.onclick = () => {
      $$('.artbtn', main).forEach((x) => { x.disabled = true; x.classList.toggle('dim', x.dataset.a !== cur.art); });
      if (b.dataset.a === cur.art) { score++; addXP(1); setTimeout(() => left > 0 && b.isConnected && ask(), 250); }
      else {
        miss.push(cur); const r = ruleFor(cur);
        $('#tfb').innerHTML = `<div class="fb bad"><div class="fb-title">${wordHTML(cur)}</div>${r && cur.art ? `<div class="rule">${esc(r)}</div>` : ''}<button class="btn next">Дальше</button></div>`;
        const g = () => left > 0 && b.isConnected && ask();
        $('#tfb .next').onclick = () => { stopTimers(); g(); };
        advanceTimer = setTimeout(g, 5000);
      }
    }));
  }
  function end() {
    stop();
    const rec = score > S.best.turbo;
    if (rec) { S.best.turbo = score; save(); confetti(); }
    checkAchievements();
    main.innerHTML = `<div class="study-top"><button class="icon" data-go="train">✕</button><h2>Итог</h2></div>
      <div class="done"><div class="big-emoji">${rec ? '🏆' : '⚡'}</div><h2>${score} ${plural(score, 'очко', 'очка', 'очков')}</h2>
      ${miss.length ? `<div class="list">${miss.map((w) => `<div class="row">${wordHTML(w)}<small>${esc(trText(w))}</small></div>`).join('')}</div>` : ''}
      <button class="btn again">Ещё раз</button></div>`;
    $('.again', main).onclick = intro;
  }
  intro();
  return stop;
}

/* ---------- множественное число и n-Deklination ---------- */
function drillView(main, { kind }) {
  const isPl = kind === 'plural';
  const items = isPl
    ? shuffle(nounPool().filter((w) => w.plural && w.plural !== '—')).slice(0, 10)
    : shuffle(DATA.trainers.nDekl).slice(0, 10);
  let i = 0, right = 0;
  function next() {
    const top = `<div class="study-top"><button class="icon" data-go="train">✕</button><div class="progress"><i style="width:${(100 * i) / items.length}%"></i></div></div>`;
    if (i >= items.length) { main.innerHTML = `${top}<div class="done"><div class="big-emoji">🎉</div><h2>${right} из ${items.length}</h2><button class="btn" data-go="train">Готово</button></div>`; return; }
    const it = items[i++];
    if (isPl) {
      main.innerHTML = `${top}<div id="q"><div class="tag">Множественное число</div><div class="prompt">${wordHTML(it)}<small>${esc(trText(it))}</small></div>
        <div class="plrow"><span class="art-pl">die</span> ${inputHTML('…')}</div>${umlautsHTML()}<button class="btn check">Проверить</button></div>`;
      const input = $('input', main);
      const check = () => {
        if (input.disabled) return;
        const ok = norm(input.value.replace(/^die /i, '')) === norm(it.plural);
        input.disabled = true; input.classList.add(ok ? 'good' : 'bad'); $('.check', main).remove();
        if (ok) { right++; addXP(5); } else addXP(1);
        feedback($('#q'), ok, `<div class="mini-ans"><span class="art-pl">die ${esc(it.plural)}</span></div>${ok ? '' : `<small>${esc(it.ex || '')}</small>`}`, next);
      };
      $('.check', main).onclick = check;
      input.onkeydown = (e) => e.key === 'Enter' && check();
    } else {
      const opts = shuffle(it.options);
      main.innerHTML = `${top}<div id="q"><div class="tag">n-Deklination: выбери форму</div><div class="prompt small">${esc(it.sentence)}<small>${esc(it.ru)}</small></div>
        <div class="opts">${opts.map((o) => `<button class="opt">${esc(o)}</button>`).join('')}</div></div>`;
      $$('.opt', main).forEach((b) => (b.onclick = () => {
        const ok = b.textContent === it.answer;
        $$('.opt', main).forEach((x) => { x.disabled = true; if (x.textContent === it.answer) x.classList.add('good'); });
        if (!ok) b.classList.add('bad'); else right++;
        addXP(ok ? 5 : 1);
        const full = it.sentence.replace('___', it.answer);
        feedback($('#q'), ok, `<div class="mini-ans">${esc(full)} ${sayBtn(full, 'mini')}</div>${ok ? '' : `<div class="rule">${esc(DATA.trainers.nDeklRule)}</div>`}`, next);
      }));
    }
  }
  next();
  return stopTimers;
}
