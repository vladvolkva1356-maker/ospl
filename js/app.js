'use strict';
/* Экраны, навигация, настройки, бэкап, установка и обновление. */

const VIEWS = { home: homeView, train: trainView, dict: dictView, folder: folderView, progress: progressView, settings: settingsView, session: sessionView, lesson: lessonView, dialog: dialogView, turbo: turboView, drill: drillView, grammar: (m) => topicView(m, 'lessons'), talks: (m) => topicView(m, 'dialogs') };
const STUDY = ['session', 'lesson', 'dialog', 'turbo', 'drill'];
let current = { name: 'home', params: {} }, cleanup = null;

function go(name, params = {}) {
  stopTimers();
  if (cleanup) cleanup();
  cleanup = null;
  if (canSpeak) speechSynthesis.cancel();
  current = { name, params };
  studying = STUDY.includes(name);
  document.body.classList.toggle('studying', studying);
  document.body.classList.toggle('addbar-on', studying && name !== 'turbo');
  resetAddBar();
  const main = $('#main');
  main.innerHTML = ''; $('#sheets').innerHTML = '';
  cleanup = VIEWS[name](main, params) || null;
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.go === ({ folder: 'dict', grammar: 'train', talks: 'train' }[name] || name)));
  window.scrollTo(0, 0);
}
addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}
function refreshHeader() {
  if (!S) return;
  const l = playerLevel(), a = levelXp(l), b = levelXp(l + 1);
  $('#lvl').innerHTML = `<b>Ур. ${l}</b><span class="xpbar"><i style="width:${(100 * (S.xp - a)) / (b - a)}%"></i></span><small>${S.xp} XP</small>`;
  $('#mute').textContent = S.settings.mute ? '🔇' : '🔊';
}

/* ---------- переключатель языка ---------- */
function refreshLangs() { $$('#langs button').forEach((b) => b.classList.toggle('on', b.dataset.lang === S.lang)); }
function setLang(lang) {
  if (lang === S.lang) return;
  S.lang = lang; useLang(); save(); refreshLangs();
  go(current.name === 'folder' ? 'dict' : current.name, current.params);
}
addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (b) setLang(b.dataset.lang); });

/* ---------- главная ---------- */
const needsBackup = () => Object.keys(S.cards).length + Object.keys(S.words).length > 0 && TODAY - (S.lastBackup || S.created) >= 7;
function homeView(main) {
  const due = dueList().length, study = isStudyDay(), fresh = Math.min(newLeft(), newCandidates().length);
  const sessions = weekSessions(), goal = S.settings.goalDays, mins = Math.floor(day().sec / 60), streak = weekStreak();
  const full = `<button class="btn ${study ? '' : 'ghost'}" id="full">${study ? 'Начать занятие' : 'Полное занятие с новыми словами'}</button>`;
  const quick = `<button class="btn ${study ? 'ghost' : ''}" id="quick">⏱ 5 минут повторения</button>`;
  main.innerHTML = `
    ${needsBackup() ? '<div class="banner">💾 Пора сохранить копию прогресса <button class="btn small" id="bk">Сделать бэкап</button></div>' : ''}
    <section class="card hero"><div class="tag">${L().flag} ${study ? 'Сегодня основное занятие' : 'Будний день — по желанию'}</div>
      <div class="stats"><div><b>${due}</b><small>повторить</small></div><div><b>${study ? fresh : 0}</b><small>новых</small></div><div><b>${mins}</b><small>мин сегодня</small></div></div>
      ${study ? full + quick : quick + full}</section>
    <section class="card"><h3>🎯 Недельная цель</h3>
      <div class="dots">${Array.from({ length: Math.max(goal, sessions) }, (_, i) => `<i class="${i < sessions ? 'on' : ''}">${i < sessions ? '✓' : ''}</i>`).join('')}</div>
      <p class="hint">${sessions} из ${goal} занятий. Занятие засчитывается за ${S.settings.goalMin} минут или за все новые немецкие слова и повторения дня. Минуты обоих языков складываются.</p>
      ${streak ? `<p>🔥 ${streak} ${plural(streak, 'неделя', 'недели', 'недель')} с выполненной целью</p>` : ''}</section>
    <section class="card"><h3>Ещё на сегодня</h3><div class="grid">
      ${isDe() ? '<button class="tilebtn" data-go="turbo">⚡<span>Артикль-турбо</span></button>' : '<button class="tilebtn" data-go="dict">📖<span>Мой словарь</span></button>'}
      <button class="tilebtn" data-go="train">☕<span>Диалоги и уроки</span></button></div></section>`;
  $('#full', main).onclick = () => startSession({ mode: 'full', extra: !study });
  $('#quick', main).onclick = () => startSession({ mode: 'quick' });
  const bk = $('#bk', main); if (bk) bk.onclick = exportBackup;
}

/* ---------- тренажёры ---------- */
function trainView(main) {
  const tile = (attr, icon, name) => `<button class="tilebtn" ${attr}>${icon}<span>${name}</span></button>`;
  main.innerHTML = `<h1>Тренажёры · ${L().name}</h1>
    <div class="grid">${isDe() ? tile('data-go="turbo"', '⚡', 'Артикль-турбо') + tile('id="pl"', '👥', 'Множественное число') + tile('id="nd"', '🧔', 'n-Deklination') + tile('id="rules"', '💡', 'Правила рода') : ''}
      ${tile('data-go="grammar"', '📘', 'Грамматика')}${tile('data-go="talks"', '💬', 'Диалоги')}</div>
    <h2>Вежливо или по-дружески</h2>${DATA.registers.map(registerHTML).join('')}`;
  if (!isDe()) return;
  $('#pl', main).onclick = () => go('drill', { kind: 'plural' });
  $('#nd', main).onclick = () => go('drill', { kind: 'ndekl' });
  $('#rules', main).onclick = rulesSheet;
}

/* уроки или диалоги: вкладки уровней и список */
const lessonRow = (l) => { const st = S.lessons[l.id], p = st ? Math.min(st.seen, l.items.length) : 0; return `<button class="row" data-l="${l.id}"><div class="grow"><b>${st && st.done ? '✅ ' : ''}${esc(l.title)}</b><small>${p}/${l.items.length}</small></div>›</button>`; };
const dialogRow = (d) => `<button class="row" data-d="${d.id}"><div class="grow"><b>${S.dialogs[d.id] ? '✅ ' : ''}${esc(d.title)}</b><small>${formality(d)}</small></div>›</button>`;
function topicView(main, kind) {
  const talks = kind === 'dialogs', all = DATA[kind];
  const levels = [...new Set(all.map((x) => x.level))].sort();
  const key = 'trainLv_' + S.lang, lv = levels.includes(S.settings[key]) ? S.settings[key] : levels[0];
  const items = all.filter((x) => x.level === lv);
  const cats = talks ? [...new Set(items.map((d) => d.cat))] : [];
  main.innerHTML = `<div class="study-top"><button class="icon" data-go="train" aria-label="Назад">‹</button><h2>${talks ? 'Диалоги' : 'Грамматика'} · ${L().name}</h2></div>
    <div class="seg">${levels.map((x) => `<button class="${x === lv ? 'on' : ''}" data-lv="${x}">${LEVEL_RU[x]}</button>`).join('')}</div>
    ${talks ? cats.map((c) => `${cats.length > 1 ? `<h3>${esc(c)}</h3>` : ''}<div class="list">${items.filter((d) => d.cat === c).map(dialogRow).join('')}</div>`).join('')
    : `<div class="list">${items.map(lessonRow).join('')}</div>`}`;
  $$('[data-lv]', main).forEach((b) => (b.onclick = () => { S.settings[key] = +b.dataset.lv; save(); const y = scrollY; topicView(main, kind); scrollTo(0, y); }));
  $$('[data-l]', main).forEach((b) => (b.onclick = () => go('lesson', { id: b.dataset.l })));
  $$('[data-d]', main).forEach((b) => (b.onclick = () => go('dialog', { id: b.dataset.d })));
}

/* ---------- прогресс ---------- */
function ring(done, work, total, label) {
  const p = (x) => (total ? (100 * x) / total : 0);
  return `<div class="ring"><svg viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15.9"/><circle class="work" cx="18" cy="18" r="15.9" stroke-dasharray="${p(done + work)} 100"/><circle class="done" cx="18" cy="18" r="15.9" stroke-dasharray="${p(done)} 100"/></svg><b>${done}</b><small>${esc(label)}<br>выучено из ${total}<br>в работе ${work}</small></div>`;
}
function progressView(main) {
  const rings = [...new Set(DATA.words.map((w) => w.level))].sort().map((lv) => {
    const cs = DATA.words.filter((w) => w.level === lv).map((w) => S.cards[w.id]).filter(Boolean);
    const done = cs.filter((c) => c.b >= LEARNED_BOX).length;
    return ring(done, cs.length - done, DATA.words.filter((w) => w.level === lv).length, LEVEL_RU[lv]);
  });
  const own = Object.keys(S.words).filter((id) => cardLang(id) === S.lang);
  if (own.length) { const cs = own.map((id) => S.cards[id]).filter(Boolean), done = cs.filter((c) => c.b >= LEARNED_BOX).length; rings.push(ring(done, cs.length - done, own.length, 'Мои слова')); }
  const ws = weekStart(weekNum(TODAY));
  const week = Array.from({ length: 7 }, (_, i) => Math.round((S.days[ws + i]?.sec || 0) / 60));
  const max = Math.max(45, ...week), total = week.reduce((a, b) => a + b, 0);
  const calStart = ws - 7 * 11;
  main.innerHTML = `<h1>Прогресс · ${L().name}</h1><div class="rings">${rings.join('')}</div>
    <section class="card"><h3>Эта неделя: ${Math.floor(total / 60)} ч ${total % 60} мин</h3>
      <div class="bars">${week.map((m, i) => `<div><span>${m || ''}</span><i style="height:${(70 * m) / max}px"></i><small>${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][i]}</small></div>`).join('')}</div></section>
    <section class="card"><h3>Календарь, 12 недель</h3><div class="cal">${Array.from({ length: 84 }, (_, i) => { const d = calStart + i, x = S.days[d]; const lv = !x || (!x.sec && !x.x) ? 0 : isSession(d) ? 3 : x.sec > 300 ? 2 : 1; return `<i class="l${lv} ${d === TODAY ? 'today' : ''}" title="${dayDate(d).toISOString().slice(0, 10)}"></i>`; }).join('')}</div></section>
    <section class="card"><h3>Достижения</h3><div class="achs">${ACHIEVEMENTS.map(([id, ic, name]) => `<div class="${S.ach[id] ? 'on' : ''}"><span>${ic}</span><small>${name}</small></div>`).join('')}</div></section>`;
}

/* ---------- настройки ---------- */
function settingsView(main) {
  const st = S.settings;
  loadVoices();
  const step = (key, label, min, max, by) => `<div class="setrow"><span>${label}</span><div class="stepper"><button data-s="${key}" data-v="${-by}" data-min="${min}" data-max="${max}">−</button><b>${st[key]}</b><button data-s="${key}" data-v="${by}" data-min="${min}" data-max="${max}">+</button></div></div>`;
  main.innerHTML = `<h1>Настройки</h1>
    <section class="card"><h3>Озвучка · ${L().name}</h3>
      <div class="setrow"><span>Озвучка включена</span>${toggle(!st.mute, 'id="snd"')}</div>
      <label>Скорость речи: <b id="rv">${st.rate.toFixed(2)}</b> <small>(1.00 — обычная, меньше — медленнее)</small></label>
      <input type="range" id="rate" min="0.4" max="1.1" step="0.05" value="${st.rate}">
      <label>Голос</label><select id="voice"><option value="">Автоматически (${L().tts})</option>${langVoices().map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === st[L().voiceKey] ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select>
      <button class="btn ghost say-test" data-say="${L().sample}">🔊 Прослушать пример</button></section>
    <section class="card"><h3>🇬🇧 Английский</h3>
      <div class="setrow"><span>Транскрипция русскими буквами</span>${toggle(st.translit, 'data-flag="translit"')}</div></section>
    <section class="card"><h3>Оформление</h3><div class="btnrow"><button class="btn ${S.theme === 'graphite' ? '' : 'ghost'}" data-th="graphite">Графит</button><button class="btn ${S.theme === 'lavender' ? '' : 'ghost'}" data-th="lavender">Лаванда</button></div></section>
    <section class="card"><h3>Занятия</h3>
      ${step('newPerDay', 'Новых немецких слов в день занятий', 0, 60, 5)}
      ${step('newPerDayEn', 'Новых английских слов в день занятий', 0, 40, 2)}
      ${Object.values(LANGS).map((l) => `<label>${l.flag} Новые слова</label><div class="btnrow">${[[false, 'По порядку уровней'], [true, 'Сразу Средний']].map(([v, name]) => `<button class="btn ${!!st[l.midKey] === v ? '' : 'ghost'}" data-mid="${l.midKey}" data-v="${v ? 1 : ''}">${name}</button>`).join('')}</div>`).join('')}
      ${step('goalDays', 'Занятий в неделю', 1, 7, 1)}
      ${step('goalMin', 'Минут для зачёта занятия', 5, 60, 5)}
      <label>Дни основных занятий</label><div class="week">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button data-wd="${d}" class="${st.studyDays.includes(d) ? 'on' : ''}">${['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][d]}</button>`).join('')}</div></section>
    <section class="card"><h3>Резервная копия</h3><p class="hint">${S.lastBackup ? 'Последняя копия: ' + dayDate(S.lastBackup).toLocaleDateString('ru-RU', { timeZone: 'UTC' }) : 'Копий ещё не было.'}</p>
      <button class="btn" id="exp">Сохранить в файл</button><button class="btn ghost" id="imp">Восстановить из файла</button><input type="file" id="file" accept=".json,.txt,application/json,text/plain" hidden>
      <p class="hint" id="persist"></p></section>
    <section class="card"><button class="btn ghost" id="inst">Как установить на iPhone</button><button class="btn ghost danger-text" id="reset">Стереть весь прогресс</button></section>`;
  const re = () => { const y = scrollY; settingsView(main); scrollTo(0, y); };
  $('#snd', main).onclick = () => { st.mute = !st.mute; save(); refreshHeader(); re(); };
  $('#rate', main).oninput = (e) => { st.rate = +e.target.value; $('#rv').textContent = st.rate.toFixed(2); save(); };
  $('#voice', main).onchange = (e) => { st[L().voiceKey] = e.target.value; save(); };
  $$('[data-flag]', main).forEach((b) => (b.onclick = () => { st[b.dataset.flag] = !st[b.dataset.flag]; save(); re(); }));
  $$('[data-mid]', main).forEach((b) => (b.onclick = () => { st[b.dataset.mid] = !!b.dataset.v; save(); re(); }));
  $$('[data-th]', main).forEach((b) => (b.onclick = () => { S.theme = b.dataset.th; save(); applyTheme(); re(); }));
  $$('[data-s]', main).forEach((b) => (b.onclick = () => { const k = b.dataset.s; st[k] = Math.min(+b.dataset.max, Math.max(+b.dataset.min, st[k] + +b.dataset.v)); save(); re(); }));
  $$('[data-wd]', main).forEach((b) => (b.onclick = () => { const d = +b.dataset.wd; st.studyDays = st.studyDays.includes(d) ? st.studyDays.filter((x) => x !== d) : [...st.studyDays, d]; save(); re(); }));
  $('#exp', main).onclick = exportBackup;
  $('#imp', main).onclick = () => $('#file', main).click();
  $('#file', main).onchange = (e) => { const f = e.target.files[0]; if (f) f.text().then(importBackup); e.target.value = ''; };
  $('#inst', main).onclick = installSheet;
  $('#reset', main).onclick = () => confirmSheet('Стереть все слова, прогресс и мой словарь? Вернуть можно только из файла копии.', 'Стереть всё', async () => { const theme = S.theme; S = defaultState(); S.theme = theme; useLang(); refreshLangs(); await flush(); refreshHeader(); go('home'); });
  navigator.storage?.persisted?.().then((p) => { const el = $('#persist', main); if (el) el.textContent = p ? '✓ Хранилище защищено от автоочистки.' : 'Браузер пока не гарантирует хранение — делай копии.'; });
}

/* ---------- бэкап ---------- */
function backupDone() { S.lastBackup = TODAY; save(); checkAchievements(); toast('Копия сохранена'); if (current.name === 'home' || current.name === 'settings') go(current.name); }
function exportBackup() {
  const json = JSON.stringify({ app: 'deutsch-pwa', v: 1, date: new Date().toISOString(), state: S });
  const name = `deutsch-backup-${dayDate(TODAY).toISOString().slice(0, 10)}`;
  const files = [new File([json], name + '.json', { type: 'application/json' }), new File([json], name + '.txt', { type: 'text/plain' })];
  const file = navigator.canShare && files.find((f) => navigator.canShare({ files: [f] }));
  const download = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(files[0]); a.download = files[0].name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); backupDone();
  };
  if (!file) return download();
  navigator.share({ files: [file] }).then(backupDone).catch((e) => { if (e.name !== 'AbortError') download(); });
}
function importBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { return toast('Это не файл копии'); }
  if (!d || d.app !== 'deutsch-pwa' || !d.state || typeof d.state.cards !== 'object') return toast('Это не файл копии этого приложения');
  const n = liveCardIds(d.state.cards).length;
  confirmSheet(`Заменить текущий прогресс копией от ${String(d.date).slice(0, 10)} (${n} ${plural(n, 'слово', 'слова', 'слов')} в работе)?`, 'Восстановить', async () => {
    S = normalizeState(d.state); useLang(); refreshLangs(); await flush(); applyTheme(); refreshHeader(); toast('Прогресс восстановлен'); go('home');
  });
}

/* ---------- установка и обновление ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function installSheet() {
  sheet(`<h2>Установить на iPhone</h2><ol class="steps"><li>Открой эту страницу в <b>Safari</b>.</li><li>Нажми <b>«Поделиться»</b> (квадрат со стрелкой вверх).</li><li>Выбери <b>«На экран „Домой“»</b> → «Добавить».</li><li>Дальше занимайся <b>только через значок</b> на экране.</li></ol>
    <p class="hint">У значка и у вкладки Safari разная память: прогресс из Safari в значок сам не перейдёт.</p>`);
}
function showUpdate(reg) {
  const b = $('#update'); b.hidden = false;
  $('button', b).onclick = () => {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    flush().then(() => reg.waiting?.postMessage('skip'));
  };
}
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(reg); });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}

/* ---------- запуск ---------- */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return flush();
  if (S && dayNum() !== TODAY) { TODAY = dayNum(); if (!studying) go(current.name, current.params); }
});
addEventListener('pagehide', flush);
(async function init() {
  try {
    await loadState();
    await loadData();
  } catch (e) {
    $('#main').innerHTML = '<div class="done"><h2>Не удалось загрузить данные</h2><p>Открой приложение при интернете и обнови страницу.</p></div>';
    return;
  }
  useLang(); applyTheme(); refreshHeader(); refreshLangs();
  $('#mute').onclick = () => { S.settings.mute = !S.settings.mute; if (S.settings.mute && canSpeak) speechSynthesis.cancel(); save(); refreshHeader(); toast(S.settings.mute ? 'Звук выключен' : 'Звук включён'); if (current.name === 'settings') go('settings'); };
  $('#theme').onclick = () => { S.theme = S.theme === 'graphite' ? 'lavender' : 'graphite'; save(); applyTheme(); if (current.name === 'settings') go('settings'); };
  navigator.storage?.persist?.().catch(() => {});
  go('home');
  if (isIOS && !standalone() && !S.installSeen) { S.installSeen = true; save(); installSheet(); }
  registerSW();
})();
