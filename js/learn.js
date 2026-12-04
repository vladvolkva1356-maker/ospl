'use strict';
/* Уроки грамматики и диалоги. */

const BATCH = 10; // упражнений за один подход
const TYPE_RU = { tiles: 'Собери предложение', gap: 'Впиши пропущенное слово', choose: 'Выбери форму', fix: 'Найди ошибку и исправь' };

function cheatSheet(les) {
  sheet(`<h2>${esc(les.title)}</h2><ul class="cheat">${les.cheat.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`);
}
function lessonView(main, { id }) {
  const les = DATA.lessons.find((l) => l.id === id);
  const st = (S.lessons[id] = S.lessons[id] || { pos: 0, ok: 0, seen: 0 });
  let n = 0, right = 0;
  const top = () => `<div class="study-top"><button class="icon" data-go="grammar">✕</button>
    <div class="progress"><i style="width:${(100 * n) / BATCH}%"></i></div><button class="icon cheatbtn" aria-label="Шпаргалка">📋</button></div>`;
  const frame = (inner) => { main.innerHTML = top() + `<div id="q">${inner}</div>`; $('.cheatbtn', main).onclick = () => { stopTimers(); cheatSheet(les); }; return $('#q', main); };

  const start = () => {
    const box = frame(`<h2>${esc(les.title)}</h2><ul class="cheat">${les.cheat.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <p class="hint">Пройдено заданий: ${Math.min(st.seen, les.items.length)} из ${les.items.length}</p><button class="btn go">Начать (${BATCH} заданий)</button>`);
    $('.go', box).onclick = () => { n = 0; right = 0; next(); };
  };
  function next() {
    if (n >= BATCH) {
      const box = frame(`<div class="done"><div class="big-emoji">${right >= 8 ? '🎉' : '💪'}</div><h2>${right} из ${BATCH}</h2>
        <button class="btn more">Ещё ${BATCH}</button><button class="btn ghost" data-go="grammar">К урокам</button></div>`);
      $('.more', box).onclick = () => { n = 0; right = 0; next(); };
      if (right >= 8) confetti();
      return;
    }
    const it = les.items[st.pos % les.items.length];
    const box = frame(`<div class="tag">${TYPE_RU[it.type]}</div><div class="prompt small">${esc(it.ru)}</div>`);
    const finish = (ok) => {
      n++; st.pos = (st.pos + 1) % les.items.length; st.seen++; if (ok) { st.ok++; right++; }
      if (st.seen >= les.items.length) st.done = 1;
      addXP(ok ? 10 : 2); checkAchievements(); save();
      const full = it.answer;
      feedback(box, ok, `<div class="mini-ans">${tappable(full)} ${sayBtn(full, 'mini')}</div>${ok ? '' : `<div class="rule">${esc(it.note || les.rule)}</div>`}`, next);
    };
    if (it.type === 'tiles') return tilesTask(box, { tiles: it.tiles, answers: [it.answer, ...(it.alts || [])] }, finish);
    if (it.type === 'choose') {
      box.insertAdjacentHTML('beforeend', `<div class="sentence">${esc(it.text)}</div><div class="opts">${shuffle(it.options).map((o) => `<button class="opt">${esc(o)}</button>`).join('')}</div>`);
      $$('.opt', box).forEach((b) => (b.onclick = () => {
        const ok = b.textContent === it.correct;
        $$('.opt', box).forEach((x) => { x.disabled = true; if (x.textContent === it.correct) x.classList.add('good'); });
        if (!ok) b.classList.add('bad');
        finish(ok);
      }));
      return;
    }
    if (it.type === 'gap') {
      box.insertAdjacentHTML('beforeend', `<div class="sentence">${esc(it.text)}</div>${inputHTML('Пропущенное слово')}${umlautsHTML()}<button class="btn check">Проверить</button>`);
      const input = $('input', box);
      const check = () => {
        if (input.disabled) return;
        if (!input.value.trim()) return toast('Впиши ответ');
        const ok = it.correct.split('/').some((a) => norm(a) === norm(input.value));
        input.disabled = true; input.classList.add(ok ? 'good' : 'bad'); $('.check', box).remove();
        finish(ok);
      };
      $('.check', box).onclick = check;
      input.onkeydown = (e) => e.key === 'Enter' && check();
      return;
    }
    // fix: нажми на неправильное слово, затем впиши правильное
    const wrong = tokens(it.text), good = tokens(it.answer);
    const bad = wrong.findIndex((t, i) => t !== good[i]);
    box.insertAdjacentHTML('beforeend', `<div class="fixline">${wrong.map((t, i) => `<button class="tile" data-i="${i}">${esc(t)}</button>`).join('')}</div>
      <p class="hint">Нажми на слово с ошибкой</p><div class="fixin" hidden>${inputHTML('Как правильно?')}${umlautsHTML()}<button class="btn check">Проверить</button></div>`);
    let sel = -1;
    $$('.fixline .tile', box).forEach((b) => (b.onclick = () => {
      sel = +b.dataset.i; $$('.fixline .tile', box).forEach((x) => x.classList.toggle('sel', x === b));
      $('.fixin', box).hidden = false; $('input', box).focus();
    }));
    const input = $('input', box);
    const check = () => {
      if (input.disabled) return;
      if (!input.value.trim()) return toast('Впиши правильное слово');
      const ok = sel === bad && norm(input.value) === norm(good[bad]);
      input.disabled = true; input.classList.add(ok ? 'good' : 'bad'); $('.check', box).remove();
      $$('.fixline .tile', box).forEach((x, i) => { x.disabled = true; x.classList.remove('sel'); if (i === bad) x.classList.add(ok ? 'good' : 'bad'); });
      finish(ok);
    };
    $('.check', box).onclick = check;
    input.onkeydown = (e) => e.key === 'Enter' && check();
  }
  start();
  return stopTimers;
}

/* ---------- диалоги ---------- */
const formality = (D) => (D.formal ? (isDe() ? '🎩 на «Sie»' : '🎩 вежливо') : isDe() ? '🤙 на «du»' : '🤙 по-дружески');
function dialogView(main, { id }) {
  const D = DATA.dialogs.find((d) => d.id === id);
  let i = 0, mistakes = 0;
  main.innerHTML = `<div class="study-top"><button class="icon" data-go="talks">✕</button><h2>${esc(D.title)}</h2>
    <button class="icon trbtn" aria-label="Перевод">${S.settings.showTr ? '🇷🇺' : '🙈'}</button></div>
    <p class="hint">${esc(D.intro)} <span class="badge">${formality(D)}</span></p>
    <div class="chat ${S.settings.showTr ? '' : 'hide-tr'}"></div><div id="turn"></div>`;
  const chat = $('.chat', main), turn = $('#turn', main);
  $('.trbtn', main).onclick = (e) => { S.settings.showTr = !S.settings.showTr; save(); chat.classList.toggle('hide-tr', !S.settings.showTr); e.currentTarget.textContent = S.settings.showTr ? '🇷🇺' : '🙈'; };
  const bubble = (who, de, ru) => {
    chat.insertAdjacentHTML('beforeend', `<div class="bubble ${who}"><div>${tappable(de)} ${sayBtn(de, 'mini')}</div><small class="trline">${esc(ru)}</small></div>`);
  };
  function next() {
    turn.innerHTML = '';
    while (i < D.turns.length && D.turns[i].who === 'p') { bubble('partner', D.turns[i].de, D.turns[i].ru); i++; }
    if (i >= D.turns.length) {
      const first = !S.dialogs[id];
      S.dialogs[id] = { done: TODAY, mistakes }; addXP(first ? 50 : 15); checkAchievements(); save(); confetti();
      turn.innerHTML = `<div class="done"><h2>Диалог пройден 🎉</h2><p>Ошибок: ${mistakes}</p><button class="btn again">Пройти ещё раз</button><button class="btn ghost" data-go="talks">К списку</button></div>`;
      $('.again', turn).onclick = () => go('dialog', { id });
      turn.scrollIntoView({ behavior: 'smooth', block: 'end' });
      return;
    }
    const t = D.turns[i];
    turn.innerHTML = `<div class="tag">Твоя реплика</div><div class="prompt small">${esc(t.ru)}</div>`;
    tilesTask(turn, { tiles: t.tiles, answers: [t.de, ...(t.alts || [])] }, (ok, used) => {
      let why = '';
      if (!ok) {
        mistakes++;
        const rude = used.filter((u) => (t.informal || []).some((x) => norm(x) === norm(u)));
        if (rude.length) why = `<div class="rule">⚠️ Слишком фамильярно для этой ситуации: «${esc(rude.join(', '))}». Здесь говорят на «Sie».</div>`;
        why += `<div class="rule">${esc(t.note || (isDe() ? 'Проверь порядок слов: спрягаемый глагол в обычном предложении стоит на втором месте.' : 'Проверь порядок слов: обычно подлежащее, потом глагол.'))}</div>`;
      }
      addXP(ok ? 15 : 3);
      feedback(turn, ok, `<div class="mini-ans">${esc(t.de)} ${sayBtn(t.de, 'mini')}</div>${why}`, () => { bubble('me', t.de, t.ru); i++; next(); });
    });
    turn.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }
  next();
  window.scrollTo(0, 0);
  return stopTimers;
}
