'use strict';
/* Ядро: утилиты, хранилище (IndexedDB), интервальные повторения, XP, озвучка, общие элементы. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };

/* ---------- дни и недели ---------- */
const SHIFT = Number(new URLSearchParams(location.search).get('shift') || 0); // только для проверки: ?shift=1
function nowDate() { const d = new Date(); d.setDate(d.getDate() + SHIFT); return d; }
function dayNum(d = nowDate()) { return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
let TODAY = dayNum();
const weekNum = (day) => Math.floor((day + 3) / 7);       // неделя с понедельника
const weekday = (day) => (day + 4) % 7;                    // 0 = воскресенье
const weekStart = (w) => w * 7 - 3;
const dayDate = (n) => new Date(n * 864e5);
const isStudyDay = (d = TODAY) => S.settings.studyDays.includes(weekday(d));

/* ---------- языки ---------- */
const LANGS = {
  de: { flag: '🇩🇪', name: 'Немецкий', tts: 'de-DE', voiceKey: 'voice', newKey: 'newPerDay', midKey: 'startMid', dayKey: 'n', say: 'по-немецки', sample: 'Guten Tag! Wie kann ich Ihnen helfen?', endings: ['en', 'er', 'es', 'em', 'e', 'n', 's', 'st', 't'] },
  en: { flag: '🇬🇧', name: 'Английский', tts: 'en-US', voiceKey: 'voiceEn', newKey: 'newPerDayEn', midKey: 'startMidEn', dayKey: 'ne', say: 'по-английски', sample: 'Hello! How can I help you?', endings: ['s', 'es', 'ed', 'd', 'ing', 'er', 'est'] },
};
const L = (l = S.lang) => LANGS[l];
const isDe = () => S.lang === 'de';
const cardLang = (id) => (id[0] === 'u' ? (S.words[id] && S.words[id].lang) || 'de' : id.startsWith('en') ? 'en' : 'de');

/* ---------- хранилище ---------- */
const DB_NAME = 'deutsch-pwa';
let dbPromise = null;
function openDb() {
  if (!dbPromise) dbPromise = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbPromise;
}
async function dbDo(mode, fn) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction('kv', mode);
    const rq = fn(tx.objectStore('kv'));
    tx.oncomplete = () => res(rq.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
}

let S;
function defaultState() {
  return {
    v: 1, created: TODAY, theme: 'graphite', lang: 'de',
    settings: { newPerDayEn: 8, voiceEn: '', translit: true, startMid: false, startMidEn: false, newPerDay: 20, studyDays: [5, 6, 0], goalDays: 3, goalMin: 20, mute: false, rate: 0.75, voice: '', showTr: true },
    cards: {}, folders: [], words: {}, lessons: {}, dialogs: {}, days: {}, weeks: {}, ach: {}, best: { turbo: 0 },
    xp: 0, seq: 1, lastBackup: 0, installSeen: false,
  };
}
function normalizeState(s) {
  const d = defaultState();
  const out = Object.assign(d, s);
  out.settings = Object.assign(defaultState().settings, s && s.settings);
  out.best = Object.assign({ turbo: 0 }, s && s.best);
  return out;
}
async function loadState() {
  let s = null;
  try { s = await dbDo('readonly', (o) => o.get('state')); }
  catch (e) { toast('Хранилище недоступно (приватный режим?). Прогресс не сохранится.'); }
  S = normalizeState(s || {});
}
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); }
function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  if (!S) return Promise.resolve();
  return dbDo('readwrite', (o) => o.put(S, 'state')).catch(() => toast('Не удалось сохранить прогресс.'));
}
const day = (d = TODAY) => (S.days[d] = S.days[d] || { sec: 0, n: 0, r: 0, x: 0 });

/* ---------- контент ---------- */
const PACKS = {};
let DATA = null;                       // контент выбранного языка
async function loadData() {
  const get = (f) => fetch(`data/${f}.json`).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  for (const [lang, names] of [['de', ['words', 'lessons', 'dialogs', 'registers', 'glossary', 'trainers']], ['en', ['words', 'lessons', 'dialogs', 'registers', 'glossary', 'pron']]]) {
    const files = await Promise.all(names.map((n) => get(`${lang}_${n}`)));
    const P = Object.fromEntries(names.map((n, i) => [n, files[i]]));
    P.trainers = P.trainers || { genderRules: [], nDekl: [] };
    P.byId = {}; P.forms = {};
    const addForm = (f, w) => { const k = norm(f); if (k && !P.forms[k]) P.forms[k] = w; };
    P.words.forEach((w) => { P.byId[w.id] = w; });
    for (const w of P.words) addForm(w.word, w);
    for (const w of P.words) {
      addForm(w.word.replace(/^sich /, ''), w);
      if (w.plural && w.plural !== '—') addForm(w.plural, w);
      if (w.forms) { const [p3, pt, pf] = w.forms; addForm(p3.split(' ')[0], w); addForm(pt.split(' ')[0], w); addForm(pf.split(' ').pop(), w); }
    }
    PACKS[lang] = P;
  }
}
function useLang() { if (!LANGS[S.lang]) S.lang = 'de'; DATA = PACKS[S.lang]; }
/** Транскрипция русскими буквами (только английский). */
function translit(text) {
  if (isDe() || !S.settings.translit) return '';
  const parts = tokens(text).map((t) => DATA.pron[t.toLowerCase().replace(/’/g, "'")]);
  return parts.length && parts.every(Boolean) ? `[${parts.join(' ')}]` : '';
}
const norm = (s) => String(s).toLowerCase().replace(/’/g, "'").replace(/[.,!?;:"„“”«»()…]/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = (s) => s.split(/\s+/).map((t) => t.replace(/^[.,!?;:"„“”«»()…]+|[.,!?;:"„“”«»()…]+$/g, '')).filter((t) => t && !/^[—–-]$/.test(t));
function findWord(text) {
  const t = norm(text);
  if (!t) return null;
  const bare = t.replace(/^(der|die|das) /, '');
  if (DATA.forms[t]) return DATA.forms[t];
  if (DATA.forms[bare]) return DATA.forms[bare];
  for (const end of L().endings) {
    if (t.length - end.length >= 3 && t.endsWith(end)) { const w = DATA.forms[t.slice(0, -end.length)]; if (w) return w; }
  }
  return null;
}
const getWord = (id) => (id[0] === 'u' ? S.words[id] : PACKS[cardLang(id)].byId[id]);

/* ---------- отображение слова ---------- */
const POS_RU = { num: 'числительное', int: 'междометие', art: 'артикль', n: 'существительное', v: 'глагол', adj: 'прилагательное', adv: 'наречие', conj: 'союз', prep: 'предлог', pron: 'местоимение', phr: 'выражение', part: 'частица', x: 'слово' };
const LEVEL_RU = { 1: 'Лёгкий', 2: 'Средний', 3: 'Сложный' };
const artClass = (a) => (a === 'pl' ? 'art-pl' : a ? 'art-' + a : '');
const artText = (a) => (a === 'pl' ? 'die' : a || '');
function wordHTML(w) {
  if (w.art) return `<span class="${artClass(w.art)}"><span class="art">${artText(w.art)}</span> ${esc(w.word)}</span>`;
  return esc(w.word);
}
const wordPlain = (w) => (w.art ? artText(w.art) + ' ' : '') + w.word;
const trText = (w) => w.tr.join('; ');
function pluralHTML(w) {
  if (!w.art || w.art === 'pl') return w.art === 'pl' ? '<span class="art-pl">только мн. ч.</span>' : '';
  if (!w.plural) return '';
  return w.plural === '—' ? 'без мн. ч.' : `мн. ч. <span class="art-pl">die ${esc(w.plural)}</span>`;
}
function formsHTML(w) {
  const p = [];
  if (w.art) { const x = pluralHTML(w); if (x) p.push(x); }
  if (w.forms) p.push(esc(w.forms.join(' · ')));
  if (w.prefix) p.push(`отделяемая приставка <b>${esc(w.prefix)}-</b>`);
  if (w.gov) p.push(`управление: <b>${esc(w.gov)}</b>`);
  if (w.comp) p.push(`сравн. степень: <b>${esc(w.comp)}</b>`);
  return p.join('<br>');
}
function registerFor(w) {
  const k = norm(w.word);
  return DATA.registers.find((g) => g.items.some((i) => norm(i.t) === k));
}
const REG = { f: '🎩 вежливо', n: '🙂 нейтрально', c: '🤙 разговорно' };
function registerHTML(g) {
  return `<details class="reg"><summary>Как сказать иначе: ${esc(g.title)}</summary>${g.items.map((i) =>
    `<div class="reg-row"><button class="say mini" data-say="${esc(i.t)}">🔊</button><div><b>${esc(i.t)}</b> — ${esc(i.ru)}<small>${REG[i.r]}${i.note ? ' · ' + esc(i.note) : ''}</small></div></div>`).join('')}</details>`;
}
/** Текст, по словам которого можно нажать (перевод / «В словарь»). */
const tappable = (text) => text.split(/(\s+)/).map((p) => (/^\s*$/.test(p) || !tokens(p).length ? esc(p) : `<span class="w" data-w="${esc(tokens(p)[0])}">${esc(p)}</span>`)).join('');

/* ---------- интервальные повторения ---------- */
const INTERVAL = [0, 1, 5, 12, 26, 54, 110]; // дни по «коробкам»; подобраны под занятия пт–вс
const LEARNED_BOX = 4;
function learnable(id) {
  if (cardLang(id) !== S.lang) return false;
  if (id[0] !== 'u') return !!DATA.byId[id];
  const w = S.words[id];
  if (!w || !w.learn) return false;
  const f = S.folders.find((x) => x.id === w.folder);
  return !f || f.learn;
}
const isDue = (c, sid) => c.due <= TODAY || (!!c.hot && c.hot !== sid);
function dueList(sid = 0) {
  const score = ([, c]) => (c.hot ? 100 : 0) + (TODAY - c.due + 1) / (INTERVAL[c.b] || 1);
  return Object.entries(S.cards).filter(([id, c]) => learnable(id) && isDue(c, sid)).sort((a, b) => score(b) - score(a)).map(([id]) => id);
}
function newCandidates() {
  const own = Object.keys(S.words).filter((id) => learnable(id) && !S.cards[id]);
  const mid = S.settings[L().midKey];
  const rank = (w) => (mid && w.level === 1 ? 9 : w.level);   // «сразу Средний»: лёгкие уходят в конец очереди
  const base = DATA.words.filter((w) => !S.cards[w.id]).sort((a, b) => rank(a) - rank(b));
  return own.concat(base.map((w) => w.id));
}
const newLeft = () => Math.max(0, S.settings[L().newKey] - (day()[L().dayKey] || 0));
function introduce(id) { if (!S.cards[id]) { S.cards[id] = { b: 0, due: TODAY, n: 0, l: 0, first: TODAY }; day()[L().dayKey] = (day()[L().dayKey] || 0) + 1; addXP(5); } save(); }
function markKnown(id) { S.cards[id] = { b: 3, due: TODAY + 7, n: 0, l: 0, first: TODAY, known: 1 }; save(); }
function answerCard(id, ok, sid) {
  const c = S.cards[id];
  if (!c) return;
  c.n++;
  if (ok) {
    if (c.hot === sid) c.due = TODAY + 1;                 // исправлено в этой же сессии — всё равно вернётся в следующей
    else if (isDue(c, sid)) {                             // досрочная тренировка интервал не двигает
      if (c.b > 0) day().r++;
      c.b = c.known ? 5 : Math.min(c.b + 1, 6);
      c.due = TODAY + INTERVAL[c.b];
      delete c.hot; delete c.known;
    }
    addXP(10);
  } else {
    c.l++; c.b = 1; c.due = TODAY + 1; c.hot = sid; delete c.known;
    addXP(2);
  }
  save();
}

/* ---------- XP, достижения, недельная цель ---------- */
const playerLevel = (xp = S.xp) => Math.floor((Math.sqrt(1 + (8 * xp) / 150) - 1) / 2) + 1;
const levelXp = (l) => (150 * (l - 1) * l) / 2;
function addXP(n) {
  const before = playerLevel();
  S.xp += n; day().x += n;
  if (playerLevel() > before) { toast(`⭐ Новый уровень: ${playerLevel()}`); confetti(); }
  checkAchievements(); refreshHeader(); save();
}
/* записи об удалённых из базы словах, уроках и диалогах остаются в прогрессе, но не считаются */
const liveCardIds = (cards = S.cards) => Object.keys(cards).filter((id) => id[0] === 'u' || !!PACKS[cardLang(id)].byId[id]);
const liveIds = (store, kind) => Object.keys(store).filter((id) => Object.values(PACKS).some((P) => P[kind].some((x) => x.id === id)));
const learnedCount = () => liveCardIds().filter((id) => S.cards[id].b >= LEARNED_BOX).length;
const ACHIEVEMENTS = [
  ['w1', '🌱', 'Первое слово', () => liveCardIds().length >= 1],
  ['w50', '📗', '50 слов в работе', () => liveCardIds().length >= 50],
  ['w200', '📚', '200 слов в работе', () => liveCardIds().length >= 200],
  ['l100', '🧠', '100 слов выучено', () => learnedCount() >= 100],
  ['d1', '☕', 'Первый диалог', () => liveIds(S.dialogs, 'dialogs').length >= 1],
  ['d8', '🗣️', '8 диалогов пройдено', () => liveIds(S.dialogs, 'dialogs').length >= 8],
  ['g1', '🧩', 'Первый урок грамматики', () => liveIds(S.lessons, 'lessons').some((id) => S.lessons[id].done)],
  ['t20', '⚡', 'Артикль-турбо: 20 очков', () => S.best.turbo >= 20],
  ['wk1', '🎯', 'Недельная цель', () => Object.keys(S.weeks).length >= 1],
  ['wk4', '🏆', '4 недели подряд', () => weekStreak() >= 4],
  ['own', '✍️', '20 своих слов', () => Object.keys(S.words).length >= 20],
  ['bk', '💾', 'Первый бэкап', () => !!S.lastBackup],
];
function checkAchievements() {
  if (!DATA) return;
  for (const [id, icon, name, test] of ACHIEVEMENTS) if (!S.ach[id] && test()) { S.ach[id] = TODAY; toast(`${icon} Достижение: ${name}`); save(); }
}
const isSession = (d) => { const x = S.days[d]; return !!x && (x.done || x.sec >= S.settings.goalMin * 60); };
function weekSessions(w = weekNum(TODAY)) { let n = 0; for (let d = weekStart(w); d < weekStart(w) + 7; d++) if (isSession(d)) n++; return n; }
function weekStreak() { let w = weekNum(TODAY), n = 0; if (!S.weeks[w]) w--; while (S.weeks[w]) { n++; w--; } return n; }
function checkWeekGoal() {
  const w = weekNum(TODAY);
  if (!S.weeks[w] && weekSessions(w) >= S.settings.goalDays) {
    S.weeks[w] = 1; save(); confetti(); toast('🎯 Недельная цель выполнена!'); addXP(100);
  }
}

/* время занятий */
let studying = false, lastTouch = Date.now();
['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => { lastTouch = Date.now(); }, true));
setInterval(() => {
  if (!S || !studying || document.hidden || Date.now() - lastTouch > 90000) return;
  day().sec += 5; save(); checkWeekGoal();
}, 5000);

/* ---------- озвучка ---------- */
const canSpeak = 'speechSynthesis' in window;
let voices = [];
function loadVoices() { if (canSpeak) voices = speechSynthesis.getVoices().filter((v) => /^(de|en)([-_]|$)/i.test(v.lang)); }
const langVoices = () => voices.filter((v) => v.lang.toLowerCase().startsWith(S.lang));
if (canSpeak) { loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }
/** Вызывается только из обработчика нажатия (требование iOS). */
function speak(text) {
  if (S.settings.mute) return toast('Звук выключен — нажми 🔇 вверху');
  if (!canSpeak) return toast('Этот браузер не умеет озвучивать');
  loadVoices();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = L().tts; u.rate = S.settings.rate;
  const v = langVoices().find((x) => x.voiceURI === S.settings[L().voiceKey]) || langVoices().find((x) => x.lang.replace('_', '-') === L().tts);
  if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
const sayBtn = (text, cls = '') => `<button class="say ${cls}" data-say="${esc(text)}" aria-label="Озвучить">🔊</button>`;
addEventListener('click', (e) => { const b = e.target.closest('[data-say]'); if (b) { e.stopPropagation(); speak(b.dataset.say); } });

/* ---------- общие элементы ---------- */
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), 3200);
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'confetti';
  const colors = ['#ffb020', '#4da3ff', '#ff6b6b', '#4cd07d', '#b9a5ff'];
  for (let i = 0; i < 90; i++) { const p = document.createElement('i'); p.style.cssText = `left:${Math.random() * 100}%;background:${pick(colors)};animation-delay:${Math.random() * 0.5}s;animation-duration:${1.6 + Math.random()}s`; box.append(p); }
  document.body.append(box); setTimeout(() => box.remove(), 3200);
}
/** Нижняя шторка. Возвращает {el, close}. */
function sheet(html) {
  const wrap = document.createElement('div'); wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet"><button class="x" aria-label="Закрыть">✕</button>${html}</div>`;
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('.x')) close(); });
  $('#sheets').append(wrap);
  return { el: wrap.firstElementChild, close };
}
function confirmSheet(text, yes, onYes) {
  const s = sheet(`<p class="big">${esc(text)}</p><button class="btn danger yes">${esc(yes)}</button><button class="btn ghost no">Отмена</button>`);
  $('.yes', s.el).onclick = () => { s.close(); onYes(); };
  $('.no', s.el).onclick = s.close;
}

/* автопереход: верно — 2 с, ошибка — 5 с */
let advanceTimer = null;
function stopTimers() { clearTimeout(advanceTimer); }
function feedback(box, ok, html, next) {
  stopTimers();
  let done = false;
  const go = () => { if (done || !f.isConnected) return; done = true; stopTimers(); next(); };
  const f = document.createElement('div'); f.className = 'fb ' + (ok ? 'good' : 'bad');
  const ms = ok ? 2000 : 5000;
  f.innerHTML = `<div class="fb-title">${ok ? '✓ Верно' : '✕ Не совсем'}</div>${html}<button class="btn next">Дальше<span class="bar" style="animation-duration:${ms}ms"></span></button>`;
  box.append(f);
  $('.next', f).onclick = go;
  // если открыли шторку или раскрыли подробности — не перелистываем сами
  f.addEventListener('click', (e) => { if (!e.target.closest('.next')) { stopTimers(); $('.bar', f)?.remove(); } });
  advanceTimer = setTimeout(go, ms);
  setTimeout(() => f.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
}

/* ввод с клавиатуры с кнопками умлаутов */
const inputHTML = (ph, cls = 'answer') => `<input class="${cls}" type="text" placeholder="${esc(ph)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">`;
const umlautsHTML = () => (isDe() ? `<div class="umlauts">${['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'].map((c) => `<button type="button" data-ch="${c}">${c}</button>`).join('')}</div>` : '');
let lastInput = null;
addEventListener('focusin', (e) => { if (e.target.matches('input[type=text],textarea')) lastInput = e.target; });
addEventListener('pointerdown', (e) => { if (e.target.closest('[data-ch]')) e.preventDefault(); });
addEventListener('click', (e) => {
  const b = e.target.closest('[data-ch]'); if (!b) return;
  const scope = b.closest('.sheet') || $('#main');
  const i = lastInput && scope.contains(lastInput) && !lastInput.disabled ? lastInput : $('input[type=text]:not(:disabled),textarea', scope);
  if (!i) return;
  const a = i.selectionStart ?? i.value.length, z = i.selectionEnd ?? a;
  i.value = i.value.slice(0, a) + b.dataset.ch + i.value.slice(z);
  i.focus(); i.setSelectionRange(a + 1, a + 1);
});

/* сборка из плиток */
function lcsMarks(a, b) {
  const m = a.map(() => 0), t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  let i = 0, j = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { m[i] = 1; i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++; }
  return { marks: m, len: t[0][0] };
}
/** task: {tiles:[...], answers:[правильные предложения]}; done(ok, использованные плитки) */
function tilesTask(box, task, done) {
  const el = document.createElement('div'); el.className = 'tiles';
  el.innerHTML = `<div class="line"></div><div class="bank">${shuffle(task.tiles.map((t, i) => [t, i])).map(([t, i]) => `<button class="tile" data-i="${i}">${esc(t)}</button>`).join('')}</div><button class="btn check" disabled>Проверить</button>`;
  box.append(el);
  const line = $('.line', el), bank = $('.bank', el), btn = $('.check', el);
  let locked = false;
  el.addEventListener('click', (e) => {
    const t = e.target.closest('.tile'); if (!t || locked || t.classList.contains('used')) return;
    if (t.parentElement === bank) { const c = t.cloneNode(true); line.append(c); t.classList.add('used'); }
    else { $(`.tile[data-i="${t.dataset.i}"]`, bank).classList.remove('used'); t.remove(); }
    btn.disabled = !line.children.length;
  });
  btn.onclick = () => {
    locked = true;
    const used = $$('.tile', line), got = used.map((t) => norm(t.textContent));
    const text = got.join(' ');
    const ok = task.answers.some((a) => tokens(a).map(norm).join(' ') === text);
    if (ok) used.forEach((t) => t.classList.add('good'));
    else {
      const best = task.answers.map((a) => lcsMarks(got, tokens(a).map(norm))).sort((x, y) => y.len - x.len)[0];
      used.forEach((t, i) => t.classList.add(best.marks[i] ? 'good' : 'bad'));
    }
    btn.remove(); bank.remove();
    done(ok, used.map((t) => t.textContent));
  };
}
